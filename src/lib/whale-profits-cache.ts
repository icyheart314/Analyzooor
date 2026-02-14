// In-memory cache for pre-calculated whale profits (persists across hot-reloads)
interface CachedWhaleProfits {
  data: any[]
  calculatedAt: number
}

const cache: { profits: CachedWhaleProfits | null, isCalculating: boolean } = {
  profits: null,
  isCalculating: false
}

// Returns cached data - cache persists until replaced by new calculation
export function getCachedWhaleProfits(): any[] | null {
  if (!cache.profits) return null
  return cache.profits.data
}

// Check if currently calculating (prevents duplicate calculations)
export function isCalculating(): boolean {
  return cache.isCalculating
}

// Mark as calculating
export function setCalculating(value: boolean) {
  cache.isCalculating = value
}

export function setCachedWhaleProfits(data: any[]) {
  cache.profits = {
    data,
    calculatedAt: Date.now()
  }
  cache.isCalculating = false
}

export function clearCache() {
  cache.profits = null
  cache.isCalculating = false
}
