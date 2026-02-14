import { NextRequest } from 'next/server'
import { railwayClient } from '@/lib/database-clients'
import { setCachedTokenFlows } from '@/lib/token-flows-cache'
import { getTokenSymbol } from '@/lib/token-symbols'

// Token price cache with 10-minute expiry
const priceCache = new Map<string, { price: number, marketCap: number, priceChange24h: number, timestamp: number }>()
const CACHE_DURATION = 10 * 60 * 1000 // 10 minutes

// Jupiter Price API
async function getJupiterPriceData(mint: string): Promise<{ price: number, priceChange24h: number }> {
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

// DexScreener API
async function getDexScreenerData(mint: string): Promise<{ price: number, marketCap: number, priceChange24h: number }> {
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

// Get token supply
function getTokenSupply(mint: string, symbol: string): number | null {
  const knownSupplies: { [key: string]: number } = {
    'SOL': 542_300_000,
    'USDC': 72_400_000_000,
    'USDT': 169_100_000_000,
    'USD1': 158_045_378,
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

// Get token data with caching
async function getTokenData(mint: string, symbol: string): Promise<{ price: number, marketCap: number, priceChange24h: number }> {
  const cached = priceCache.get(mint)
  if (cached && (Date.now() - cached.timestamp) < CACHE_DURATION) {
    return { price: cached.price, marketCap: cached.marketCap || 0, priceChange24h: cached.priceChange24h || 0 }
  }

  const jupiterData = await getJupiterPriceData(mint)
  const dexData = await getDexScreenerData(mint)

  const bestPrice = jupiterData.price || dexData.price || 0
  const bestPriceChange = jupiterData.priceChange24h || dexData.priceChange24h || 0

  const knownSupply = getTokenSupply(mint, symbol)
  if (knownSupply) {
    const calculatedMarketCap = bestPrice > 0 ? bestPrice * knownSupply : 0

    const result = {
      price: bestPrice,
      marketCap: calculatedMarketCap,
      priceChange24h: bestPriceChange
    }

    priceCache.set(mint, { ...result, timestamp: Date.now() })
    return result
  }

  const finalResult = {
    price: bestPrice,
    marketCap: dexData.marketCap || 0,
    priceChange24h: bestPriceChange
  }

  priceCache.set(mint, { ...finalResult, timestamp: Date.now() })
  return finalResult
}

// Calculate token flows for a period
async function calculateTokenFlows(period: string) {
  console.log(`🔄 Pre-calculating token flows for ${period}...`)

  const periodMap: { [key: string]: number } = {
    '10M': 10 * 60 * 1000,
    '30M': 30 * 60 * 1000,
    '1H': 1 * 60 * 60 * 1000,
    '2H': 2 * 60 * 60 * 1000,
    '4H': 4 * 60 * 60 * 1000,
    '12H': 12 * 60 * 60 * 1000,
    '1D': 24 * 60 * 60 * 1000,
  }

  const timeFilter = periodMap[period]
  if (!timeFilter) {
    throw new Error(`Unsupported period: ${period}`)
  }

  const since = Date.now() - timeFilter

  // Fetch swaps from database using raw SQL
  const query = `
    SELECT fee_payer, input_token_mint, input_token_amount, input_token_symbol,
           output_token_mint, output_token_amount, output_token_symbol
    FROM swaps
    WHERE timestamp >= $1
    ORDER BY timestamp DESC
  `

  const result = await railwayClient.query(query, [since])
  const swaps = result.rows

  // Calculate net inflows per token
  const tokenFlows: { [mint: string]: { symbol: string, netInflow: number, swapCount: number, uniqueWhales: Set<string> } } = {}

  swaps.forEach((swap: any) => {
    // Process output token (bought by whales)
    if (swap.output_token_mint && swap.output_token_amount) {
      const mint = swap.output_token_mint
      const symbol = getTokenSymbol(mint, swap.output_token_symbol)
      let amount = swap.output_token_amount

      if (symbol === 'SOL' && amount > 1000000) {
        amount = amount / 1e9
      }

      if (!tokenFlows[mint]) {
        tokenFlows[mint] = { symbol, netInflow: 0, swapCount: 0, uniqueWhales: new Set() }
      }
      tokenFlows[mint].netInflow += amount
      tokenFlows[mint].swapCount += 1
      tokenFlows[mint].uniqueWhales.add(swap.fee_payer)
    }

    // Process input token (sold by whales)
    if (swap.input_token_mint && swap.input_token_amount) {
      const mint = swap.input_token_mint
      const symbol = getTokenSymbol(mint, swap.input_token_symbol)
      let amount = swap.input_token_amount

      if (symbol === 'SOL' && amount > 1000000) {
        amount = amount / 1e9
      }

      if (!tokenFlows[mint]) {
        tokenFlows[mint] = { symbol, netInflow: 0, swapCount: 0, uniqueWhales: new Set() }
      }
      tokenFlows[mint].netInflow -= amount
      tokenFlows[mint].swapCount += 1
      tokenFlows[mint].uniqueWhales.add(swap.fee_payer)
    }
  })

  const tokenEntries = Object.entries(tokenFlows)
  console.log(`💎 Processing ${tokenEntries.length} unique tokens for ${period}`)

  // Fetch prices for all tokens in batches
  const BATCH_SIZE = 15
  const allTokenData = []

  for (let i = 0; i < tokenEntries.length; i += BATCH_SIZE) {
    const batch = tokenEntries.slice(i, i + BATCH_SIZE)

    const batchResults = await Promise.all(
      batch.map(async ([mint, data]) => {
        const tokenData = await getTokenData(mint, data.symbol)
        const netInflowUSD = data.netInflow * tokenData.price

        return {
          mint,
          symbol: data.symbol,
          netInflow: data.netInflow,
          swapCount: data.swapCount,
          uniqueWhales: data.uniqueWhales.size,
          price: tokenData.price,
          marketCap: tokenData.marketCap,
          priceChange24h: tokenData.priceChange24h,
          netInflowUSD
        }
      })
    )

    allTokenData.push(...batchResults)

    // Delay between batches to avoid rate limits
    if (i + BATCH_SIZE < tokenEntries.length) {
      await new Promise(resolve => setTimeout(resolve, 150))
    }
  }

  // Sort and return ALL inflows/outflows (no limit - filtering happens at query time)
  const inflows = allTokenData
    .filter(token => token.netInflowUSD > 0)
    .sort((a, b) => b.netInflowUSD - a.netInflowUSD)

  const outflows = allTokenData
    .filter(token => token.netInflowUSD < 0)
    .sort((a, b) => a.netInflowUSD - b.netInflowUSD)

  console.log(`✅ Pre-calculated ${period}: ${inflows.length} inflows, ${outflows.length} outflows`)

  return { inflows, outflows, period, timestamp: new Date().toISOString() }
}

// Background job endpoint
export async function GET(request: NextRequest) {
  try {
    console.log('🚀 Starting token flows pre-calculation job...')

    // Pre-calculate all popular periods for better cache coverage
    // Ordered by calculation cost (most expensive first to parallelize later if needed)
    const periods = ['1D', '12H', '4H', '2H', '1H', '30M', '10M']
    const results = []

    for (const period of periods) {
      try {
        console.log(`📊 Calculating ${period}...`)
        const data = await calculateTokenFlows(period)
        setCachedTokenFlows(period, data)
        results.push({
          period,
          success: true,
          inflows: data.inflows.length,
          outflows: data.outflows.length
        })
        console.log(`✅ ${period} cached: ${data.inflows.length} inflows, ${data.outflows.length} outflows`)
      } catch (periodError) {
        console.error(`❌ Error calculating ${period}:`, periodError)
        results.push({
          period,
          success: false,
          error: periodError instanceof Error ? periodError.message : 'Unknown error'
        })
      }
    }

    const successCount = results.filter(r => r.success).length
    console.log(`✅ Token flows pre-calculation completed: ${successCount}/${periods.length} successful`)

    return Response.json({
      success: true,
      message: `Token flows pre-calculated and cached (${successCount}/${periods.length} successful)`,
      results,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('❌ Pre-calculation job error:', error)
    return Response.json({
      error: 'Pre-calculation failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}
