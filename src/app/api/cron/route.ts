import { clearExpiredCache } from '@/lib/token-flows-cache'

// This endpoint will be called by Vercel Cron Jobs every 5 minutes
export async function GET() {
  try {
    // Clear expired cache entries before pre-calculation
    const clearedCount = clearExpiredCache()
    if (clearedCount > 0) {
      console.log(`🧹 Cleared ${clearedCount} expired cache entries`)
    }

    const baseUrl = process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : 'https://whaleooor-playground-prod.up.railway.app'

    // Call data collection endpoint
    const dataResponse = await fetch(`${baseUrl}/api/collect-data`)
    const dataResult = await dataResponse.json()

    if (!dataResponse.ok) {
      return Response.json({
        error: 'Data collection failed',
        details: dataResult
      }, { status: 500 })
    }

    // Call token flows pre-calculation endpoint (for 12H and 1D)
    const precalcResponse = await fetch(`${baseUrl}/api/precalculate-token-flows`)
    const precalcResult = await precalcResponse.json()

    // Refresh dashboard stats cache
    const dashboardStatsResponse = await fetch(`${baseUrl}/api/dashboard-stats`)
    const dashboardStatsResult = await dashboardStatsResponse.json()

    return Response.json({
      success: true,
      message: 'Data collection and pre-calculation completed',
      cacheCleanup: { clearedCount },
      dataCollection: dataResult,
      preCalculation: precalcResult,
      dashboardStats: dashboardStatsResult,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('Cron job error:', error)
    return Response.json({
      error: 'Cron job failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}