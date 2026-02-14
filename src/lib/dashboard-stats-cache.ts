// In-memory cache for dashboard stats (persists across hot-reloads)
interface DashboardStats {
  activeWhales: number
  uniqueTokensCalled: number
  volume24h: number
  calculatedAt: number
}

const cache: { stats: DashboardStats | null } = {
  stats: null,
}

export function getCachedDashboardStats(): DashboardStats | null {
  return cache.stats
}

export function setCachedDashboardStats(
  activeWhales: number,
  uniqueTokensCalled: number,
  volume24h: number
) {
  cache.stats = {
    activeWhales,
    uniqueTokensCalled,
    volume24h,
    calculatedAt: Date.now(),
  }
}

export function clearDashboardStatsCache() {
  cache.stats = null
}
