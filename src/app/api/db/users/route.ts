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
    const includeFilters = searchParams.get('includeFilters') === 'true'

    const users = await prisma.user.findMany({
      include: {
        userFilters: includeFilters
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 1000),
      skip: offset
    })

    const totalCount = await prisma.user.count()

    return Response.json({
      data: users,
      pagination: {
        total: totalCount,
        limit,
        offset,
        hasMore: offset + limit < totalCount
      }
    }, { headers: getCorsHeaders() })

  } catch (error) {
    console.error('Users API error:', error)
    return Response.json(
      { error: 'Internal server error' },
      { status: 500, headers: getCorsHeaders() }
    )
  }
}