const { Pool } = require('pg');
require('dotenv').config();

// Railway PostgreSQL connection
const connectionString = process.env.DATABASE_URL ||
  `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT || 5432}/${process.env.POSTGRES_DB}`;

const apiUrl = process.env.NEXT_PUBLIC_WHALEOOOR_API_URL || 'https://app.pepo.fun/whaleooor';
const apiKey = process.env.WHALEOOOR_API_KEY;

if (!connectionString || connectionString.includes('undefined')) {
  console.error('❌ Missing Railway PostgreSQL credentials');
  console.error('Required: DATABASE_URL or PGUSER, PGPASSWORD, PGHOST, POSTGRES_DB');
  process.exit(1);
}

const railwayClient = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  }
});

// In-memory cache for token symbols (persists during worker lifetime)
const symbolCache = new Map();
const SYMBOL_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

// Helper function to get token symbol from DexScreener API with caching
async function getSymbolFromDexScreener(mint) {
  // Check cache first
  const cached = symbolCache.get(mint);
  if (cached && (Date.now() - cached.timestamp) < SYMBOL_CACHE_TTL) {
    return cached.symbol;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, {
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      // Cache null result to prevent repeated failed requests
      symbolCache.set(mint, { symbol: null, timestamp: Date.now() });
      return null;
    }

    const data = await response.json();

    if (data.pairs && data.pairs.length > 0) {
      const pair = data.pairs[0];
      const symbol = pair.baseToken?.symbol || null;

      // Cache the result
      symbolCache.set(mint, { symbol, timestamp: Date.now() });
      return symbol;
    }

    // Cache null result
    symbolCache.set(mint, { symbol: null, timestamp: Date.now() });
    return null;
  } catch (error) {
    // Cache null result to prevent repeated failed requests
    symbolCache.set(mint, { symbol: null, timestamp: Date.now() });
    return null;
  }
}

async function collectData() {
  try {
    const response = await fetch(`${apiUrl}/api/simple-swaps`, {
      headers: apiKey ? { 'x-api-key': apiKey } : {}
    });

    if (!response.ok) {
      console.error(`❌ API request failed: ${response.status}`);
      return;
    }

    const swaps = await response.json();
    let insertedCount = 0;
    let skippedCount = 0;
    let symbolsFetched = 0;
    let cacheHits = 0;

    // Fetch missing symbols from DexScreener for tokens without metadata
    const uniqueMints = new Set();
    const localSymbolCache = new Map();

    for (const swap of swaps) {
      if (swap.inputToken?.mint && !swap.inputToken?.metadata?.symbol) {
        uniqueMints.add(swap.inputToken.mint);
      }
      if (swap.outputToken?.mint && !swap.outputToken?.metadata?.symbol) {
        uniqueMints.add(swap.outputToken.mint);
      }
    }

    // Fetch symbols in parallel for unique mints (limit to 10 concurrent to avoid rate limits)
    if (uniqueMints.size > 0) {
      console.log(`📊 Fetching symbols for ${uniqueMints.size} unique tokens...`);
      const mintsArray = Array.from(uniqueMints);
      const batchSize = 10;

      for (let i = 0; i < mintsArray.length; i += batchSize) {
        const batch = mintsArray.slice(i, i + batchSize);
        const symbolPromises = batch.map(async (mint) => {
          // Check if already in global cache
          const cachedEntry = symbolCache.get(mint);
          if (cachedEntry && (Date.now() - cachedEntry.timestamp) < SYMBOL_CACHE_TTL) {
            if (cachedEntry.symbol) {
              localSymbolCache.set(mint, cachedEntry.symbol);
              cacheHits++;
            }
            return;
          }

          // Fetch from API (will be cached inside getSymbolFromDexScreener)
          const symbol = await getSymbolFromDexScreener(mint);
          if (symbol) {
            localSymbolCache.set(mint, symbol);
            symbolsFetched++;
          }
        });
        await Promise.all(symbolPromises);
      }
      console.log(`✅ Symbols: ${symbolsFetched} fetched, ${cacheHits} from cache`);
    }

    // Insert each swap into Railway PostgreSQL database (skip duplicates)
    for (const swap of swaps) {
      try {
        // Use DexScreener symbol as fallback if metadata is missing
        const inputSymbol = swap.inputToken?.metadata?.symbol ||
                           (swap.inputToken?.mint ? localSymbolCache.get(swap.inputToken.mint) : null);
        const outputSymbol = swap.outputToken?.metadata?.symbol ||
                            (swap.outputToken?.mint ? localSymbolCache.get(swap.outputToken.mint) : null);

        const query = `
          INSERT INTO swaps (
            swap_id, timestamp, fee_payer, source, signature, description,
            whale_asset, whale_symbol, input_token_mint, input_token_amount,
            input_token_symbol, output_token_mint, output_token_amount, output_token_symbol
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (swap_id) DO NOTHING
          RETURNING id
        `;

        const result = await railwayClient.query(query, [
          swap.id,
          swap.timestamp,
          swap.feePayer,
          swap.source,
          swap.signature,
          swap.description,
          swap.whaleAsset,
          swap.whaleSymbol,
          swap.inputToken?.mint,
          swap.inputToken?.amount,
          inputSymbol,
          swap.outputToken?.mint,
          swap.outputToken?.amount,
          outputSymbol,
        ]);

        if (result.rows.length > 0) {
          insertedCount++;
        } else {
          skippedCount++;
        }

      } catch (insertError) {
        if (insertError.code === '23505') {
          skippedCount++;
        } else {
          console.error('Insert error:', insertError.message);
        }
        continue;
      }
    }

    // Auto-populate unique tokens from newly inserted swaps
    if (insertedCount > 0) {
      try {
        const tokenPopulationQuery = `
          INSERT INTO unique_tokens (token_mint, first_seen_at, token_symbol)
          SELECT
              token_mint,
              MIN(first_seen_at) as first_seen_at,
              MAX(token_symbol) as token_symbol
          FROM (
              SELECT DISTINCT
                  input_token_mint as token_mint,
                  created_at as first_seen_at,
                  input_token_symbol as token_symbol
              FROM swaps
              WHERE input_token_mint IS NOT NULL
              UNION
              SELECT DISTINCT
                  output_token_mint as token_mint,
                  created_at as first_seen_at,
                  output_token_symbol as token_symbol
              FROM swaps
              WHERE output_token_mint IS NOT NULL
          ) all_tokens
          GROUP BY token_mint
          ON CONFLICT (token_mint) DO UPDATE
          SET token_symbol = COALESCE(EXCLUDED.token_symbol, unique_tokens.token_symbol);
        `;

        await railwayClient.query(tokenPopulationQuery);
      } catch (tokenError) {
        console.error('Token population error:', tokenError.message);
      }
    }

    console.log(`[${new Date().toISOString()}] ✅ Collected: ${insertedCount} new, ${skippedCount} skipped`);

  } catch (error) {
    console.error(`[${new Date().toISOString()}] ❌ Collection error:`, error.message);
  }
}

// Start the worker
console.log('🚀 Background worker started - collecting data every 20 seconds');
console.log(`📡 API URL: ${apiUrl}`);
console.log(`🗄️  Database: ${connectionString.split('@')[1]?.split('/')[0] || 'configured'}`);

// Run immediately on start
collectData();

// Then run every 20 seconds
setInterval(collectData, 20000);

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('⚠️  SIGTERM received, shutting down worker gracefully...');
  railwayClient.end();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('⚠️  SIGINT received, shutting down worker gracefully...');
  railwayClient.end();
  process.exit(0);
});
