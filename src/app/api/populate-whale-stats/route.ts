import { railwayClient } from '@/lib/database-clients'
import { NextResponse } from 'next/server'
import { getTokenSymbol } from '@/lib/token-symbols'

const solMint = 'So11111111111111111111111111111111111111112'
const stablecoins = [
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'A9mUU4qviSctJVPJdBJWkb28deg915LYJKrzQ19ji3FM', // USDCet
]

// Cache for SOL price (only fetch once per run)
let cachedSolPrice: number | null = null

// Get current SOL price in USD from Birdeye
async function getSolPrice(): Promise<number> {
  if (cachedSolPrice) return cachedSolPrice

  try {
    const response = await fetch(
      `https://public-api.birdeye.so/defi/price?address=${solMint}`,
      {
        headers: {
          'X-API-KEY': process.env.BIRDEYE_API_KEY || '',
        },
      }
    )

    if (!response.ok) {
      console.error('Failed to fetch SOL price:', response.status)
      return 200 // Fallback to $200
    }

    const data = await response.json()
    cachedSolPrice = data.data?.value || 200
    console.log(`📊 SOL Price: $${cachedSolPrice}`)
    return cachedSolPrice
  } catch (error) {
    console.error('Error fetching SOL price:', error)
    return 200 // Fallback to $200
  }
}

// Historical price cache - cache indefinitely since historical data never changes
const historicalPriceCache = new Map<string, number>()
const historicalSolPriceCache = new Map<number, number>()

// Get historical SOL price in USD at a specific timestamp (rounded to nearest hour)
async function getHistoricalSolPrice(timestamp: number): Promise<number> {
  try {
    // Round to start of hour to reduce API calls while maintaining good accuracy
    const timestampSeconds = Math.floor(timestamp / 1000)
    const startOfHour = Math.floor(timestampSeconds / 3600) * 3600  // 3600 = seconds in an hour

    const cached = historicalSolPriceCache.get(startOfHour)
    if (cached !== undefined) {
      return cached
    }

    const apiKey = process.env.BIRDEYE_API_KEY
    if (!apiKey) {
      console.warn('No Birdeye API key found')
      return 200 // Fallback
    }

    await new Promise(resolve => setTimeout(resolve, 50)) // Rate limit

    const response = await fetch(
      `https://public-api.birdeye.so/defi/historical_price_unix?address=${solMint}&unixtime=${startOfHour}`,
      {
        headers: {
          'X-API-KEY': apiKey,
          'x-chain': 'solana'
        },
        signal: AbortSignal.timeout(10000)
      }
    )

    if (!response.ok) {
      return 200 // Fallback
    }

    const data = await response.json()

    if (data.success && data.data?.value) {
      const price = data.data.value
      historicalSolPriceCache.set(startOfHour, price)
      return price
    }

    return 200 // Fallback
  } catch (error: any) {
    return 200 // Fallback
  }
}

