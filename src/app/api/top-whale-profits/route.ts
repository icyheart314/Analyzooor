import { railwayClient } from '@/lib/database-clients'
import { getTokenSymbol } from '@/lib/token-symbols'
import { getCachedWhaleProfits, setCachedWhaleProfits, isCalculating, setCalculating } from '@/lib/whale-profits-cache'

interface WhaleProfitData {
  tokenSymbol: string
  tokenAddress: string
  transactionTime: number
  buyPrice: number
  currentPrice: number
  profitPercent: number
  marketCap: number
  signature: string
}

const CACHE_DURATION = 5 * 60 * 1000 // 5 minutes
const priceCache = new Map<string, { price: number, marketCap: number, timestamp: number }>()

// Jupiter Price API for accurate pricing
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

// DexScreener API for market cap data and backup pricing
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

const getSupplyFromCoinGecko = async (mint: string): Promise<number | null> => {
  try {
    const response = await fetch(`https://api.coingecko.com/api/v3/coins/solana/contract/${mint}`)
    if (response.ok) {
      const data = await response.json()
      return data?.market_data?.circulating_supply || data?.market_data?.total_supply || null
    }
  } catch (error) {
  }
  return null
}

const getTokenSupply = async (mint: string, symbol: string): Promise<number | null> => {
  // Try CoinGecko API first for supply data
  const supply = await getSupplyFromCoinGecko(mint)
  if (supply) {
    return supply
  }

  // Fallback to hardcoded supplies (synced with telegram bot)
  const knownSupplies: { [key: string]: number } = {
    'SOL': 542_300_000, // 542.3M SOL circulating supply
    'USDC': 72_400_000_000, // 72.4B USDC circulating supply
    'USDT': 169_100_000_000, // 169.1B USDT circulating supply
    'GUN': 1_121_166_667,  // 1.121B circulating supply
    'CPOOL': 808_900_000,  // 808.9M circulating supply
    'PUMP': 1_000_000_000_000, // 1 quadrillion (1000 billion) circulating supply
    'BIO': 1_900_000_000, // 1.9B circulating supply
  }

  // Check by symbol first
  if (knownSupplies[symbol]) {
    return knownSupplies[symbol]
  }

  // Check by mint address patterns - ONLY pump.fun tokens that end with "pump"
  if (mint.endsWith('pump')) {
    return 1_000_000_000  // 1B supply for pump.fun tokens
  }

  // Check for bonk tokens
  if (mint.endsWith('bonk')) {
    return 1_000_000_000  // 1B supply for bonk tokens
  }

  return null // Unknown supply, use API
}

// Dual API approach using Jupiter and DexScreener (same as telegram bot)
const getTokenData = async (mint: string, fallbackSymbol: string): Promise<{ price: number, marketCap: number, symbol: string }> => {
  // Check cache first
  const cached = priceCache.get(mint)
  if (cached && (Date.now() - cached.timestamp) < CACHE_DURATION) {
    const symbol = getTokenSymbol(mint, fallbackSymbol)
    return { price: cached.price, marketCap: cached.marketCap, symbol }
  }

  const symbol = getTokenSymbol(mint, fallbackSymbol)

  // 🚀 DUAL API STRATEGY: Jupiter first, DexScreener backup
  const jupiterData = await getJupiterPriceData(mint)
  const dexData = await getDexScreenerData(mint)

  // Choose best price: Jupiter first (more accurate), then DexScreener
  const bestPrice = jupiterData.price || dexData.price || 0

  // Priority 1: ALWAYS use hardcoded supply calculation if available
  const knownSupply = await getTokenSupply(mint, symbol)
  if (knownSupply) {
    const calculatedMarketCap = bestPrice > 0 ? bestPrice * knownSupply : 0

    // Cache the result
    priceCache.set(mint, {
      price: bestPrice,
      marketCap: calculatedMarketCap,
      timestamp: Date.now()
    })

    return {
      price: bestPrice,
      marketCap: calculatedMarketCap,
      symbol
    }
  }

  // Priority 2: Use DexScreener market cap for unknown supply tokens
  const finalMarketCap = dexData.marketCap || 0

  // Cache the result
  priceCache.set(mint, {
    price: bestPrice,
    marketCap: finalMarketCap,
    timestamp: Date.now()
  })

  return {
    price: bestPrice,
    marketCap: finalMarketCap,
    symbol
  }
}

