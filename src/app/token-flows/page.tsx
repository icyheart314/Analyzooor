'use client'

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { getTokenSymbol } from '@/lib/token-symbols'
import { PageHeading, Loading } from '@pepo-fun/components'

interface TokenInflow {
  symbol: string
  mint: string
  netInflow: number
  netInflowUSD: number
  swapCount: number
  price: number
  uniqueWhales: number
  marketCap: number
  priceChange24h: number
}

interface SwapData {
  id: string
  timestamp: number
  feePayer: string
  source: string
  signature: string
  description: string
  whaleAsset: string
  whaleSymbol: string
  inputToken?: {
    mint: string
    amount: number
    metadata: {
      symbol: string
    }
  }
  outputToken?: {
    mint: string
    amount: number
    metadata: {
      symbol: string
    }
  }
}

// Token data cache with 5-minute expiry
const priceCache = new Map<string, { price: number, marketCap: number, priceChange24h: number, timestamp: number }>()
const CACHE_DURATION = 10 * 60 * 1000 // 10 minutes - longer cache to avoid rate limits

export default function TokenInflowsPage() {
  const [swaps, setSwaps] = useState<SwapData[]>([])
  const [topInflows, setTopInflows] = useState<TokenInflow[]>([])
  const [topOutflows, setTopOutflows] = useState<TokenInflow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedPeriod, setSelectedPeriod] = useState('1H')
  const [isClient, setIsClient] = useState(false)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [inflowSortBy, setInflowSortBy] = useState<'swaps' | 'uniqueWhales' | 'netInflow' | 'netInflowUSD' | 'price' | 'marketCap' | 'priceChange24h'>('netInflowUSD')
  const [inflowSortDesc, setInflowSortDesc] = useState(true)
  const [outflowSortBy, setOutflowSortBy] = useState<'swaps' | 'uniqueWhales' | 'netInflow' | 'netInflowUSD' | 'price' | 'marketCap' | 'priceChange24h'>('netInflowUSD')
  const [outflowSortDesc, setOutflowSortDesc] = useState(true)
  const [topCount, setTopCount] = useState(10)
  

  // Load saved period after client-side hydration
  useEffect(() => {
    setIsClient(true)
    const savedPeriod = localStorage.getItem('selectedPeriod')
    if (savedPeriod) {
      setSelectedPeriod(savedPeriod)
    }
  }, [])



  // Jupiter Price API for accurate pricing (same as telegram bot)
  const getJupiterPriceData = async (mint: string): Promise<{ price: number, priceChange24h: number }> => {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 3000)

      const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${mint}`, {
        signal: controller.signal
      })

      clearTimeout(timeoutId)

      if (!response.ok) return { price: 0, priceChange24h: 0 }

      const data = await response.json()

      if (data[mint]) {
        const tokenData = data[mint]
        return {
          price: parseFloat(tokenData.usdPrice) || 0,
          priceChange24h: parseFloat(tokenData.priceChange24h) || 0
        }
      }

      return { price: 0, priceChange24h: 0 }
    } catch (error) {
      return { price: 0, priceChange24h: 0 }
    }
  }

  // DexScreener API for market cap data and backup pricing (same as telegram bot)
  const getDexScreenerData = async (mint: string): Promise<{ price: number, marketCap: number, priceChange24h: number }> => {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)

      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, {
        signal: controller.signal
      })

      clearTimeout(timeoutId)

      if (!response.ok) return { price: 0, marketCap: 0, priceChange24h: 0 }

      const data = await response.json()

      if (data.pairs && data.pairs.length > 0) {
        const pair = data.pairs[0]
        return {
          price: parseFloat(pair.priceUsd) || 0,
          marketCap: pair.fdv || pair.marketCap || 0,
          priceChange24h: parseFloat(pair.priceChange?.h24) || 0
        }
      }

      return { price: 0, marketCap: 0, priceChange24h: 0 }
    } catch (error) {
      return { price: 0, marketCap: 0, priceChange24h: 0 }
    }
  }



  const getTokenSupply = async (mint: string, symbol: string): Promise<number | null> => {
    // Known token supplies for accurate market cap calculation (synced with telegram bot)
    const knownSupplies: { [key: string]: number } = {
      'SOL': 542_300_000, // 542.3M SOL circulating supply
      'USDC': 72_400_000_000, // 72.4B USDC circulating supply
      'USDT': 169_100_000_000, // 169.1B USDT circulating supply
      'GUN': 1_121_166_667,  // 1.121B circulating supply
      'CPOOL': 808_900_000,  // 808.9M circulating supply
      'PUMP': 1_000_000_000_000, // 1 quadrillion (1000 billion) circulating supply
      'BIO': 1_900_000_000, // 1.9B circulating supply
    }

    // Check by symbol first
    if (knownSupplies[symbol]) {
      return knownSupplies[symbol]
    }

    // Check by mint address patterns - ONLY pump.fun tokens that end with "pump"
    if (mint.endsWith('pump')) {
      return 1_000_000_000  // 1B supply for pump.fun tokens
    }

    // Check for bonk tokens
    if (mint.endsWith('bonk')) {
      return 1_000_000_000  // 1B supply for bonk tokens
    }

    return null // Unknown supply, use API
  }


  const getTokenData = async (mint: string, symbol: string): Promise<{ price: number, marketCap: number, priceChange24h: number }> => {
    // Check cache first
    const cached = priceCache.get(mint)
    if (cached && (Date.now() - cached.timestamp) < CACHE_DURATION) {
      return { price: cached.price, marketCap: cached.marketCap || 0, priceChange24h: cached.priceChange24h || 0 }
    }

    // 🚀 DUAL API STRATEGY: Jupiter first, DexScreener backup (same as telegram bot)
    const jupiterData = await getJupiterPriceData(mint)
    const dexData = await getDexScreenerData(mint)

    // Choose best price: Jupiter first (more accurate), then DexScreener
    const bestPrice = jupiterData.price || dexData.price || 0
    const bestPriceChange = jupiterData.priceChange24h || dexData.priceChange24h || 0

    // Priority 1: ALWAYS use hardcoded supply calculation if available
    const knownSupply = await getTokenSupply(mint, symbol)
    if (knownSupply) {
      const calculatedMarketCap = bestPrice > 0 ? bestPrice * knownSupply : 0

      const result = {
        price: bestPrice,
        marketCap: calculatedMarketCap, // Always use our hardcoded calculation
        priceChange24h: bestPriceChange
      }

      priceCache.set(mint, { ...result, timestamp: Date.now() })
      return result
    }

    // Priority 2: Use DexScreener market cap for unknown supply tokens
    const finalResult = {
      price: bestPrice,
      marketCap: dexData.marketCap || 0, // DexScreener provides market cap
      priceChange24h: bestPriceChange
    }

    // Cache the result
    priceCache.set(mint, { ...finalResult, timestamp: Date.now() })
    return finalResult
  }

  const getTimeAgo = (period: string) => {
    const now = Date.now()
    switch (period) {
      case '10M': return now - (10 * 60 * 1000)
      case '30M': return now - (30 * 60 * 1000)
      case '1H': return now - (1 * 60 * 60 * 1000)
      case '2H': return now - (2 * 60 * 60 * 1000)
      case '4H': return now - (4 * 60 * 60 * 1000)
      case '12H': return now - (12 * 60 * 60 * 1000)
      case '1D': return now - (24 * 60 * 60 * 1000)
      case '3D': return now - (3 * 24 * 60 * 60 * 1000)
      case '1W': return now - (7 * 24 * 60 * 60 * 1000)
      default: return now - (60 * 60 * 1000)
    }
  }

  const calculateNetInflows = async (swapData: SwapData[], period: string) => {
    // Data is already filtered by the API, no need to filter again
    const recentSwaps = swapData
    
    
    const tokenFlows: { [mint: string]: { symbol: string, netInflow: number, inflow: number, outflow: number, swapCount: number, uniqueWhales: Set<string> } } = {}
    
    // Process swaps to build token flows
    recentSwaps.forEach(swap => {
      const { inputToken, outputToken } = swap
      
      if (outputToken?.mint && outputToken?.amount) {
        const mint = outputToken.mint
        const symbol = getTokenSymbol(mint, outputToken.metadata?.symbol)
        
        // Convert SOL lamports to decimal if amount > 1M (likely lamports from PUMP_FUN)
        let amount = outputToken.amount
        if (symbol === 'SOL' && amount > 1000000) {
          amount = amount / 1e9  // Convert lamports to SOL
        }
        
        if (!tokenFlows[mint]) {
          tokenFlows[mint] = { symbol, netInflow: 0, inflow: 0, outflow: 0, swapCount: 0, uniqueWhales: new Set() }
        }
        tokenFlows[mint].inflow += amount
        tokenFlows[mint].netInflow += amount
        tokenFlows[mint].swapCount += 1
        tokenFlows[mint].uniqueWhales.add(swap.feePayer)
      }
      
      if (inputToken?.mint && inputToken?.amount) {
        const mint = inputToken.mint
        const symbol = getTokenSymbol(mint, inputToken.metadata?.symbol)
        
        // Convert SOL lamports to decimal if amount > 1M (likely lamports from PUMP_FUN)
        let amount = inputToken.amount
        if (symbol === 'SOL' && amount > 1000000) {
          amount = amount / 1e9  // Convert lamports to SOL
        }
        
        if (!tokenFlows[mint]) {
          tokenFlows[mint] = { symbol, netInflow: 0, inflow: 0, outflow: 0, swapCount: 0, uniqueWhales: new Set() }
        }
        tokenFlows[mint].outflow += amount
        tokenFlows[mint].netInflow -= amount
        tokenFlows[mint].swapCount += 1
        tokenFlows[mint].uniqueWhales.add(swap.feePayer)
      }
    })
    
    // Get all unique tokens (no artificial limit)
    const tokenEntries = Object.entries(tokenFlows)
    
    
    // Aggressive batch size - 5x bigger for maximum speed
    const BATCH_SIZE = tokenEntries.length > 100 ? 20 : tokenEntries.length > 50 ? 15 : 10
    const inflowArray = []
    
    // Sort by volume first to prioritize important tokens
    const sortedTokenEntries = tokenEntries
      .map(([mint, data]) => ([mint, data, Math.abs(data.netInflow)]))
      .sort((a, b) => b[2] - a[2])
    
    for (let i = 0; i < sortedTokenEntries.length; i += BATCH_SIZE) {
      const batch = sortedTokenEntries.slice(i, i + BATCH_SIZE)

      const batchResults = await Promise.all(
        batch.map(async ([mint, data]) => {
          const tokenData = await getTokenData(mint, data.symbol)
          const netInflowUSD = data.netInflow * tokenData.price

          return {
            mint,
            symbol: data.symbol,
            netInflow: data.netInflow,
            swapCount: data.swapCount,
            uniqueWhales: data.uniqueWhales.size,
            price: tokenData.price,
            marketCap: tokenData.marketCap,
            priceChange24h: tokenData.priceChange24h,
            netInflowUSD
          }
        })
      )

      inflowArray.push(...batchResults)
      
      // Aggressive delays - 5x shorter for maximum speed
      if (i + BATCH_SIZE < sortedTokenEntries.length) {
        const delay = tokenEntries.length > 100 ? 100 : tokenEntries.length > 50 ? 150 : 200
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    
    // Separate inflows and outflows - don't pre-sort here, let the UI handle sorting
    const inflows = inflowArray.filter(token => token.netInflowUSD > 0)
    const outflows = inflowArray.filter(token => token.netInflowUSD < 0)
    
    return { inflows, outflows }
  }

  const fetchSwaps = useCallback(async (isAutoRefresh = false) => {
    try {
      if (isAutoRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      setError(null)

      // Use cached token-flows-summary API instead of client-side calculation
      // This is much faster and shared between all users (15-min cache)
      const response = await fetch(`/api/token-flows-summary?period=${selectedPeriod}&limit=100&sortBy=netInflowUSD`)
      if (!response.ok) {
        throw new Error('Failed to fetch token flows')
      }
      const data = await response.json()

      // Transform API response to match frontend format
      const inflows = data.inflows.map((token: any) => ({
        symbol: token.symbol,
        mint: token.mint,
        netInflow: token.netInflow || 0,
        netInflowUSD: token.netInflowUSD,
        swapCount: token.swapCount,
        price: token.price,
        uniqueWhales: token.uniqueWhales,
        marketCap: token.marketCap,
        priceChange24h: token.priceChange24h || 0
      }))

      const outflows = data.outflows.map((token: any) => ({
        symbol: token.symbol,
        mint: token.mint,
        netInflow: token.netInflow || 0,
        netInflowUSD: token.netInflowUSD,
        swapCount: token.swapCount,
        price: token.price,
        uniqueWhales: token.uniqueWhales,
        marketCap: token.marketCap,
        priceChange24h: token.priceChange24h || 0
      }))

      setTopInflows(inflows)
      setTopOutflows(outflows)
      setSwaps([]) // No longer need raw swaps data
      setLastUpdate(new Date())

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [selectedPeriod])

  // Memoize sorted data and take top 10 based on current sort
  const sortedInflows = useMemo(() => {
    return [...topInflows].sort((a, b) => {
      const multiplier = inflowSortDesc ? 1 : -1
      if (inflowSortBy === 'swaps') return multiplier * (b.swapCount - a.swapCount)
      if (inflowSortBy === 'uniqueWhales') return multiplier * (b.uniqueWhales - a.uniqueWhales)
      if (inflowSortBy === 'netInflow') return multiplier * (b.netInflow - a.netInflow)
      if (inflowSortBy === 'netInflowUSD') return multiplier * (b.netInflowUSD - a.netInflowUSD)
      if (inflowSortBy === 'price') return multiplier * (b.price - a.price)
      if (inflowSortBy === 'marketCap') return multiplier * (b.marketCap - a.marketCap)
      if (inflowSortBy === 'priceChange24h') return multiplier * (b.priceChange24h - a.priceChange24h)
      return 0
    }).slice(0, topCount) // Take top N based on current sort
  }, [topInflows, inflowSortBy, inflowSortDesc, topCount])

  const sortedOutflows = useMemo(() => {
    return [...topOutflows].sort((a, b) => {
      const multiplier = outflowSortDesc ? 1 : -1
      if (outflowSortBy === 'swaps') return multiplier * (b.swapCount - a.swapCount)
      if (outflowSortBy === 'uniqueWhales') return multiplier * (b.uniqueWhales - a.uniqueWhales)
      if (outflowSortBy === 'netInflow') return multiplier * (Math.abs(b.netInflow) - Math.abs(a.netInflow))
      if (outflowSortBy === 'netInflowUSD') return multiplier * (Math.abs(b.netInflowUSD) - Math.abs(a.netInflowUSD))
      if (outflowSortBy === 'price') return multiplier * (b.price - a.price)
      if (outflowSortBy === 'marketCap') return multiplier * (b.marketCap - a.marketCap)
      if (outflowSortBy === 'priceChange24h') return multiplier * (b.priceChange24h - a.priceChange24h)
      return 0
    }).slice(0, topCount) // Take top N based on current sort
  }, [topOutflows, outflowSortBy, outflowSortDesc, topCount])

  useEffect(() => {
    // Only fetch data after client-side hydration is complete
    if (!isClient) return
    
    fetchSwaps()
  }, [selectedPeriod, fetchSwaps, isClient])


  const timeOptions = ['10M', '30M', '1H', '2H', '4H', '12H', '1D', '3D', '1W']

  const handleInflowSort = (column: 'swaps' | 'uniqueWhales' | 'netInflow' | 'netInflowUSD' | 'price' | 'marketCap' | 'priceChange24h') => {
    if (inflowSortBy === column) {
      setInflowSortDesc(!inflowSortDesc)
    } else {
      setInflowSortBy(column)
      setInflowSortDesc(true)
    }
  }

  const handleOutflowSort = (column: 'swaps' | 'uniqueWhales' | 'netInflow' | 'netInflowUSD' | 'price' | 'marketCap' | 'priceChange24h') => {
    if (outflowSortBy === column) {
      setOutflowSortDesc(!outflowSortDesc)
    } else {
      setOutflowSortBy(column)
      setOutflowSortDesc(true)
    }
  }

  const getSortIndicator = (column: string, currentSort: string, isDesc: boolean) => {
    if (column !== currentSort) {
      return <span className="text-gray-400 ml-1">⇅</span>
    }
    return isDesc ? <span className="text-blue-600 ml-1">↓</span> : <span className="text-blue-600 ml-1">↑</span>
  }

  const formatMarketCap = (marketCap: number) => {
    if (marketCap >= 1000000000) {
      return `$${(marketCap / 1000000000).toFixed(2)}B`
    } else if (marketCap >= 1000000) {
      return `$${(marketCap / 1000000).toFixed(2)}M`
    } else {
      return `$${(marketCap / 1000).toFixed(0)}K`
    }
  }

  const formatPriceChange = (change: number) => {
    const color = change >= 0 ? 'green' : 'red'
    const sign = change >= 0 ? '+' : ''
    return <span style={{ color }}>{sign}{change.toFixed(2)}%</span>
  }

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      alert(`${label} copied to clipboard!`)
    } catch (err) {
      console.error('Failed to copy:', err)
      const textArea = document.createElement('textarea')
      textArea.value = text
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      alert(`${label} copied to clipboard!`)
    }
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Token Flow Rankings</h1>
            <p className="text-gray-600 mt-1">Track whale movements in real-time</p>
          </div>
          <div className="text-right">
            {refreshing && <span className="text-blue-600 font-medium">Updating...</span>}
            {lastUpdate && !refreshing && (
              <span className="text-sm text-gray-500">Last updated: {lastUpdate.toLocaleTimeString()}</span>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Time Period</h3>
            <div className="flex flex-wrap gap-2">
              {timeOptions.map(period => (
                <label key={period} className="cursor-pointer">
                  <input
                    type="radio"
                    name="timeperiod"
                    value={period}
                    checked={selectedPeriod === period}
                    onChange={(e) => {
                      const newPeriod = e.target.value
                      setSelectedPeriod(newPeriod)
                      localStorage.setItem('selectedPeriod', newPeriod)
                    }}
                    className="sr-only peer"
                  />
                  <span className="inline-flex items-center px-4 py-2 rounded-lg border-2 border-gray-200 text-gray-700 peer-checked:border-blue-500 peer-checked:bg-blue-50 peer-checked:text-blue-700 font-medium transition-all hover:shadow-sm">
                    {period}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Show Results</h3>
            <div className="flex flex-wrap gap-2">
              {[10, 15, 20].map(count => (
                <label key={count} className="cursor-pointer">
                  <input
                    type="radio"
                    name="topcount"
                    value={count}
                    checked={topCount === count}
                    onChange={(e) => setTopCount(parseInt(e.target.value))}
                    className="sr-only peer"
                  />
                  <span className="inline-flex items-center px-4 py-2 rounded-lg border-2 border-gray-200 text-gray-700 peer-checked:border-blue-500 peer-checked:bg-blue-50 peer-checked:text-blue-700 font-medium transition-all hover:shadow-sm">
                    Top {count}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>

      {loading && <div className="text-center py-12"><p className="text-gray-600 text-lg">Loading...</p></div>}
      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4"><p className="text-red-600">Error: {error}</p></div>}
      
      {!loading && !error && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-green-50 border border-green-200 rounded-xl p-4">
              <div className="text-sm text-green-700 font-medium">BUY Tokens</div>
              <div className="text-2xl font-bold text-green-900 mt-1">{sortedInflows.length}</div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-xl p-4">
              <div className="text-sm text-red-700 font-medium">SELL Tokens</div>
              <div className="text-2xl font-bold text-red-900 mt-1">{sortedOutflows.length}</div>
            </div>
          </div>

          {/* Inflows Table */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h4 className="text-lg font-semibold text-gray-900">Top {topCount} Token Inflows (Most Bought)</h4>
            </div>
            <div className="overflow-x-auto">
              {sortedInflows.length > 0 ? (
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Token</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Address</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('swaps')}>
                        Swaps{getSortIndicator('swaps', inflowSortBy, inflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('uniqueWhales')}>
                        Whales{getSortIndicator('uniqueWhales', inflowSortBy, inflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('marketCap')}>
                        Market Cap{getSortIndicator('marketCap', inflowSortBy, inflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('netInflowUSD')}>
                        USD Volume{getSortIndicator('netInflowUSD', inflowSortBy, inflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('price')}>
                        Price{getSortIndicator('price', inflowSortBy, inflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleInflowSort('priceChange24h')}>
                        24h Change{getSortIndicator('priceChange24h', inflowSortBy, inflowSortDesc)}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {sortedInflows.map((token, index) => (
                      <tr key={token.mint} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <a
                            href={`https://dexscreener.com/solana/${token.mint}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            {token.symbol}
                          </a>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            onClick={() => copyToClipboard(token.mint, 'Contract Address')}
                            className="text-gray-600 hover:text-gray-900 font-mono text-sm"
                          >
                            {token.mint.slice(0, 8)}...{token.mint.slice(-4)}
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">{token.swapCount}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">{token.uniqueWhales}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900 font-medium">
                          {formatMarketCap(token.marketCap)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-green-600 font-medium">+${token.netInflowUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">${token.price.toFixed(6)}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-medium">{formatPriceChange(token.priceChange24h)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="px-6 py-8 text-center text-gray-500">No token inflows in the selected period</div>
              )}
            </div>
          </div>

          {/* Outflows Table */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h4 className="text-lg font-semibold text-gray-900">Top {topCount} Token Outflows (Most Sold)</h4>
            </div>
            <div className="overflow-x-auto">
              {sortedOutflows.length > 0 ? (
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Token</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Address</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('swaps')}>
                        Swaps{getSortIndicator('swaps', outflowSortBy, outflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('uniqueWhales')}>
                        Whales{getSortIndicator('uniqueWhales', outflowSortBy, outflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('marketCap')}>
                        Market Cap{getSortIndicator('marketCap', outflowSortBy, outflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('netInflowUSD')}>
                        USD Volume{getSortIndicator('netInflowUSD', outflowSortBy, outflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('price')}>
                        Price{getSortIndicator('price', outflowSortBy, outflowSortDesc)}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-100" onClick={() => handleOutflowSort('priceChange24h')}>
                        24h Change{getSortIndicator('priceChange24h', outflowSortBy, outflowSortDesc)}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {sortedOutflows.map((token, index) => (
                      <tr key={token.mint} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <a
                            href={`https://dexscreener.com/solana/${token.mint}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            {token.symbol}
                          </a>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            onClick={() => copyToClipboard(token.mint, 'Contract Address')}
                            className="text-gray-600 hover:text-gray-900 font-mono text-sm"
                          >
                            {token.mint.slice(0, 8)}...{token.mint.slice(-4)}
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">{token.swapCount}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">{token.uniqueWhales}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900 font-medium">
                          {formatMarketCap(token.marketCap)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-red-600 font-medium">${Math.abs(token.netInflowUSD).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">${token.price.toFixed(6)}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-medium">{formatPriceChange(token.priceChange24h)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="px-6 py-8 text-center text-gray-500">No token outflows in the selected period</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}