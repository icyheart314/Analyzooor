import { NextRequest } from 'next/server'
import { validateApiToken, createAuthResponse, getCorsHeaders } from '@/lib/auth'

// Handle CORS preflight
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders()
  })
}

// Main API documentation endpoint
export async function GET(request: NextRequest) {
  // Validate API token
  if (!validateApiToken(request)) {
    return createAuthResponse()
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'

  const documentation = {
    title: "Whale Tracker Database API",
    version: "1.0.0",
    description: "API for accessing whale tracker database",
    authentication: "Include API token in 'Authorization: Bearer TOKEN' or 'x-api-key: TOKEN' header",
    endpoints: {
      swaps: {
        url: `${baseUrl}/api/db/swaps`,
        method: "GET",
        description: "Get swap transactions",
        parameters: {
          limit: "Number of records (max 1000, default 100)",
          offset: "Offset for pagination (default 0)",
          feePayer: "Filter by fee payer address",
          inputToken: "Filter by input token mint",
          outputToken: "Filter by output token mint",
          minAmount: "Minimum token amount",
          period: "Time period (10M, 30M, 1H, 2H, 4H, 12H, 1D, 3D, 1W, 2W, 1MO)"
        }
      },
      tokens: {
        url: `${baseUrl}/api/db/tokens`,
        method: "GET",
        description: "Get unique tokens",
        parameters: {
          limit: "Number of records (max 1000, default 100)",
          offset: "Offset for pagination (default 0)",
          search: "Search by token mint or symbol"
        }
      },
      users: {
        url: `${baseUrl}/api/db/users`,
        method: "GET",
        description: "Get telegram users",
        parameters: {
          limit: "Number of records (max 1000, default 100)",
          offset: "Offset for pagination (default 0)",
          includeFilters: "Include user filters (true/false)"
        }
      }
    },
    examples: {
      "Get recent swaps": `curl -H "x-api-key: YOUR_TOKEN" "${baseUrl}/api/db/swaps?limit=10"`,
      "Get swaps for specific token": `curl -H "x-api-key: YOUR_TOKEN" "${baseUrl}/api/db/swaps?inputToken=TOKEN_MINT"`,
      "Search tokens": `curl -H "x-api-key: YOUR_TOKEN" "${baseUrl}/api/db/tokens?search=SOL"`
    }
  }

  return Response.json(documentation, { headers: getCorsHeaders() })
}