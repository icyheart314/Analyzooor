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
    console.log('🔍 Fetching latest swaps...');
    
    // Fetch latest swaps from the API
    const response = await fetch(`${apiUrl}/api/simple-swaps`);
    
    if (!response.ok) {
      throw new Error(`API request failed: ${response.status}`);
    }
    
    const swaps = await response.json();
    console.log(`📥 Fetched ${swaps.length} swaps`);
    
    let insertedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    
    // Insert each swap into database
    for (const swap of swaps) {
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
    
    console.log('📊 Data collection completed:');
    console.log(`   ✅ Inserted: ${insertedCount} new swaps`);
    console.log(`   ⏭️  Skipped: ${skippedCount} duplicates`);
    console.log(`   ❌ Errors: ${errorCount} failed inserts`);
    console.log(`   🕐 Time: ${new Date().toISOString()}`);
    
    // Note: Data retention - keeping all historical data for analysis
    // (Removed automatic cleanup to preserve whale tracking history)
    
  } catch (error) {
    console.error('❌ Data collection failed:', error);
    process.exit(1);
  }
}

// Run the collection
collectData();