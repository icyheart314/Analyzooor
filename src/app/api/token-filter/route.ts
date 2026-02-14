import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
})

// Cache for token filter results (2 min TTL)
const tokenFilterCache = new Map<string, { data: any, timestamp: number }>()
const CACHE_TTL = 2 * 60 * 1000 // 2 minutes

// Period to seconds mapping
const PERIOD_SECONDS: { [key: string]: number } = {
  '15m': 15 * 60,
  '30m': 30 * 60,
  '1h': 60 * 60,
  '2h': 2 * 60 * 60,
  '4h': 4 * 60 * 60,
  '12h': 12 * 60 * 60,
  '1d': 24 * 60 * 60,
  '3d': 3 * 24 * 60 * 60,
  '1w': 7 * 24 * 60 * 60,
  '1mo': 30 * 24 * 60 * 60
}

// CVD candle intervals in seconds
const CVD_INTERVALS: { [key: string]: number } = {
  '15m': 15 * 60,
  '1h': 60 * 60,
  '4h': 4 * 60 * 60,
  '1d': 24 * 60 * 60
}

async function getDexScreenerData(mint: string) {
  try {
    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, {
      signal: AbortSignal.timeout(3000)
    })

    if (!response.ok) return null

    const data = await response.json()
    if (data.pairs && data.pairs.length > 0) {
      const pair = data.pairs[0]
      return {
        price: parseFloat(pair.priceUsd) || 0,
        marketCap: pair.fdv || pair.marketCap || 0,
        priceChange24h: parseFloat(pair.priceChange?.h24) || 0,
        symbol: pair.baseToken?.symbol || null
      }
    }
    return null
  } catch (error) {
    return null
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const token = searchParams.get('token')
    const cvsInterval = searchParams.get('cvsInterval') || '15m'

    if (!token) {
      return NextResponse.json({ error: 'Token mint address required' }, { status: 400 })
    }

    if (!CVD_INTERVALS[cvsInterval]) {
      return NextResponse.json({ error: 'Invalid CVD interval' }, { status: 400 })
    }

    // Check cache
    const cacheKey = `${token}_${cvsInterval}`
    const cached = tokenFilterCache.get(cacheKey)
    if (cached && (Date.now() - cached.timestamp) < CACHE_TTL) {
      return NextResponse.json({ ...cached.data, cached: true })
    }

    const intervalSeconds = CVD_INTERVALS[cvsInterval]

    // Limit to recent data (timestamps in DB are in milliseconds)
    const maxTimestamp = Date.now()
    const minTimestamp = maxTimestamp - (30 * 24 * 60 * 60 * 1000) // 30 days

    // Query 1: Get swap count, unique whales, and net flow (LAST YEAR)
    const statsQuery = `
      SELECT
        COUNT(*) as swap_count,
        COUNT(DISTINCT CASE WHEN ws.wallet_address IS NOT NULL THEN s.fee_payer END) as unique_whales,
        SUM(CASE
          WHEN s.output_token_mint = $1 THEN s.output_token_amount
          WHEN s.input_token_mint = $1 THEN -s.input_token_amount
          ELSE 0
        END) as net_flow
      FROM swaps s
      LEFT JOIN whale_stats ws ON s.fee_payer = ws.wallet_address AND ws.total_trades >= 10
      WHERE (s.input_token_mint = $1 OR s.output_token_mint = $1)
        AND s.timestamp >= $2
        AND s.timestamp <= $3
    `

    // Query 2: CVD time series data (LAST YEAR, bucketed) - only whales
    const cvdQuery = `
      WITH whale_swaps AS (
        SELECT
          s.timestamp,
          CASE
            WHEN s.output_token_mint = $1 THEN s.output_token_amount
            WHEN s.input_token_mint = $1 THEN -s.input_token_amount
            ELSE 0
          END as token_delta
        FROM swaps s
        INNER JOIN whale_stats ws ON s.fee_payer = ws.wallet_address AND ws.total_trades >= 10
        WHERE (s.input_token_mint = $1 OR s.output_token_mint = $1)
          AND s.timestamp >= $2
          AND s.timestamp <= $3
      ),
      bucketed AS (
        SELECT
          FLOOR(timestamp / ($4 * 1000)) * ($4 * 1000) as bucket_timestamp,
          SUM(token_delta) as bucket_delta
        FROM whale_swaps
        GROUP BY bucket_timestamp
        ORDER BY bucket_timestamp
      )
      SELECT
        bucket_timestamp,
        bucket_delta,
        SUM(bucket_delta) OVER (ORDER BY bucket_timestamp) as cumulative_cvd
      FROM bucketed
      ORDER BY bucket_timestamp
    `

    // Get DexScreener data for current price and market cap
    const dexData = await getDexScreenerData(token)

    // Execute queries in parallel
    const [statsResult, cvdResult] = await Promise.all([
      pool.query(statsQuery, [token, minTimestamp, maxTimestamp]),
      pool.query(cvdQuery, [token, minTimestamp, maxTimestamp, intervalSeconds])
    ])

    const stats = statsResult.rows[0]
    const cvdData = cvdResult.rows

    const result = {
      token,
      symbol: dexData?.symbol || 'UNKNOWN',
      cvsInterval,
      swapCount: parseInt(stats.swap_count) || 0,
      uniqueWhales: parseInt(stats.unique_whales) || 0,
      netFlow: parseFloat(stats.net_flow) || 0,
      marketCap: dexData?.marketCap || 0,
      price: dexData?.price || 0,
      priceChange24h: dexData?.priceChange24h || 0,
      cvdData: cvdData.map(row => ({
        timestamp: parseInt(row.bucket_timestamp),
        delta: parseFloat(row.bucket_delta),
        cvd: parseFloat(row.cumulative_cvd)
      })),
      cached: false
    }

    // Cache the result
    tokenFilterCache.set(cacheKey, { data: result, timestamp: Date.now() })

    return NextResponse.json(result)
  } catch (error) {
    console.error('Token filter error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch token data' },
      { status: 500 }
    )
  }
}
