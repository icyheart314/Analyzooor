import { railwayClient } from '@/lib/database-clients'
import { NextResponse } from 'next/server'

interface WhaleLeaderboardEntry {
  walletAddress: string
  totalTrades: number
  wins: number
  losses: number
  winRate: number
  avgWinPercent: number
  avgLossPercent: number
  avgProfitPercent: number
  bestTradeToken: string | null
  bestTradePercent: number | null
  lastCalculatedAt: string
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const limit = parseInt(searchParams.get('limit') || '10')
    const sortBy = searchParams.get('sortBy') || 'winRate' // 'winRate' or 'avgProfit'

    // Validate limit
    if (![10, 15, 20].includes(limit)) {
      return NextResponse.json({ error: 'Limit must be 10, 15, or 20' }, { status: 400 })
    }

    // Validate sortBy
    if (!['winRate', 'avgProfit'].includes(sortBy)) {
      return NextResponse.json({ error: 'sortBy must be winRate or avgProfit' }, { status: 400 })
    }

    console.log(`📊 Fetching whale leaderboard: top ${limit} by ${sortBy}`)

    const sortColumnLabel = sortBy === 'winRate' ? 'Win Rate' : 'Avg Profit %'

    // Fetch all whales from whale_stats table with minimum trades filter (no ORDER/LIMIT yet)
    const query = `
      SELECT
        wallet_address,
        total_trades,
        wins,
        losses,
        win_rate,
        avg_win_percent,
        avg_loss_percent,
        best_trade_token,
        best_trade_percent,
        last_calculated_at
      FROM whale_stats
      WHERE total_trades >= 5
    `

    const result = await railwayClient.query(query)

    // Map database rows to leaderboard entries
    const allWhales: WhaleLeaderboardEntry[] = result.rows.map(row => {
      return {
        walletAddress: row.wallet_address,
        totalTrades: Number(row.total_trades),
        wins: Number(row.wins),
        losses: Number(row.losses),
        winRate: Number(row.win_rate),
        avgWinPercent: Number(row.avg_win_percent),
        avgLossPercent: Number(row.avg_loss_percent || 0),
        avgProfitPercent: Number(row.avg_win_percent), // Same as avgWinPercent for display
        bestTradeToken: row.best_trade_token,
        bestTradePercent: row.best_trade_percent ? Number(row.best_trade_percent) : null,
        lastCalculatedAt: row.last_calculated_at
      }
    })

    // Sort by the requested field (avgProfit actually sorts by avgWinPercent now)
    const sortedWhales = sortBy === 'winRate'
      ? allWhales.sort((a, b) => b.winRate - a.winRate)
      : allWhales.sort((a, b) => b.avgWinPercent - a.avgWinPercent)

    // Take top N
    const leaderboard = sortedWhales.slice(0, limit)

    console.log(`✅ Found ${leaderboard.length} whales for leaderboard`)

    return NextResponse.json({
      leaderboard,
      sortBy,
      sortColumnLabel,
      limit,
      totalFound: leaderboard.length
    })

  } catch (error: any) {
    console.error('Whale leaderboard API error:', error)
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    )
  }
}
