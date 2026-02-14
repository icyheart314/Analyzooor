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

    // Query parameters
    const limit = parseInt(searchParams.get('limit') || '100')
    const offset = parseInt(searchParams.get('offset') || '0')
    const feePayer = searchParams.get('feePayer')
    const inputToken = searchParams.get('inputToken')
    const outputToken = searchParams.get('outputToken')
    const minAmount = searchParams.get('minAmount')
    const period = searchParams.get('period') || '1W'

    // Build where clause
    const where: any = {}

    if (feePayer) {
      where.feePayer = feePayer
    }

    if (inputToken) {
      where.inputTokenMint = inputToken
    }

    if (outputToken) {
      where.outputTokenMint = outputToken
    }

    if (minAmount) {
      where.OR = [
        { inputTokenAmount: { gte: parseFloat(minAmount) } },
        { outputTokenAmount: { gte: parseFloat(minAmount) } }
      ]
    }

    // Time filtering
    if (period) {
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
        case '2W': timeAgo = now - (14 * 24 * 60 * 60 * 1000); break
        case '1MO': timeAgo = now - (30 * 24 * 60 * 60 * 1000); break
        default: timeAgo = now - (7 * 24 * 60 * 60 * 1000); break
      }

      where.timestamp = { gte: BigInt(timeAgo) }
    }

    const swaps = await prisma.swap.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: Math.min(limit, 1000), // Max 1000 records
      skip: offset
    })

    // Get total count for pagination
    const totalCount = await prisma.swap.count({ where })

    // Convert BigInt values to strings for JSON serialization
    const serializedSwaps = swaps.map(swap => ({
      ...swap,
      id: swap.id.toString(),
      timestamp: swap.timestamp.toString(),
      inputTokenAmount: swap.inputTokenAmount?.toString(),
      outputTokenAmount: swap.outputTokenAmount?.toString()
    }))

    return Response.json({
      data: serializedSwaps,
      pagination: {
        total: totalCount,
        limit,
        offset,
        hasMore: offset + limit < totalCount
      }
    }, { headers: getCorsHeaders() })

  } catch (error) {
    console.error('Database API error:', error)
    return Response.json(
      { error: 'Internal server error' },
      { status: 500, headers: getCorsHeaders() }
    )
  }
}