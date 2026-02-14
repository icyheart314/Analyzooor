import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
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

    const limit = parseInt(searchParams.get('limit') || '100')
    const offset = parseInt(searchParams.get('offset') || '0')
    const search = searchParams.get('search')
    const period = searchParams.get('period') // e.g., '1H', '1D', '1W'

    const where: any = {}

    if (search) {
      where.OR = [
        { tokenMint: { contains: search, mode: 'insensitive' } },
        { tokenSymbol: { contains: search, mode: 'insensitive' } }
      ]
    }

    // Add period filter
    if (period) {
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

      const timeFilter = periodMap[period]
      if (timeFilter) {
        const since = new Date(Date.now() - timeFilter)
        where.firstSeenAt = { gte: since }
      }
    }

    const tokens = await prisma.uniqueToken.findMany({
      where,
      orderBy: { firstSeenAt: 'desc' },
      take: Math.min(limit, 1000),
      skip: offset
    })

    const totalCount = await prisma.uniqueToken.count({ where })

    return Response.json({
      data: tokens,
      pagination: {
        total: totalCount,
        limit,
        offset,
        hasMore: offset + limit < totalCount
      }
    }, { headers: getCorsHeaders() })

  } catch (error) {
    console.error('Tokens API error:', error)
    return Response.json(
      { error: 'Internal server error' },
      { status: 500, headers: getCorsHeaders() }
    )
  }
}