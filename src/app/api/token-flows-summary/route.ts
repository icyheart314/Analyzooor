import { railwayClient } from '@/lib/database-clients'
import { getTokenSymbol } from '@/lib/token-symbols'
import { getCachedTokenFlows, setCachedTokenFlows } from '@/lib/token-flows-cache'

interface TokenFlow {
  symbol: string
  mint: string
  netInflow: number
  netInflowUSD: number
  swapCount: number
  uniqueWhales: number
  price: number
  marketCap: number
  priceChange24h: number
}

// Token data cache with 10-minute expiry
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

  const knownSupply = await getTokenSupply(mint, symbol)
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

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const period = searchParams.get('period') || '1H'
    const limit = parseInt(searchParams.get('limit') || '10')
    const sortBy = searchParams.get('sortBy') || 'netInflowUSD' // netInflowUSD, swapCount, uniqueWhales, marketCap
    const minMc = searchParams.get('minMc') ? parseFloat(searchParams.get('minMc')!) : null
    const maxMc = searchParams.get('maxMc') ? parseFloat(searchParams.get('maxMc')!) : null
    const tokenFilter = searchParams.get('token') // Filter by token symbol or CA

    // Market cap filtering function
    const filterByMarketCap = (tokens: any[]) => {
      return tokens.filter(token => {
        if (minMc !== null && token.marketCap < minMc) return false
        if (maxMc !== null && token.marketCap > maxMc) return false
        return true
      })
    }

    // Token filtering function
    const filterByToken = (tokens: any[]) => {
      if (!tokenFilter) return tokens

      const filterUpper = tokenFilter.toUpperCase().trim()
      return tokens.filter(token => {
        // Match by symbol or CA (trim and case-insensitive)
        if (token.symbol.toUpperCase().trim() === filterUpper) return true
        if (token.mint === tokenFilter || token.mint.startsWith(tokenFilter)) return true
        return false
      })
    }

    // Sorting function
    const sortTokens = (tokens: any[], sortField: string) => {
      return [...tokens].sort((a, b) => {
        if (sortField === 'netInflowUSD') {
          return Math.abs(b.netInflowUSD) - Math.abs(a.netInflowUSD)
        } else if (sortField === 'swapCount') {
          return b.swapCount - a.swapCount
        } else if (sortField === 'uniqueWhales') {
          return b.uniqueWhales - a.uniqueWhales
        } else if (sortField === 'marketCap') {
          return b.marketCap - a.marketCap
        }
        return 0
      })
    }

    // Check cache first for ALL periods (pre-calculated by background job with dynamic TTL)
    const cached = getCachedTokenFlows(period)
    if (cached) {
      const cacheAge = Math.round((Date.now() - cached.calculatedAt) / 1000)
      console.log(`✅ Serving cached data for ${period} (age: ${cacheAge}s)`)

      let filteredInflows = cached.inflows
      let filteredOutflows = cached.outflows

      // Apply token filter if specified
      if (tokenFilter) {
        filteredInflows = filterByToken(filteredInflows)
        filteredOutflows = filterByToken(filteredOutflows)
      }

      // Apply market cap filter if specified
      if (minMc !== null || maxMc !== null) {
        filteredInflows = filterByMarketCap(filteredInflows)
        filteredOutflows = filterByMarketCap(filteredOutflows)
      }

      return Response.json({
        inflows: sortTokens(filteredInflows, sortBy).slice(0, limit),
        outflows: sortTokens(filteredOutflows, sortBy).slice(0, limit),
        period: cached.period,
        timestamp: cached.timestamp,
        sortBy,
        minMc,
        maxMc,
        token: tokenFilter,
        cached: true,
        cacheAge
      }, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        }
      })
    }
    console.log(`⚠️ Cache miss for ${period}, calculating live...`)

    // Calculate timestamp filter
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
      default: timeAgo = now - (60 * 60 * 1000); break
    }

    // Fetch swaps from database
    const query = `
      SELECT fee_payer, input_token_mint, input_token_amount, input_token_symbol,
             output_token_mint, output_token_amount, output_token_symbol
      FROM swaps
      WHERE timestamp >= $1
      ORDER BY timestamp DESC
    `

    const result = await railwayClient.query(query, [timeAgo])
    const swaps = result.rows

    if (!swaps || swaps.length === 0) {
      return Response.json({
        inflows: [],
        outflows: [],
        period,
        timestamp: new Date().toISOString()
      })
    }

    // Calculate net inflows
    const tokenFlows: { [mint: string]: { symbol: string, netInflow: number, swapCount: number, uniqueWhales: Set<string> } } = {}

    swaps.forEach(swap => {
      // Track output tokens (bought)
      if (swap.output_token_mint && swap.output_token_amount) {
        const mint = swap.output_token_mint
        const symbol = getTokenSymbol(mint, swap.output_token_symbol)

        let amount = parseFloat(swap.output_token_amount) || 0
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

      // Track input tokens (sold)
      if (swap.input_token_mint && swap.input_token_amount) {
        const mint = swap.input_token_mint
        const symbol = getTokenSymbol(mint, swap.input_token_symbol)

        let amount = parseFloat(swap.input_token_amount) || 0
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

    // Get price data for tokens (batch process)
    const tokenEntries = Object.entries(tokenFlows)
    const BATCH_SIZE = 10
    const inflowArray: TokenFlow[] = []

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

      inflowArray.push(...batchResults)

      // Small delay between batches
      if (i + BATCH_SIZE < tokenEntries.length) {
        await new Promise(resolve => setTimeout(resolve, 200))
      }
    }

    // Filter, separate and sort inflows/outflows
    let inflowsFiltered = inflowArray.filter(token => token.netInflowUSD > 0)
    let outflowsFiltered = inflowArray.filter(token => token.netInflowUSD < 0)

    // Cache the unfiltered results (before applying filters) for future requests
    const timestamp = new Date().toISOString()
    setCachedTokenFlows(period, {
      inflows: inflowsFiltered,
      outflows: outflowsFiltered,
      period,
      timestamp
    })

    // Apply token filter if specified
    if (tokenFilter) {
      inflowsFiltered = filterByToken(inflowsFiltered)
      outflowsFiltered = filterByToken(outflowsFiltered)
    }

    // Apply market cap filter if specified
    if (minMc !== null || maxMc !== null) {
      inflowsFiltered = filterByMarketCap(inflowsFiltered)
      outflowsFiltered = filterByMarketCap(outflowsFiltered)
    }

    const inflows = sortTokens(inflowsFiltered, sortBy).slice(0, limit)
    const outflows = sortTokens(outflowsFiltered, sortBy).slice(0, limit)

    return Response.json({
      inflows,
      outflows,
      sortBy,
      minMc,
      maxMc,
      token: tokenFilter,
      period,
      timestamp
    })

  } catch (error) {
    console.error('Token flows summary API error:', error)
    return Response.json({
      error: 'Internal server error',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}
