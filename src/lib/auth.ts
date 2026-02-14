// Simple API token authentication
export function validateApiToken(request: Request): boolean {
  const authHeader = request.headers.get('authorization')
  const apiKey = request.headers.get('x-api-key')

  // Get token from either Authorization header or x-api-key header
  const token = authHeader?.replace('Bearer ', '') || apiKey

  if (!token) {
    return false
  }

  // Check against environment variables (supports multiple tokens)
  const validTokens = process.env.DATABASE_API_TOKENS

  if (!validTokens) {
    console.warn('DATABASE_API_TOKENS not set in environment variables')
    return false
  }

  // Split comma-separated tokens and check if provided token matches any
  const tokenList = validTokens.split(',').map(t => t.trim())
  return tokenList.includes(token)
}

// CORS headers for API responses
export function getCorsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*', // Allow all origins
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
    'Access-Control-Max-Age': '86400', // 24 hours
  }
}

export function createAuthResponse() {
  return Response.json(
    { error: 'Unauthorized. Include API token in Authorization header or x-api-key header.' },
    { status: 401, headers: getCorsHeaders() }
  )
}