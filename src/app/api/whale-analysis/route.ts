import { railwayClient } from '@/lib/database-clients'
import { getTokenSymbol } from '@/lib/token-symbols'

// Helper functions for whale_stats DB operations
async function getWhaleStats(wallet: string) {
  try {
    const result = await railwayClient.query(
      'SELECT * FROM whale_stats WHERE wallet_address = $1',
      [wallet]
    )
    return result.rows[0] || null
  } catch (error) {
    console.error('Error fetching whale stats:', error)
    return null
  }
}

async function getLastSwapTimestamp(wallet: string): Promise<number | null> {
  try {
    const result = await railwayClient.query(
      'SELECT MAX(timestamp) as last_timestamp FROM swaps WHERE fee_payer = $1',
      [wallet]
    )
    return result.rows[0]?.last_timestamp || null
  } catch (error) {
    console.error('Error fetching last swap timestamp:', error)
    return null
  }
}

async function saveWhaleStats(wallet: string, stats: WinRateStats, lastSwapTimestamp: number | null) {
  try {
    await railwayClient.query(`
      INSERT INTO whale_stats (
        wallet_address, total_trades, wins, losses, win_rate,
        avg_win_percent, avg_loss_percent, best_trade_token, best_trade_percent,
        worst_trade_token, worst_trade_percent, last_swap_timestamp, last_calculated_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
      ON CONFLICT (wallet_address) DO UPDATE SET
        total_trades = $2, wins = $3, losses = $4, win_rate = $5,
        avg_win_percent = $6, avg_loss_percent = $7, best_trade_token = $8, best_trade_percent = $9,
        worst_trade_token = $10, worst_trade_percent = $11, last_swap_timestamp = $12,
        last_calculated_at = NOW(), updated_at = NOW()
    `, [
      wallet,
      stats.totalTrades,
      stats.wins,
      stats.losses,
      stats.winRate,
      stats.avgWinPercent,
      stats.avgLossPercent,
      stats.bestTrade?.token || null,
      stats.bestTrade?.profitPercent || null,
      stats.worstTrade?.token || null,
      stats.worstTrade?.profitPercent || null,
      lastSwapTimestamp
    ])
    console.log(`✅ Saved whale stats for ${wallet}`)
  } catch (error) {
    console.error('Error saving whale stats:', error)
  }
}

interface TokenInflow {
  symbol: string
  mint: string
  totalSwaps: number
  inflow: number
  inflowUSD: number
  currentPrice: number
  marketCap: number
  priceChange24h: number
}

interface TokenOutflow {
  symbol: string
  mint: string
  totalSwaps: number
  outflow: number
  outflowUSD: number
  currentPrice: number
  marketCap: number
  priceChange24h: number
}

interface PortfolioHolding {
  symbol: string
  mint: string
  amount: number
  valueUSD: number
  percentOfPortfolio: number
  currentPrice: number
}

interface TokenTrade {
  token: string
  mint: string
  avgBuyPrice: number
  avgSellPrice: number
  totalBought: number
  totalSold: number
  profitPercent: number
  isWin: boolean
}

interface WinRateStats {
  totalTrades: number
  wins: number
  losses: number
  winRate: number
  avgWinPercent: number
  avgLossPercent: number
  bestTrade: { token: string; profitPercent: number } | null
  worstTrade: { token: string; profitPercent: number } | null
  trades: TokenTrade[]
}

interface WhaleAnalysis {
  walletAddress: string
  period: string
  tokenInflows: TokenInflow[]
  tokenOutflows: TokenOutflow[]
  portfolio: PortfolioHolding[]
  winRate: WinRateStats
  totalSwaps: number
  analysisTime: string
}

// Cache for price data
const priceCache = new Map<string, { price: number, marketCap: number, priceChange24h: number, timestamp: number }>()
const CACHE_DURATION = 5 * 60 * 1000 // 5 minutes

// Full analysis cache - 5 minutes per wallet
const ANALYSIS_CACHE_DURATION = 5 * 60 * 1000
const analysisCache = new Map<string, { data: WhaleAnalysis, timestamp: number }>()

// Get token supply for known tokens
async function getTokenSupply(mint: string, symbol: string): Promise<number | null> {
  const knownSupplies: { [key: string]: number } = {
    'SOL': 542_300_000,
    'USDC': 72_400_000_000,
    'USDT': 169_100_000_000,
    'GUN': 1_121_166_667,
    'CPOOL': 808_900_000,
    'PUMP': 1_000_000_000_000,
    'BIO': 1_900_000_000,
  }

  if (knownSupplies[symbol]) {
    return knownSupplies[symbol]
  }

  if (mint.endsWith('pump')) {
    return 1_000_000_000
  }

  if (mint.endsWith('bonk')) {
    return 1_000_000_000
  }

  return null
}

