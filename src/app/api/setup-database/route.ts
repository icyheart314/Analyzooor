import { railwayClient } from '@/lib/database-clients'

export async function GET() {
  try {

    // Create swaps table
    await railwayClient.query(`
      CREATE TABLE IF NOT EXISTS swaps (
        id BIGSERIAL PRIMARY KEY,
        swap_id TEXT UNIQUE NOT NULL,
        timestamp BIGINT NOT NULL,
        fee_payer TEXT NOT NULL,
        source TEXT NOT NULL,
        signature TEXT NOT NULL,
        description TEXT,
        whale_asset TEXT,
        whale_symbol TEXT,
        input_token_mint TEXT,
        input_token_amount DECIMAL,
        input_token_symbol TEXT,
        output_token_mint TEXT,
        output_token_amount DECIMAL,
        output_token_symbol TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `)

    // Create indexes for swaps table
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_timestamp ON swaps(timestamp)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_input_token ON swaps(input_token_mint)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_output_token ON swaps(output_token_mint)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_created_at ON swaps(created_at)`)

    // Additional performance indexes
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_swap_id ON swaps(swap_id)`) // For duplicate checking
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_whale_symbol ON swaps(whale_symbol)`) // For whale filtering
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_input_symbol ON swaps(input_token_symbol)`) // For token symbol filtering
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_output_symbol ON swaps(output_token_symbol)`) // For token symbol filtering
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_swaps_timestamp_desc ON swaps(timestamp DESC)`) // For latest swaps queries

    // Create users table
    await railwayClient.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        telegram_id BIGINT UNIQUE NOT NULL,
        username TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `)

    // Create user_filters table
    await railwayClient.query(`
      CREATE TABLE IF NOT EXISTS user_filters (
        id SERIAL PRIMARY KEY,
        telegram_id BIGINT NOT NULL,
        filter_type TEXT NOT NULL,
        filter_value TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        FOREIGN KEY (telegram_id) REFERENCES users (telegram_id)
      )
    `)

    // Create indexes for telegram bot tables
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_user_filters_telegram_id ON user_filters(telegram_id)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_user_filters_type ON user_filters(filter_type)`)

    // Create unique_tokens table
    await railwayClient.query(`
      CREATE TABLE IF NOT EXISTS unique_tokens (
        id SERIAL PRIMARY KEY,
        token_mint TEXT UNIQUE NOT NULL,
        first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        token_symbol TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `)

    // Create indexes for unique_tokens
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_unique_tokens_mint ON unique_tokens(token_mint)`)
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_unique_tokens_symbol ON unique_tokens(token_symbol)`) // For symbol filtering
    await railwayClient.query(`CREATE INDEX IF NOT EXISTS idx_unique_tokens_first_seen ON unique_tokens(first_seen_at)`) // For time-based queries


    return Response.json({
      success: true,
      message: 'Database schema created successfully',
      tables: ['swaps', 'users', 'user_filters', 'unique_tokens'],
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('Database setup error:', error)
    return Response.json({
      error: 'Database setup failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}