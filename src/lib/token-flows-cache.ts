// In-memory cache for pre-calculated token flows
interface CachedTokenFlows {
  inflows: any[]
  outflows: any[]
  period: string
  timestamp: string
  calculatedAt: number
}

const cache = new Map<string, CachedTokenFlows>()

// Dynamic TTL based on period - shorter periods need fresher data
function getCacheTTL(period: string): number {
  switch (period) {
    case '10M': return 1 * 60 * 1000   // 1 minute - very fresh
    case '30M': return 2 * 60 * 1000   // 2 minutes
    case '1H':  return 5 * 60 * 1000   // 5 minutes
    case '2H':  return 8 * 60 * 1000   // 8 minutes
    case '4H':  return 10 * 60 * 1000  // 10 minutes
    case '12H': return 15 * 60 * 1000  // 15 minutes
    case '1D':  return 15 * 60 * 1000  // 15 minutes
    case '3D':  return 20 * 60 * 1000  // 20 minutes
    case '1W':  return 30 * 60 * 1000  // 30 minutes
    default:    return 15 * 60 * 1000  // 15 minutes default
  }
}

export function getCachedTokenFlows(period: string): CachedTokenFlows | null {
  const cached = cache.get(period)
  if (!cached) return null

  // Dynamic TTL based on period for data freshness
  const now = Date.now()
  const ttl = getCacheTTL(period)

  if (now - cached.calculatedAt > ttl) {
    cache.delete(period)
    return null
  }

  return cached
}

export function setCachedTokenFlows(period: string, data: Omit<CachedTokenFlows, 'calculatedAt'>) {
  cache.set(period, {
    ...data,
    calculatedAt: Date.now()
  })
}

export function getAllCachedPeriods(): string[] {
  return Array.from(cache.keys())
}

// Clear all expired cache entries
export function clearExpiredCache() {
  const now = Date.now()
  let clearedCount = 0

  for (const [period, data] of cache.entries()) {
    const ttl = getCacheTTL(period)
    if (now - data.calculatedAt > ttl) {
      cache.delete(period)
      clearedCount++
    }
  }

  return clearedCount
}

// Clear all cache
export function clearAllCache() {
  const size = cache.size
  cache.clear()
  return size
}