// Helper function to get historical SOL price at specific timestamp
const getHistoricalSolPrice = async (timestamp: number): Promise<number> => {
  try {
    // Query database for closest timestamp price (collected every 1 min)
    const query = `
      SELECT price
      FROM sol_historical_prices
      ORDER BY ABS(timestamp - $1)
      LIMIT 1
    `

    const result = await railwayClient.query(query, [timestamp])

    if (result.rows && result.rows.length > 0) {
      const price = parseFloat(result.rows[0].price)
      if (price > 0) {
        return price
      }
    }

    // Fallback: No historical data found, use current price
    console.log(`[Historical SOL] No data for ${new Date(timestamp).toISOString()}, using current price`)
    const solData = await getTokenData('So11111111111111111111111111111111111111112', 'SOL')
    return solData.price || 140 // Fallback if API fails

  } catch (error) {
    console.error('[Historical SOL] Error:', error)
    // Fallback to current price on error
    try {
      const solData = await getTokenData('So11111111111111111111111111111111111111112', 'SOL')
      return solData.price || 140
    } catch {
      return 140 // Hardcoded fallback
    }
  }
}



export async function GET() {
  try {
    // Always serve cached data if available (cron handles all calculations)
    const cached = getCachedWhaleProfits()
    if (cached) {
      console.log('[Top Whale Profits] ✅ Serving from cache (instant)')
      return Response.json(cached)
    }

    // No cache - calculate once (only happens on first request or server restart)
    if (isCalculating()) {
      console.log('[Top Whale Profits] ⏳ Calculation in progress, please wait...')
      return Response.json({ message: 'Calculation in progress, please refresh in a moment' }, { status: 202 })
    }

    console.log('[Top Whale Profits] 🔄 No cache found, calculating for first time...')
    setCalculating(true)

    // Blacklist SOL and common stablecoins as outputs
    const blacklistedTokens = [
      'So11111111111111111111111111111111111111112', // SOL
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
      'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
      'A9mUU4qviSctJVPJdBJWkb28deg915LYJKrzQ19ji3FM', // USDCet
      'USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB',  // USD1 (World Liberty Financial)
      'Bn113WT6rbdgwrm12UJtnmNqGqZjY4it2WoUQuQopFVn'  // wLUNA
    ]

    const stablecoins = [
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
      'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
      'A9mUU4qviSctJVPJdBJWkb28deg915LYJKrzQ19ji3FM'  // USDCet
    ]
    const solMint = 'So11111111111111111111111111111111111111112'

    // Get recent buying transactions from last 24 hours (limit to prevent timeout)
    const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000)
    
    const query = `
      SELECT timestamp, input_token_mint, input_token_amount, output_token_mint,
             output_token_amount, output_token_symbol, signature
      FROM swaps
      WHERE timestamp >= $1
        AND output_token_mint IS NOT NULL
        AND input_token_mint IS NOT NULL
        AND input_token_amount > 0
        AND output_token_amount > 0
      ORDER BY timestamp DESC
    `

    const result = await railwayClient.query(query, [oneDayAgo])
    const swaps = result.rows

    if (!swaps) {
      return Response.json({
        error: 'Failed to fetch swaps from database'
      }, { status: 500 })
    }

    if (!swaps || swaps.length === 0) {
      return Response.json([])
    }

    // Filter for BUYING transactions: Any swap that results in receiving a token
    const tokenPurchases = swaps.filter(swap => {
      // BUYING = receiving any token that's not blacklisted (not SOL/USDC/USDT)
      const outputIsBlacklisted = blacklistedTokens.includes(swap.output_token_mint)
      const isBuyingTransaction = !outputIsBlacklisted


      return isBuyingTransaction
    })

    // 🚀 OPTIMIZATION: Get unique tokens first, then batch fetch prices (avoid 1000+ API calls)
    const uniqueTokens = new Set(tokenPurchases.map(swap => swap.output_token_mint))

    // Create a map of token mint → symbol from database
    const tokenSymbolMap = new Map<string, string>()
    for (const swap of tokenPurchases) {
      if (swap.output_token_symbol && !tokenSymbolMap.has(swap.output_token_mint)) {
        tokenSymbolMap.set(swap.output_token_mint, swap.output_token_symbol)
      }
    }

    // Round timestamps to nearest minute for historical SOL price lookup
    // This reduces 9000+ unique timestamps to ~1440 (24 hours * 60 minutes)
    // Note: GitHub Actions collects SOL prices every 5 min, query finds closest match
    const roundToMinute = (timestamp: number) => Math.floor(timestamp / 60000) * 60000
    const uniqueTimestamps = new Set(tokenPurchases.map(swap => roundToMinute(swap.timestamp)))

    // Batch fetch token prices for all unique tokens in parallel (20x faster)
    console.log(`[Top Whale Profits] Fetching prices for ${uniqueTokens.size} unique tokens...`)
    const tokenPriceMap = new Map<string, { price: number, marketCap: number, symbol: string }>()

    const tokenPromises = Array.from(uniqueTokens).map(async (tokenMint) => {
      const fallbackSymbol = tokenSymbolMap.get(tokenMint) || 'Unknown'
      const tokenData = await getTokenData(tokenMint, fallbackSymbol)
      return { tokenMint, tokenData }
    })

    const tokenResults = await Promise.all(tokenPromises)
    tokenResults.forEach(({ tokenMint, tokenData }) => {
      tokenPriceMap.set(tokenMint, tokenData)
    })

    // Batch fetch historical SOL prices for unique timestamps in parallel
    console.log(`[Top Whale Profits] Fetching SOL prices for ${uniqueTimestamps.size} unique timestamps...`)
    const solPriceMap = new Map<number, number>()

    const solPromises = Array.from(uniqueTimestamps).map(async (timestamp) => {
      const solPrice = await getHistoricalSolPrice(timestamp)
      return { timestamp, solPrice }
    })

    const solResults = await Promise.all(solPromises)
    solResults.forEach(({ timestamp, solPrice }) => {
      solPriceMap.set(timestamp, solPrice)
    })

    // Calculate profits for ALL purchases using pre-fetched data
    const profitPromises = tokenPurchases.map(async (swap) => {
      try {
        // Use pre-fetched price data
        const tokenData = tokenPriceMap.get(swap.output_token_mint)
        if (!tokenData) return null

        const currentPrice = tokenData.price
        if (!currentPrice || currentPrice <= 0) return null

        // Use pre-fetched historical SOL price (rounded to nearest minute)
        const roundedTimestamp = Math.floor(swap.timestamp / 60000) * 60000
        const historicalSolPrice = solPriceMap.get(roundedTimestamp) || 140

        // Calculate REAL buy price from swap transaction data
        let buyPrice = 0
        const currentPriceForProfit = currentPrice // Use current price for profit calculation

        const inputIsSol = swap.input_token_mint === solMint
        const inputIsStable = stablecoins.includes(swap.input_token_mint)

        if (inputIsSol) {
          // SOL -> Token: (SOL amount * historical SOL price) / token amount = buy price per token
          const solAmount = swap.input_token_amount // Already in decimal format (e.g., 1.5 SOL)
          const usdValue = solAmount * historicalSolPrice // Use historical price
          const tokenAmount = swap.output_token_amount
          buyPrice = usdValue / tokenAmount

        } else if (inputIsStable) {
          // Stablecoin -> Token: stablecoin amount / token amount = buy price per token
          const stableAmount = swap.input_token_amount // Already in decimal format (e.g., 100 USDC)
          const tokenAmount = swap.output_token_amount
          buyPrice = stableAmount / tokenAmount
        } else {
          // Blacklist other token swaps - only show real SOL/stablecoin data
          return null
        }


        // Skip if we don't have real buy price
        if (!buyPrice || buyPrice <= 0) {
          return null
        }

        // Calculate profit percentage using CURRENT price vs buy price
        const profitPercent = ((currentPriceForProfit - buyPrice) / buyPrice) * 100

        // Filter: Only show profitable tokens (>0%)
        if (profitPercent <= 0) return null

        return {
          tokenSymbol: tokenData.symbol,
          tokenAddress: swap.output_token_mint,
          transactionTime: Number(swap.timestamp), // Ensure it's a number
          buyPrice,
          currentPrice: currentPriceForProfit,
          profitPercent,
          marketCap: tokenData.marketCap,
          signature: swap.signature
        } as WhaleProfitData
      } catch (error) {
        return null
      }
    })

    const results = await Promise.all(profitPromises)
    const validProfits = results.filter(profit => profit !== null) as WhaleProfitData[]

    // For each unique token, keep only the purchase with LOWEST buying price
    const lowestBuyPriceByToken = new Map<string, WhaleProfitData>()

    for (const profit of validProfits) {
      const existing = lowestBuyPriceByToken.get(profit.tokenAddress)

      // If no existing entry OR this buy price is lower, update it
      if (!existing || profit.buyPrice < existing.buyPrice) {
        lowestBuyPriceByToken.set(profit.tokenAddress, profit)
      }
    }

    // Convert map to array and sort by profit percentage, get top 10
    const top10Profits = Array.from(lowestBuyPriceByToken.values())
      .sort((a, b) => b.profitPercent - a.profitPercent)
      .slice(0, 10)

    // Cache the response in external cache (persists across hot-reloads)
    setCachedWhaleProfits(top10Profits)

    console.log('[Top Whale Profits] ✅ Calculated and cached', top10Profits.length, 'results')

    return Response.json(top10Profits)

  } catch (error) {
    console.error('Top whale profits API error:', error)
    return Response.json({
      error: 'Internal server error',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}