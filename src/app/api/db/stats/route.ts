import { NextRequest } from 'next/server'
import { railwayClient } from '@/lib/database-clients'
import { validateApiToken, createAuthResponse, getCorsHeaders } from '@/lib/auth'

// Handle CORS preflight
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders()
  })
}

export async function GET(request: NextRequest) {
  // Validate API token
  if (!validateApiToken(request)) {
    return createAuthResponse()
  }

  try {
    const { searchParams } = new URL(request.url)
    const period = searchParams.get('period') || '1D'

    // Calculate timestamp for period
    const periodMap: { [key: string]: number } = {
      '10M': 10 * 60 * 1000,
      '30M': 30 * 60 * 1000,
      '1H': 1 * 60 * 60 * 1000,
      '2H': 2 * 60 * 60 * 1000,
      '4H': 4 * 60 * 60 * 1000,
      '12H': 12 * 60 * 60 * 1000,
      '1D': 24 * 60 * 60 * 1000,
      '3D': 3 * 24 * 60 * 60 * 1000,
      '1W': 7 * 24 * 60 * 60 * 1000,
    }

    const periodMs = periodMap[period] || periodMap['1D']
    const since = Date.now() - periodMs

    // Get aggregated stats with a single optimized query
    const statsQuery = `
      SELECT
        COUNT(*)::int as total_swaps,
        COUNT(DISTINCT fee_payer)::int as unique_whales,
        COUNT(DISTINCT input_token_mint)::int as unique_input_tokens,
        COUNT(DISTINCT output_token_mint)::int as unique_output_tokens,
        COUNT(DISTINCT source)::int as unique_sources,
        MIN(timestamp)::bigint as earliest_swap,
        MAX(timestamp)::bigint as latest_swap
      FROM swaps
      WHERE timestamp >= $1
    `

    // Get top DEX sources
    const sourcesQuery = `
      SELECT
        source,
        COUNT(*)::int as swap_count
      FROM swaps
      WHERE timestamp >= $1
      GROUP BY source
      ORDER BY swap_count DESC
      LIMIT 10
    `

    // Get most active whales
    const whalesQuery = `
      SELECT
        fee_payer,
        COUNT(*)::int as swap_count,
        COUNT(DISTINCT output_token_mint)::int as unique_tokens_bought
      FROM swaps
      WHERE timestamp >= $1
      GROUP BY fee_payer
      ORDER BY swap_count DESC
      LIMIT 10
    `

    // Get most traded tokens
    const tokensQuery = `
      WITH token_counts AS (
        SELECT
          output_token_mint as token_mint,
          output_token_symbol as token_symbol,
          COUNT(*)::int as swap_count
        FROM swaps
        WHERE timestamp >= $1 AND output_token_mint IS NOT NULL
        GROUP BY output_token_mint, output_token_symbol

        UNION ALL

        SELECT
          input_token_mint as token_mint,
          input_token_symbol as token_symbol,
          COUNT(*)::int as swap_count
        FROM swaps
        WHERE timestamp >= $1 AND input_token_mint IS NOT NULL
        GROUP BY input_token_mint, input_token_symbol
      )
      SELECT
        token_mint,
        token_symbol,
        SUM(swap_count)::int as total_swaps
      FROM token_counts
      GROUP BY token_mint, token_symbol
      ORDER BY total_swaps DESC
      LIMIT 10
    `

    // Execute all queries in parallel
    const [statsResult, sourcesResult, whalesResult, tokensResult] = await Promise.all([
      railwayClient.query(statsQuery, [since]),
      railwayClient.query(sourcesQuery, [since]),
      railwayClient.query(whalesQuery, [since]),
      railwayClient.query(tokensQuery, [since])
    ])

    const stats = statsResult.rows[0]
    const topSources = sourcesResult.rows
    const topWhales = whalesResult.rows
    const topTokens = tokensResult.rows

    return Response.json({
      period,
      timestamp: new Date().toISOString(),
      overview: {
        totalSwaps: stats.total_swaps,
        uniqueWhales: stats.unique_whales,
        uniqueInputTokens: stats.unique_input_tokens,
        uniqueOutputTokens: stats.unique_output_tokens,
        uniqueSources: stats.unique_sources,
        earliestSwap: parseInt(stats.earliest_swap),
        latestSwap: parseInt(stats.latest_swap),
        timeRange: {
          start: new Date(parseInt(stats.earliest_swap)).toISOString(),
          end: new Date(parseInt(stats.latest_swap)).toISOString()
        }
      },
      topSources: topSources.map((s: any) => ({
        source: s.source,
        swapCount: s.swap_count
      })),
      topWhales: topWhales.map((w: any) => ({
        wallet: w.fee_payer,
        swapCount: w.swap_count,
        uniqueTokensBought: w.unique_tokens_bought
      })),
      topTokens: topTokens.map((t: any) => ({
        mint: t.token_mint,
        symbol: t.token_symbol,
        swapCount: t.total_swaps
      }))
    }, {
      headers: getCorsHeaders()
    })

  } catch (error) {
    console.error('Database query error:', error)
    return Response.json(
      { error: 'Internal server error' },
      { status: 500, headers: getCorsHeaders() }
    )
  }
}
