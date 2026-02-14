import { railwayClient } from '@/lib/database-clients'

const SOL_MINT = 'So11111111111111111111111111111111111111112'

// Jupiter Price API for SOL price (primary source)
const getJupiterSolPrice = async (): Promise<number> => {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3000)

    const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT}`, {
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (!response.ok) return 0

    const data = await response.json()

    if (data[SOL_MINT]) {
      return parseFloat(data[SOL_MINT].usdPrice) || 0
    }

    return 0
  } catch (error) {
    console.error('[Jupiter] Error:', error)
    return 0
  }
}

// DexScreener API for SOL price (fallback)
const getDexScreenerSolPrice = async (): Promise<number> => {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${SOL_MINT}`, {
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (!response.ok) return 0

    const data = await response.json()

    if (data.pairs && data.pairs.length > 0) {
      return parseFloat(data.pairs[0].priceUsd) || 0
    }

    return 0
  } catch (error) {
    console.error('[DexScreener] Error:', error)
    return 0
  }
}

// Main function to collect and store SOL price
async function collectSolPrice() {
  try {
    console.log('[SOL Collector] Starting...')

    // Try Jupiter first (more accurate), fallback to DexScreener
    let price = await getJupiterSolPrice()

    if (price <= 0) {
      console.log('[SOL Collector] Jupiter failed, trying DexScreener...')
      price = await getDexScreenerSolPrice()
    }

    if (price <= 0) {
      console.error('[SOL Collector] ❌ Both APIs failed')
      return
    }

    const timestamp = Date.now()

    // Insert into database (ON CONFLICT to prevent duplicates)
    const query = `
      INSERT INTO sol_historical_prices (timestamp, price)
      VALUES ($1, $2)
      ON CONFLICT (timestamp) DO UPDATE SET price = $2
    `

    await railwayClient.query(query, [timestamp, price])

    console.log(`[SOL Collector] ✅ $${price} stored at ${new Date(timestamp).toISOString()}`)

  } catch (error) {
    console.error('[SOL Collector] ❌ Error:', error)
  }
}

// Run if executed directly
if (require.main === module) {
  collectSolPrice()
    .then(() => {
      console.log('[SOL Collector] Done')
      process.exit(0)
    })
    .catch((error) => {
      console.error('[SOL Collector] Fatal:', error)
      process.exit(1)
    })
}

export { collectSolPrice }
