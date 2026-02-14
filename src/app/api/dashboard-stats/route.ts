import { railwayClient } from '@/lib/database-clients'
import {
  getCachedDashboardStats,
  setCachedDashboardStats,
} from '@/lib/dashboard-stats-cache'

export async function GET() {
  try {
    // Return cached data if available
    const cached = getCachedDashboardStats()
    if (cached) {
      return Response.json({
        activeWhales: cached.activeWhales,
        uniqueTokensCalled: cached.uniqueTokensCalled,
        volume24h: cached.volume24h,
        cached: true,
        calculatedAt: new Date(cached.calculatedAt).toISOString(),
      })
    }

    const since = Date.now() - 24 * 60 * 60 * 1000

    const solMint = 'So11111111111111111111111111111111111111112'
    const stablecoinMints = [
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
      'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
      'A9mUU4qviSctJVPJdBJWkb28deg915LYJKrzQ19ji3FM', // USDCet
    ]

    // Run all queries in parallel
    const [statsResult, solPriceResult, volumeResult] = await Promise.all([
      // 1. Active whales (all time) + unique tokens (24h)
      railwayClient.query(
        `
        SELECT
          (SELECT COUNT(DISTINCT fee_payer) FROM swaps)::int as active_whales,
          (SELECT COUNT(DISTINCT mint) FROM (
            SELECT input_token_mint as mint FROM swaps WHERE timestamp >= $1
            UNION
            SELECT output_token_mint as mint FROM swaps WHERE timestamp >= $1
          ) t)::int as unique_tokens_called
        `,
        [since]
      ),
      // 2. Latest SOL price from DB
      railwayClient.query(
        `SELECT price FROM sol_historical_prices ORDER BY timestamp DESC LIMIT 1`
      ),
      // 3. Volume: sum stablecoin amounts + sum SOL amounts (from whichever side is SOL/stablecoin)
      railwayClient.query(
        `
        SELECT
          COALESCE(SUM(CASE
            WHEN input_token_mint = ANY($2) THEN input_token_amount
            WHEN output_token_mint = ANY($2) THEN output_token_amount
            ELSE 0
          END), 0) as stablecoin_volume,
          COALESCE(SUM(CASE
            WHEN input_token_mint = $3 THEN input_token_amount
            WHEN output_token_mint = $3 THEN output_token_amount
            ELSE 0
          END), 0) as sol_volume
        FROM swaps
        WHERE timestamp >= $1
          AND (
            input_token_mint = $3 OR output_token_mint = $3
            OR input_token_mint = ANY($2) OR output_token_mint = ANY($2)
          )
        `,
        [since, stablecoinMints, solMint]
      ),
    ])

    const stats = statsResult.rows[0]
    const activeWhales = stats.active_whales || 0
    const uniqueTokensCalled = stats.unique_tokens_called || 0

    const solPrice = solPriceResult.rows[0]?.price || 140
    const stablecoinVolume = parseFloat(volumeResult.rows[0]?.stablecoin_volume) || 0
    const solVolume = parseFloat(volumeResult.rows[0]?.sol_volume) || 0
    const volume24h = stablecoinVolume + solVolume * solPrice

    // Cache the results
    setCachedDashboardStats(activeWhales, uniqueTokensCalled, volume24h)

    return Response.json({
      activeWhales,
      uniqueTokensCalled,
      volume24h,
      cached: false,
      calculatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Dashboard stats error:', error)
    return Response.json(
      { error: 'Failed to fetch dashboard stats' },
      { status: 500 }
    )
  }
}