// Get historical token price in USD from Birdeye API
async function getHistoricalTokenPrice(tokenMint: string, timestamp: number): Promise<number> {
  try {
    const cacheKey = `${tokenMint}_${timestamp}`
    const cached = historicalPriceCache.get(cacheKey)
    if (cached !== undefined) {
      return cached
    }

    const apiKey = process.env.BIRDEYE_API_KEY
    if (!apiKey) {
      console.warn('No Birdeye API key found')
      return 0
    }

    const timestampSeconds = Math.floor(timestamp / 1000)

    const response = await fetch(
      `https://public-api.birdeye.so/defi/historical_price_unix?address=${tokenMint}&unixtime=${timestampSeconds}`,
      {
        headers: {
          'X-API-KEY': apiKey,
          'x-chain': 'solana'
        },
        signal: AbortSignal.timeout(10000)
      }
    )

    if (!response.ok) {
      return 0
    }

    const data = await response.json()

    if (data.success && data.data?.value) {
      const priceUSD = data.data.value
      historicalPriceCache.set(cacheKey, priceUSD)
      return priceUSD
    }

    return 0
  } catch (error: any) {
    console.error(`Error fetching historical price for ${tokenMint}:`, error.message)
    return 0
  }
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

// Calculate win rate for a wallet using swap data (with SOL price normalization for stablecoins)
async function calculateWinRate(swaps: any[]): Promise<WinRateStats> {
  // Get SOL price once at the start
  const solPrice = await getSolPrice()

  const tokenTrades: {
    [mint: string]: {
      symbol: string
      buys: { solAmount: number, tokenAmount: number, timestamp: number, isStablecoin: boolean }[]
      sells: { solAmount: number, tokenAmount: number, timestamp: number, isStablecoin: boolean }[]
    }
  } = {}

  // Step 1: Organize swaps by token and calculate from swap data
  swaps.forEach(swap => {
    // Track BUYs (output token) - only track tokens bought from SOL/stablecoins
    if (swap.output_token_mint && swap.output_token_amount) {
      const mint = swap.output_token_mint
      const inputIsSol = swap.input_token_mint === solMint
      const inputIsStable = stablecoins.includes(swap.input_token_mint)

      // Only track if buying with SOL or stablecoin
      if ((inputIsSol || inputIsStable) && mint !== solMint && !stablecoins.includes(mint)) {
        if (!tokenTrades[mint]) {
          tokenTrades[mint] = { symbol: getTokenSymbol(mint, swap.output_token_symbol || 'Unknown'), buys: [], sells: [] }
        }

        // Keep amounts as-is (we'll normalize later during validation)
        // For SOL: solAmount is in SOL, will be converted to USD using historical price during validation
        // For stablecoins: solAmount is actually USD amount (1 USDC = 1 USD)
        const solAmount = Number(swap.input_token_amount)
        tokenTrades[mint].buys.push({
          solAmount,
          tokenAmount: Number(swap.output_token_amount),
          timestamp: swap.timestamp,
          isStablecoin: inputIsStable
        })
      }
    }

    // Track SELLs (input token) - only track tokens sold for SOL/stablecoins
    if (swap.input_token_mint && swap.input_token_amount) {
      const mint = swap.input_token_mint
      const outputIsSol = swap.output_token_mint === solMint
      const outputIsStable = stablecoins.includes(swap.output_token_mint)

      // Only track if selling for SOL or stablecoin
      if ((outputIsSol || outputIsStable) && mint !== solMint && !stablecoins.includes(mint)) {
        if (!tokenTrades[mint]) {
          tokenTrades[mint] = { symbol: getTokenSymbol(mint, swap.input_token_symbol || 'Unknown'), buys: [], sells: [] }
        }

        // Keep amounts as-is (we'll normalize later during validation)
        // For SOL: solAmount is in SOL, will be converted to USD using historical price during validation
        // For stablecoins: solAmount is actually USD amount (1 USDC = 1 USD)
        const solAmount = Number(swap.output_token_amount)
        tokenTrades[mint].sells.push({
          solAmount,
          tokenAmount: Number(swap.input_token_amount),
          timestamp: swap.timestamp,
          isStablecoin: outputIsStable
        })
      }
    }
  })

  // Step 2: Calculate trades with smart validation
  const trades: TokenTrade[] = []

  for (const [mint, data] of Object.entries(tokenTrades)) {
    // Only count tokens that have both buys and sells
    if (data.buys.length === 0 || data.sells.length === 0) continue

    // Convert all swaps to USD first to handle mixed SOL/stablecoin pairs
    // Collect unique timestamps to batch-fetch historical SOL prices
    const uniqueTimestamps = new Set<number>()
    data.buys.forEach(b => !b.isStablecoin && uniqueTimestamps.add(b.timestamp))
    data.sells.forEach(s => !s.isStablecoin && uniqueTimestamps.add(s.timestamp))

    // Batch fetch historical SOL prices for all unique timestamps
    const historicalSolPrices = new Map<number, number>()
    for (const timestamp of uniqueTimestamps) {
      const price = await getHistoricalSolPrice(timestamp)
      historicalSolPrices.set(timestamp, price)
    }

    // Calculate total buy value in USD
    let totalBuyUSD = 0
    let totalBuyTokens = 0
    for (const buy of data.buys) {
      const usdValue = buy.isStablecoin
        ? buy.solAmount  // Stablecoin is already in USD
        : buy.solAmount * (historicalSolPrices.get(buy.timestamp) || solPrice)  // Convert SOL to USD
      totalBuyUSD += usdValue
      totalBuyTokens += buy.tokenAmount
    }
    const avgBuyPriceSwap = totalBuyUSD / totalBuyTokens // USD per token

    // Calculate total sell value in USD
    let totalSellUSD = 0
    let totalSellTokens = 0
    for (const sell of data.sells) {
      const usdValue = sell.isStablecoin
        ? sell.solAmount  // Stablecoin is already in USD
        : sell.solAmount * (historicalSolPrices.get(sell.timestamp) || solPrice)  // Convert SOL to USD
      totalSellUSD += usdValue
      totalSellTokens += sell.tokenAmount
    }
    const avgSellPriceSwap = totalSellUSD / totalSellTokens // USD per token

    // Calculate profit % from swap data (now correctly handles stablecoins)
    let profitPercent = ((avgSellPriceSwap - avgBuyPriceSwap) / avgBuyPriceSwap) * 100
    let finalAvgBuyPrice = avgBuyPriceSwap
    let finalAvgSellPrice = avgSellPriceSwap

    // Step 3: Birdeye validation for suspicious profits (>20%)
    if (Math.abs(profitPercent) > 20) {
      const totalSwaps = data.buys.length + data.sells.length

      // Case 1: Single buy + single sell (or 2 total swaps) - always validate
      if (totalSwaps <= 2) {
        console.log(`⚠️  ${data.symbol}: ${profitPercent.toFixed(1)}% profit, validating single/double swap`)

        const buySwap = data.buys[0]
        const sellSwap = data.sells[0]

        // Get Birdeye historical prices in USD
        const birdeyeBuyPriceUSD = await getHistoricalTokenPrice(mint, buySwap.timestamp)
        const birdeyeSellPriceUSD = await getHistoricalTokenPrice(mint, sellSwap.timestamp)

        if (birdeyeBuyPriceUSD > 0 && birdeyeSellPriceUSD > 0) {
          // Validate individual swap prices against Birdeye (>10% threshold)
          const buyPriceDiff = Math.abs((avgBuyPriceSwap - birdeyeBuyPriceUSD) / birdeyeBuyPriceUSD) * 100
          const sellPriceDiff = Math.abs((avgSellPriceSwap - birdeyeSellPriceUSD) / birdeyeSellPriceUSD) * 100

          // If either price differs >10%, replace with Birdeye prices
          if (buyPriceDiff > 10 || sellPriceDiff > 10) {
            console.log(`🔧 ${data.symbol}: Replacing prices (buy diff: ${buyPriceDiff.toFixed(1)}%, sell diff: ${sellPriceDiff.toFixed(1)}%)`)
            finalAvgBuyPrice = birdeyeBuyPriceUSD
            finalAvgSellPrice = birdeyeSellPriceUSD
            profitPercent = ((birdeyeSellPriceUSD - birdeyeBuyPriceUSD) / birdeyeBuyPriceUSD) * 100
          } else {
            console.log(`✅ ${data.symbol}: Prices verified (buy diff: ${buyPriceDiff.toFixed(1)}%, sell diff: ${sellPriceDiff.toFixed(1)}%)`)
          }
        }
      }
      // Case 2: Multiple swaps (3+) - check for single vs multiple on each side
      else {
        console.log(`⚠️  ${data.symbol}: ${profitPercent.toFixed(1)}% profit, checking for anomalies`)

        // If one side has single swap, validate it immediately
        let birdeyeBuyPriceUSD = 0
        let birdeyeSellPriceUSD = 0

        if (data.buys.length === 1) {
          // Single buy - validate immediately
          birdeyeBuyPriceUSD = await getHistoricalTokenPrice(mint, data.buys[0].timestamp)
          if (birdeyeBuyPriceUSD > 0) {
            const buyPriceDiff = Math.abs((avgBuyPriceSwap - birdeyeBuyPriceUSD) / birdeyeBuyPriceUSD) * 100
            if (buyPriceDiff > 10) {
              console.log(`   🔧 Single buy replaced (diff: ${buyPriceDiff.toFixed(1)}%)`)
              finalAvgBuyPrice = birdeyeBuyPriceUSD
            } else {
              console.log(`   ✅ Single buy verified (diff: ${buyPriceDiff.toFixed(1)}%)`)
            }
          }
        }

        if (data.sells.length === 1) {
          // Single sell - validate immediately
          birdeyeSellPriceUSD = await getHistoricalTokenPrice(mint, data.sells[0].timestamp)
          if (birdeyeSellPriceUSD > 0) {
            const sellPriceDiff = Math.abs((avgSellPriceSwap - birdeyeSellPriceUSD) / birdeyeSellPriceUSD) * 100
            if (sellPriceDiff > 10) {
              console.log(`   🔧 Single sell replaced (diff: ${sellPriceDiff.toFixed(1)}%)`)
              finalAvgSellPrice = birdeyeSellPriceUSD
            } else {
              console.log(`   ✅ Single sell verified (diff: ${sellPriceDiff.toFixed(1)}%)`)
            }
          }
        }

        // Recalculate profit if we replaced single swap prices
        if (finalAvgBuyPrice !== avgBuyPriceSwap || finalAvgSellPrice !== avgSellPriceSwap) {
          profitPercent = ((finalAvgSellPrice - finalAvgBuyPrice) / finalAvgBuyPrice) * 100
        }

        // Special case: if single buy was validated and we have multiple sells (or vice versa),
        // validate ALL swaps on the multiple side against Birdeye (not just anomalies)
        // This is because the average might be corrupted even if individual swaps aren't >20% from it
        if (data.buys.length === 1 && data.sells.length > 1) {
          console.log(`   Validating ${data.sells.length} sells against Birdeye (single buy scenario)`)
          let validatedSellPrices: number[] = []
          for (const sell of data.sells) {
            const birdeyeSellPriceUSD = await getHistoricalTokenPrice(mint, sell.timestamp)
            if (birdeyeSellPriceUSD > 0) {
              validatedSellPrices.push(birdeyeSellPriceUSD)
            }
          }
          if (validatedSellPrices.length === data.sells.length) {
            // All sells validated successfully
            const newAvgSellPrice = validatedSellPrices.reduce((a, b) => a + b, 0) / validatedSellPrices.length
            const sellDiff = Math.abs((avgSellPriceSwap - newAvgSellPrice) / newAvgSellPrice) * 100
            if (sellDiff > 10) {
              console.log(`   🔧 Multiple sells replaced (diff: ${sellDiff.toFixed(1)}%)`)
              finalAvgSellPrice = newAvgSellPrice
              profitPercent = ((finalAvgSellPrice - finalAvgBuyPrice) / finalAvgBuyPrice) * 100
            } else {
              console.log(`   ✅ Multiple sells verified (diff: ${sellDiff.toFixed(1)}%)`)
            }
          }
        } else if (data.sells.length === 1 && data.buys.length > 1) {
          console.log(`   Validating ${data.buys.length} buys against Birdeye (single sell scenario)`)
          let validatedBuyPrices: number[] = []
          for (const buy of data.buys) {
            const birdeyeBuyPriceUSD = await getHistoricalTokenPrice(mint, buy.timestamp)
            if (birdeyeBuyPriceUSD > 0) {
              validatedBuyPrices.push(birdeyeBuyPriceUSD)
            }
          }
          if (validatedBuyPrices.length === data.buys.length) {
            // All buys validated successfully
            const newAvgBuyPrice = validatedBuyPrices.reduce((a, b) => a + b, 0) / validatedBuyPrices.length
            const buyDiff = Math.abs((avgBuyPriceSwap - newAvgBuyPrice) / newAvgBuyPrice) * 100
            if (buyDiff > 10) {
              console.log(`   🔧 Multiple buys replaced (diff: ${buyDiff.toFixed(1)}%)`)
              finalAvgBuyPrice = newAvgBuyPrice
              profitPercent = ((finalAvgSellPrice - finalAvgBuyPrice) / finalAvgBuyPrice) * 100
            } else {
              console.log(`   ✅ Multiple buys verified (diff: ${buyDiff.toFixed(1)}%)`)
            }
          }
        }

        // For multiple swaps on a side, find anomalies (>20% from average)
        const anomalyBuys = data.buys.length > 1 ? data.buys
          .map(buy => {
            // Convert to USD using historical price
            const historicalPrice = historicalSolPrices.get(buy.timestamp) || solPrice
            const usdValue = buy.isStablecoin ? buy.solAmount : buy.solAmount * historicalPrice
            const buyPriceUSD = usdValue / buy.tokenAmount
            const diff = Math.abs((buyPriceUSD - avgBuyPriceSwap) / avgBuyPriceSwap) * 100
            return { swap: buy, priceUSD: buyPriceUSD, diff }
          })
          .filter(b => b.diff > 20)
          .sort((a, b) => b.diff - a.diff) // Sort by diff (furthest first)
        : []

        const anomalySells = data.sells.length > 1 ? data.sells
          .map(sell => {
            // Convert to USD using historical price
            const historicalPrice = historicalSolPrices.get(sell.timestamp) || solPrice
            const usdValue = sell.isStablecoin ? sell.solAmount : sell.solAmount * historicalPrice
            const sellPriceUSD = usdValue / sell.tokenAmount
            const diff = Math.abs((sellPriceUSD - avgSellPriceSwap) / avgSellPriceSwap) * 100
            return { swap: sell, priceUSD: sellPriceUSD, diff }
          })
          .filter(s => s.diff > 20)
          .sort((a, b) => b.diff - a.diff) // Sort by diff (furthest first)
        : []

        if (anomalyBuys.length > 0 || anomalySells.length > 0) {
          console.log(`   Found ${anomalyBuys.length} anomaly buys, ${anomalySells.length} anomaly sells`)

          let dataIsGood = false
          const swapsToCorrect: { swap: any, birdeyePriceUSD: number, historicalSolPrice: number, type: 'buy' | 'sell' }[] = []

          // Validate anomaly buys
          for (const anomaly of anomalyBuys) {
            const birdeyePriceUSD = await getHistoricalTokenPrice(mint, anomaly.swap.timestamp)
            if (birdeyePriceUSD > 0) {
              // anomaly.priceUSD is already in USD per token
              const diff = Math.abs((anomaly.priceUSD - birdeyePriceUSD) / birdeyePriceUSD) * 100

              if (diff < 10) {
                // Found a good swap, data is trustworthy
                console.log(`   ✅ Buy anomaly verified (swap=$${anomaly.priceUSD.toFixed(6)} vs birdeye=$${birdeyePriceUSD.toFixed(6)}, ${diff.toFixed(1)}% diff)`)
                dataIsGood = true
                break
              } else {
                // Bad swap, mark for correction
                console.log(`   ❌ Buy anomaly corrupted (swap=$${anomaly.priceUSD.toFixed(6)} vs birdeye=$${birdeyePriceUSD.toFixed(6)}, ${diff.toFixed(1)}% diff)`)
                swapsToCorrect.push({ swap: anomaly.swap, birdeyePriceUSD, historicalSolPrice: 0, type: 'buy' })
              }
            }
          }

          // If data not confirmed good, validate anomaly sells
          if (!dataIsGood) {
            for (const anomaly of anomalySells) {
              const birdeyePriceUSD = await getHistoricalTokenPrice(mint, anomaly.swap.timestamp)
              if (birdeyePriceUSD > 0) {
                // anomaly.priceUSD is already in USD per token
                const diff = Math.abs((anomaly.priceUSD - birdeyePriceUSD) / birdeyePriceUSD) * 100

                if (diff < 10) {
                  // Found a good swap, data is trustworthy
                  console.log(`   ✅ Sell anomaly verified (swap=$${anomaly.priceUSD.toFixed(6)} vs birdeye=$${birdeyePriceUSD.toFixed(6)}, ${diff.toFixed(1)}% diff)`)
                  dataIsGood = true
                  break
                } else {
                  // Bad swap, mark for correction
                  console.log(`   ❌ Sell anomaly corrupted (swap=$${anomaly.priceUSD.toFixed(6)} vs birdeye=$${birdeyePriceUSD.toFixed(6)}, ${diff.toFixed(1)}% diff)`)
                  swapsToCorrect.push({ swap: anomaly.swap, birdeyePriceUSD, historicalSolPrice: 0, type: 'sell' })
                }
              }
            }
          }

          // If no good swaps found, correct the anomalies and recalculate
          if (!dataIsGood && swapsToCorrect.length > 0) {
            console.log(`   🔧 Correcting ${swapsToCorrect.length} anomaly swaps`)

            // Recalculate weighted averages with corrected prices (in USD)
            let correctedTotalBuyUSD = totalBuyUSD
            let correctedTotalSellUSD = totalSellUSD

            for (const correction of swapsToCorrect) {
              // Get swap's USD value
              const historicalPrice = historicalSolPrices.get(correction.swap.timestamp) || solPrice
              const oldUsdValue = correction.swap.isStablecoin
                ? correction.swap.solAmount
                : correction.swap.solAmount * historicalPrice

              // Calculate corrected USD value
              const newUsdValue = correction.birdeyePriceUSD * correction.swap.tokenAmount

              if (correction.type === 'buy') {
                correctedTotalBuyUSD = correctedTotalBuyUSD - oldUsdValue + newUsdValue
              } else {
                correctedTotalSellUSD = correctedTotalSellUSD - oldUsdValue + newUsdValue
              }
            }

            // Recalculate averages in USD
            finalAvgBuyPrice = correctedTotalBuyUSD / totalBuyTokens
            finalAvgSellPrice = correctedTotalSellUSD / totalSellTokens
            profitPercent = ((finalAvgSellPrice - finalAvgBuyPrice) / finalAvgBuyPrice) * 100

            const originalProfit = ((avgSellPriceSwap - avgBuyPriceSwap) / avgBuyPriceSwap) * 100
            console.log(`   📊 Corrected: $${avgBuyPriceSwap.toFixed(6)} → $${finalAvgBuyPrice.toFixed(6)} buy, $${avgSellPriceSwap.toFixed(6)} → $${finalAvgSellPrice.toFixed(6)} sell, ${originalProfit.toFixed(1)}% → ${profitPercent.toFixed(1)}% profit`)
          }
        }
      }
    }

    trades.push({
      token: data.symbol,
      mint,
      avgBuyPrice: finalAvgBuyPrice,
      avgSellPrice: finalAvgSellPrice,
      totalBought: totalBuyTokens,
      totalSold: totalSellTokens,
      profitPercent,
      isWin: profitPercent > 0
    })
  }

  const wins = trades.filter(t => t.isWin)
  const losses = trades.filter(t => !t.isWin)

  // Calculate average win percent (sum of only WINNING trades / number of wins)
  // Calculate average loss percent (sum of only LOSING trades / number of losses)
  // Uses final validated prices after Birdeye corrections
  const avgWinPercent = wins.length > 0 ? wins.reduce((sum, t) => sum + t.profitPercent, 0) / wins.length : 0
  const avgLossPercent = losses.length > 0 ? losses.reduce((sum, t) => sum + t.profitPercent, 0) / losses.length : 0

  const bestTrade = trades.length > 0
    ? trades.reduce((best, t) => (t.profitPercent > best.profitPercent ? t : best))
    : null

  const worstTrade = trades.length > 0
    ? trades.reduce((worst, t) => (t.profitPercent < worst.profitPercent ? t : worst))
    : null

  return {
    totalTrades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    avgWinPercent,
    avgLossPercent,
    bestTrade: bestTrade ? { token: bestTrade.token, profitPercent: bestTrade.profitPercent } : null,
    worstTrade: worstTrade ? { token: worstTrade.token, profitPercent: worstTrade.profitPercent } : null,
    trades: trades.sort((a, b) => b.profitPercent - a.profitPercent)
  }
}

// Save whale stats to DB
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
  } catch (error) {
    console.error(`Error saving whale stats for ${wallet}:`, error)
  }
}

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const batchSizeParam = parseInt(searchParams.get('batchSize') || '10')
    const delayMs = parseInt(searchParams.get('delay') || '2000')
    const incrementalUpdate = searchParams.get('incremental') === 'true' // Only update wallets with new swaps

    // Get all unique wallets from swaps table with their latest swap timestamp
    const walletsQuery = `
      SELECT DISTINCT fee_payer as wallet, MAX(timestamp) as last_swap_timestamp
      FROM swaps
      GROUP BY fee_payer
      ORDER BY MAX(timestamp) DESC
    `

    const walletsResult = await railwayClient.query(walletsQuery)
    let wallets = walletsResult.rows

    // If incremental update, filter to only wallets with new swaps since last calculation
    if (incrementalUpdate) {
      console.log(`🔄 Running incremental update (only wallets with new swaps)`)

      // Get existing whale_stats to compare timestamps
      const existingStatsQuery = `
        SELECT wallet_address, last_swap_timestamp
        FROM whale_stats
      `
      const existingStatsResult = await railwayClient.query(existingStatsQuery)
      const existingStats = new Map(
        existingStatsResult.rows.map(row => [row.wallet_address, row.last_swap_timestamp])
      )

      // Filter to only wallets with new swaps OR new wallets not in whale_stats
      const walletsBeforeFilter = wallets.length
      wallets = wallets.filter(w => {
        const lastCalculated = existingStats.get(w.wallet)
        // Include if: new wallet OR has swaps after last calculation
        return !lastCalculated || new Date(w.last_swap_timestamp) > new Date(lastCalculated)
      })

      console.log(`📊 Found ${walletsBeforeFilter} total wallets, ${wallets.length} need updates`)
    } else {
      console.log(`📊 Found ${wallets.length} unique wallets to process (full repopulation)`)
    }

    // 0 means process all wallets at once
    const batchSize = batchSizeParam === 0 ? wallets.length : batchSizeParam

    console.log(`🐋 Starting whale stats population with batch size ${batchSize} (${batchSizeParam === 0 ? 'all wallets' : batchSize + ' per batch'}) and ${delayMs}ms delay...`)

    let processed = 0
    let errors = 0
    const startTime = Date.now()

    // Process wallets in batches
    for (let i = 0; i < wallets.length; i += batchSize) {
      const batch = wallets.slice(i, i + batchSize)
      console.log(`\n📦 Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(wallets.length / batchSize)} (wallets ${i + 1}-${Math.min(i + batchSize, wallets.length)})`)

      // Process batch in parallel
      await Promise.all(
        batch.map(async (walletRow: any) => {
          const wallet = walletRow.wallet
          const lastSwapTimestamp = walletRow.last_swap_timestamp

          try {
            // Fetch all swaps for this wallet
            const swapsQuery = `
              SELECT timestamp, signature, input_token_mint, input_token_amount, input_token_symbol,
                     output_token_mint, output_token_amount, output_token_symbol
              FROM swaps
              WHERE fee_payer = $1
              ORDER BY timestamp ASC
            `
            const swapsResult = await railwayClient.query(swapsQuery, [wallet])
            const swaps = swapsResult.rows

            if (swaps.length === 0) {
              console.log(`⏭️  Skipping ${wallet.slice(0, 8)}... (no swaps)`)
              return
            }

            // Calculate win rate using historical prices
            const winRate = await calculateWinRate(swaps)

            // Only save if there are actual trades (not just open positions)
            if (winRate.totalTrades > 0) {
              await saveWhaleStats(wallet, winRate, lastSwapTimestamp)
              processed++
              console.log(`✅ ${wallet.slice(0, 8)}... - ${winRate.totalTrades} trades, ${winRate.winRate.toFixed(1)}% win rate`)
            } else {
              console.log(`⏭️  Skipping ${wallet.slice(0, 8)}... (no completed trades)`)
            }
          } catch (error) {
            errors++
            console.error(`❌ Error processing ${wallet.slice(0, 8)}...:`, error)
          }
        })
      )

      // Add delay between batches to avoid overwhelming the DB/APIs
      if (i + batchSize < wallets.length) {
        console.log(`⏳ Waiting ${delayMs}ms before next batch...`)
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }

    const totalTime = ((Date.now() - startTime) / 1000).toFixed(2)
    const avgTimePerWallet = (parseFloat(totalTime) / processed).toFixed(2)

    console.log(`\n🎉 Population complete!`)
    console.log(`   Total wallets: ${wallets.length}`)
    console.log(`   Processed: ${processed}`)
    console.log(`   Errors: ${errors}`)
    console.log(`   Time: ${totalTime}s`)
    console.log(`   Avg time per wallet: ${avgTimePerWallet}s`)

    return NextResponse.json({
      success: true,
      totalWallets: wallets.length,
      processed,
      errors,
      totalTimeSeconds: parseFloat(totalTime),
      avgTimePerWallet: parseFloat(avgTimePerWallet)
    })

  } catch (error: any) {
    console.error('Population error:', error)
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    )
  }
}
