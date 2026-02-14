const { Pool } = require('pg');

// Railway PostgreSQL connection
const connectionString = process.env.DATABASE_URL ||
  `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT || 5432}/${process.env.POSTGRES_DB}`;

const apiUrl = process.env.NEXT_PUBLIC_WHALEOOOR_API_URL || 'https://app.pepo.fun/whaleooor';

if (!connectionString || connectionString.includes('undefined')) {
  console.error('Missing Railway PostgreSQL credentials');
  console.error('Required: DATABASE_URL or PGUSER, PGPASSWORD, PGHOST, POSTGRES_DB');
  process.exit(1);
}

const railwayClient = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  }
});

async function collectData() {
  try {
    // Get the most recent timestamp from database for deduplication
    const lastRecordQuery = `
      SELECT timestamp FROM swaps
      ORDER BY timestamp DESC
      LIMIT 1
    `;
    const lastRecordResult = await railwayClient.query(lastRecordQuery);
    const lastTimestamp = lastRecordResult.rows[0]?.timestamp || 0;
    
    let allNewSwaps = [];
    const numberOfCalls = 3;
    const delayBetweenCalls = 20000; // 20 seconds
    
    // Make multiple API calls to capture more data
    for (let callIndex = 1; callIndex <= numberOfCalls; callIndex++) {
      try {
        const response = await fetch(`${apiUrl}/api/simple-swaps`);
        
        if (!response.ok) {
          throw new Error(`API request failed: ${response.status}`);
        }
        
        const swaps = await response.json();
        
        // Filter for new swaps not seen before
        const newSwaps = swaps.filter(swap => 
          swap.timestamp > lastTimestamp && 
          !allNewSwaps.some(existing => existing.id === swap.id)
        );
        
        allNewSwaps.push(...newSwaps);
        
        // Wait before next call (except for the last call)
        if (callIndex < numberOfCalls) {
          await new Promise(resolve => setTimeout(resolve, delayBetweenCalls));
        }
        
      } catch (callError) {
        console.error(`API call ${callIndex} failed:`, callError);
        continue; // Continue with next call even if one fails
      }
    }
    
    let insertedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    
    // Insert each new swap into database
    for (const swap of allNewSwaps) {
      try {
        const insertQuery = `
          INSERT INTO swaps (
            swap_id, timestamp, fee_payer, source, signature, description,
            whale_asset, whale_symbol, input_token_mint, input_token_amount,
            input_token_symbol, output_token_mint, output_token_amount, output_token_symbol
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (swap_id) DO NOTHING
          RETURNING id
        `;

        const result = await railwayClient.query(insertQuery, [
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
          swap.inputToken?.metadata?.symbol,
          swap.outputToken?.mint,
          swap.outputToken?.amount,
          swap.outputToken?.metadata?.symbol,
        ]);

        if (result.rows.length > 0) {
          insertedCount++;
        } else {
          skippedCount++;
        }
        
      } catch (insertError) {
        // Skip duplicates (unique constraint violation)
        if (insertError.code === '23505') {
          skippedCount++;
          continue;
        }
        console.error('Error inserting swap:', insertError);
        errorCount++;
        continue;
      }
    }

    // Auto-populate unique tokens from newly inserted swaps
    let newTokensCount = 0;
    if (insertedCount > 0) {
      try {
        const tokenPopulationQuery = `
          INSERT INTO unique_tokens (token_mint, first_seen_at, token_symbol)
          SELECT DISTINCT
              input_token_mint as token_mint,
              MIN(created_at) as first_seen_at,
              input_token_symbol as token_symbol
          FROM swaps
          WHERE input_token_mint IS NOT NULL
          GROUP BY input_token_mint, input_token_symbol
          UNION
          SELECT DISTINCT
              output_token_mint as token_mint,
              MIN(created_at) as first_seen_at,
              output_token_symbol as token_symbol
          FROM swaps
          WHERE output_token_mint IS NOT NULL
          GROUP BY output_token_mint, output_token_symbol
          ON CONFLICT (token_mint) DO NOTHING;
        `;

        await railwayClient.query(tokenPopulationQuery);

        // Get the count of unique tokens for logging
        const tokenCountResult = await railwayClient.query('SELECT COUNT(*) as count FROM unique_tokens');
        newTokensCount = tokenCountResult.rows[0].count;

        console.log(`Auto-populated unique tokens. Total unique tokens: ${newTokensCount}`);
      } catch (tokenError) {
        console.error('Token population error:', tokenError);
      }
    }
    
    console.log('📊 Data collection completed:');
    console.log(`   ✅ Inserted: ${insertedCount} new swaps`);
    console.log(`   ⏭️  Skipped: ${skippedCount} duplicates`);
    console.log(`   ❌ Errors: ${errorCount} failed inserts`);
    console.log(`   🎯 Unique tokens: ${newTokensCount}`);
    console.log(`   🕐 Time: ${new Date().toISOString()}`);
    
  } catch (error) {
    console.error('❌ Data collection failed:', error);
    process.exit(1);
  }
}

// Run the collection
collectData();