// Jupiter Price API
const getJupiterPriceData = async (mint: string): Promise<{ price: number, priceChange24h: number }> => {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3000)

    const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${mint}`, {
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (!response.ok) return { price: 0, priceChange24h: 0 }

    const data = await response.json()

    if (data[mint]) {
      const tokenData = data[mint]
      return {
        price: parseFloat(tokenData.usdPrice) || 0,
        priceChange24h: parseFloat(tokenData.priceChange24h) || 0
      }
    }

    return { price: 0, priceChange24h: 0 }
  } catch (error) {
    return { price: 0, priceChange24h: 0 }
  }
}

// DexScreener API with market cap
const getDexScreenerData = async (mint: string): Promise<{ price: number, marketCap: number, priceChange24h: number }> => {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, {
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (!response.ok) return { price: 0, marketCap: 0, priceChange24h: 0 }

    const data = await response.json()

    if (data.pairs && data.pairs.length > 0) {
      const pair = data.pairs[0]
      return {
        price: parseFloat(pair.priceUsd) || 0,
        marketCap: pair.fdv || pair.marketCap || 0,
        priceChange24h: parseFloat(pair.priceChange?.h24) || 0
      }
    }

    return { price: 0, marketCap: 0, priceChange24h: 0 }
  } catch (error) {
    return { price: 0, marketCap: 0, priceChange24h: 0 }
  }
}

// Get token price and market cap using consistent logic
const getTokenData = async (mint: string, fallbackSymbol: string): Promise<{ price: number, marketCap: number, priceChange24h: number, symbol: string }> => {
  // Check cache first
  const cached = priceCache.get(mint)
  if (cached && (Date.now() - cached.timestamp) < CACHE_DURATION) {
    const symbol = getTokenSymbol(mint, fallbackSymbol)
    return { price: cached.price, marketCap: cached.marketCap, priceChange24h: cached.priceChange24h, symbol }
  }

  const symbol = getTokenSymbol(mint, fallbackSymbol)

  // Dual API strategy: Call both APIs in parallel
  const [jupiterData, dexData] = await Promise.all([
    getJupiterPriceData(mint),
    getDexScreenerData(mint)
  ])

  const bestPrice = jupiterData.price || dexData.price || 0
  const bestPriceChange = jupiterData.priceChange24h || dexData.priceChange24h || 0

  // Use consistent market cap calculation logic from token-flows-summary
  const knownSupply = await getTokenSupply(mint, symbol)
  if (knownSupply) {
    const calculatedMarketCap = bestPrice > 0 ? bestPrice * knownSupply : 0

    const result = {
      price: bestPrice,
      marketCap: calculatedMarketCap,
      priceChange24h: bestPriceChange
    }

    priceCache.set(mint, { ...result, timestamp: Date.now() })
    return { ...result, symbol }
  }

  const finalResult = {
    price: bestPrice,
    marketCap: dexData.marketCap || 0,
    priceChange24h: bestPriceChange
  }

  priceCache.set(mint, { ...finalResult, timestamp: Date.now() })
  return { ...finalResult, symbol }
}

// Calculate token inflows and outflows separately
const calculateTokenFlows = async (swaps: any[]): Promise<{ inflows: TokenInflow[], outflows: TokenOutflow[] }> => {
  const tokenFlows: { [mint: string]: { symbol: string, bought: number, sold: number, buySwaps: number, sellSwaps: number } } = {}

  // Calculate net flows for each token
  swaps.forEach(swap => {
    // Track output tokens (bought)
    if (swap.output_token_mint && swap.output_token_amount) {
      const mint = swap.output_token_mint
      const amount = Number(swap.output_token_amount)

      if (!tokenFlows[mint]) {
        tokenFlows[mint] = { symbol: swap.output_token_symbol || 'Unknown', bought: 0, sold: 0, buySwaps: 0, sellSwaps: 0 }
      }
      tokenFlows[mint].bought += amount
      tokenFlows[mint].buySwaps += 1
    }

    // Track input tokens (sold)
    if (swap.input_token_mint && swap.input_token_amount) {
      const mint = swap.input_token_mint
      const amount = Number(swap.input_token_amount)

      if (!tokenFlows[mint]) {
        tokenFlows[mint] = { symbol: swap.input_token_symbol || 'Unknown', bought: 0, sold: 0, buySwaps: 0, sellSwaps: 0 }
      }
      tokenFlows[mint].sold += amount
      tokenFlows[mint].sellSwaps += 1
    }
  })

  // Get all unique token mints
  const allUniqueMints = Object.keys(tokenFlows)

  // Fetch ALL token prices in parallel (single batch)
  console.log(`📊 Fetching prices for ${allUniqueMints.length} unique tokens in parallel...`)
  const tokenDataMap = new Map<string, Awaited<ReturnType<typeof getTokenData>>>()

  await Promise.all(
    allUniqueMints.map(async (mint) => {
      const symbol = tokenFlows[mint].symbol
      const tokenData = await getTokenData(mint, symbol)
      tokenDataMap.set(mint, tokenData)
    })
  )

  // Calculate net flows and categorize as inflows or outflows
  const inflowsWithPrices: TokenInflow[] = []
  const outflowsWithPrices: TokenOutflow[] = []

  Object.entries(tokenFlows).forEach(([mint, data]) => {
    const tokenData = tokenDataMap.get(mint)!
    const netAmount = data.bought - data.sold
    const totalSwaps = data.buySwaps + data.sellSwaps

    if (netAmount > 0) {
      // Net inflow (bought more than sold)
      inflowsWithPrices.push({
        symbol: tokenData.symbol,
        mint,
        totalSwaps,
        inflow: netAmount,
        inflowUSD: netAmount * tokenData.price,
        currentPrice: tokenData.price,
        marketCap: tokenData.marketCap,
        priceChange24h: tokenData.priceChange24h
      })
    } else if (netAmount < 0) {
      // Net outflow (sold more than bought)
      outflowsWithPrices.push({
        symbol: tokenData.symbol,
        mint,
        totalSwaps,
        outflow: Math.abs(netAmount),
        outflowUSD: Math.abs(netAmount) * tokenData.price,
        currentPrice: tokenData.price,
        marketCap: tokenData.marketCap,
        priceChange24h: tokenData.priceChange24h
      })
    }
    // If netAmount === 0, token is neither in inflows nor outflows
  })

  return {
    inflows: inflowsWithPrices.sort((a, b) => b.inflowUSD - a.inflowUSD),
    outflows: outflowsWithPrices.sort((a, b) => b.outflowUSD - a.outflowUSD)
  }
}

// Calculate current portfolio holdings
const calculatePortfolio = (inflows: TokenInflow[], outflows: TokenOutflow[]): PortfolioHolding[] => {
  const solMint = 'So11111111111111111111111111111111111111112'
  const stablecoins = [
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
    'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  ]

  // Calculate net position for each token
  const netPositions: { [mint: string]: { symbol: string, amount: number, price: number } } = {}

  // Add inflows
  inflows.forEach(t => {
    if (!netPositions[t.mint]) {
      netPositions[t.mint] = { symbol: t.symbol, amount: 0, price: t.currentPrice }
    }
    netPositions[t.mint].amount += t.inflow
  })

  // Subtract outflows
  outflows.forEach(t => {
    if (!netPositions[t.mint]) {
      netPositions[t.mint] = { symbol: t.symbol, amount: 0, price: t.currentPrice }
    }
    netPositions[t.mint].amount -= t.outflow
  })

  // Only include tokens with positive net position
  const holdings = Object.entries(netPositions)
    .filter(([_, data]) => data.amount > 0)
    .map(([mint, data]) => ({
      symbol: data.symbol,
      mint,
      amount: data.amount,
      valueUSD: data.amount * data.price,
      currentPrice: data.price,
      percentOfPortfolio: 0 // Calculate after sorting
    }))

  // Calculate total portfolio value
  const totalValue = holdings.reduce((sum, h) => sum + h.valueUSD, 0)

  // Calculate percentages
  holdings.forEach(h => {
    h.percentOfPortfolio = totalValue > 0 ? (h.valueUSD / totalValue) * 100 : 0
  })

  // Sort: SOL first, then stablecoins, then by USD value
  holdings.sort((a, b) => {
    if (a.mint === solMint) return -1
    if (b.mint === solMint) return 1
    if (stablecoins.includes(a.mint) && !stablecoins.includes(b.mint)) return -1
    if (stablecoins.includes(b.mint) && !stablecoins.includes(a.mint)) return 1
    return b.valueUSD - a.valueUSD
  })

  return holdings
}

// ============================================================================
// NOTE: Historical price calculation and win rate logic has been moved to
// /api/populate-whale-stats endpoint. This endpoint now uses pre-calculated
// stats from the whale_stats database instead of calculating on-demand.
// ============================================================================

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const wallet = searchParams.get('wallet')
    const period = searchParams.get('period') || '1D'

    if (!wallet) {
      return Response.json({ error: 'Wallet address is required' }, { status: 400 })
    }

    // Check cache
    const cacheKey = `${wallet}_${period}`
    const cached = analysisCache.get(cacheKey)
    if (cached && (Date.now() - cached.timestamp) < ANALYSIS_CACHE_DURATION) {
      console.log(`✅ Returning cached whale analysis for ${wallet}`)
      return Response.json(cached.data)
    }

    console.log(`🔄 Analyzing whale wallet ${wallet} for period ${period}...`)

    // Calculate time filter
    const now = Date.now()
    let timeAgo: number

    switch (period) {
      case '10M': timeAgo = now - (10 * 60 * 1000); break
      case '30M': timeAgo = now - (30 * 60 * 1000); break
      case '1H': timeAgo = now - (1 * 60 * 60 * 1000); break
      case '2H': timeAgo = now - (2 * 60 * 60 * 1000); break
      case '4H': timeAgo = now - (4 * 60 * 60 * 1000); break
      case '12H': timeAgo = now - (12 * 60 * 60 * 1000); break
      case '1D': timeAgo = now - (24 * 60 * 60 * 1000); break
      case '3D': timeAgo = now - (3 * 24 * 60 * 60 * 1000); break
      case '1W': timeAgo = now - (7 * 24 * 60 * 60 * 1000); break
      case '1MO': timeAgo = now - (30 * 24 * 60 * 60 * 1000); break
      default: timeAgo = now - (24 * 60 * 60 * 1000); break
    }

    // Fetch period-filtered swaps for flows/portfolio
    const periodQuery = `
      SELECT timestamp, signature, input_token_mint, input_token_amount, input_token_symbol,
             output_token_mint, output_token_amount, output_token_symbol
      FROM swaps
      WHERE fee_payer = $1 AND timestamp >= $2
      ORDER BY timestamp ASC
    `

    const periodResult = await railwayClient.query(periodQuery, [wallet, timeAgo])
    const periodSwaps = periodResult.rows

    // ALWAYS use cached stats from whale_stats database (no on-demand recalculation to avoid Birdeye API delays)
    let winRate: WinRateStats
    const cachedStats = await getWhaleStats(wallet)

    if (cachedStats) {
      console.log(`📊 Using cached win rate stats for ${wallet}`)

      winRate = {
        totalTrades: Number(cachedStats.total_trades),
        wins: Number(cachedStats.wins),
        losses: Number(cachedStats.losses),
        winRate: Number(cachedStats.win_rate),
        avgWinPercent: Number(cachedStats.avg_win_percent),
        avgLossPercent: Number(cachedStats.avg_loss_percent),
        bestTrade: cachedStats.best_trade_token ? {
          token: cachedStats.best_trade_token,
          profitPercent: Number(cachedStats.best_trade_percent)
        } : null,
        worstTrade: cachedStats.worst_trade_token ? {
          token: cachedStats.worst_trade_token,
          profitPercent: Number(cachedStats.worst_trade_percent)
        } : null,
        trades: [] // Empty trades array (not needed for display, avoids Birdeye API delays)
      }
    } else {
      // No cached stats - return empty state (user should trigger populate-whale-stats first)
      console.log(`⚠️  No cached stats found for ${wallet}. Please run populate-whale-stats first.`)

      winRate = {
        totalTrades: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        avgWinPercent: 0,
        avgLossPercent: 0,
        bestTrade: null,
        worstTrade: null,
        trades: []
      }
    }

    if (!periodSwaps || periodSwaps.length === 0) {
      return Response.json({
        walletAddress: wallet,
        period,
        tokenInflows: [],
        tokenOutflows: [],
        portfolio: [],
        winRate: {
          totalTrades: 0,
          wins: 0,
          losses: 0,
          winRate: 0,
          avgWinPercent: 0,
          avgLossPercent: 0,
          bestTrade: null,
          worstTrade: null,
          trades: []
        },
        totalSwaps: 0,
        analysisTime: new Date().toISOString()
      })
    }

    // Calculate metrics: flows/portfolio use period data, winRate already calculated above
    const { inflows, outflows } = await calculateTokenFlows(periodSwaps)
    const portfolio = calculatePortfolio(inflows, outflows)

    const analysis: WhaleAnalysis = {
      walletAddress: wallet,
      period,
      tokenInflows: inflows,
      tokenOutflows: outflows,
      portfolio,
      winRate,
      totalSwaps: periodSwaps.length,
      analysisTime: new Date().toISOString()
    }

    // Cache the result
    analysisCache.set(cacheKey, {
      data: analysis,
      timestamp: Date.now()
    })

    console.log(`✅ Completed analysis for ${wallet}: ${periodSwaps.length} period swaps, ${winRate.totalTrades} trades, ${winRate.winRate.toFixed(1)}% winrate`)

    return Response.json(analysis)

  } catch (error) {
    console.error('Whale analysis API error:', error)
    return Response.json({
      error: 'Internal server error',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}
