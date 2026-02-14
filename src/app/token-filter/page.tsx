'use client'
import { useState } from 'react'

interface TokenFilterData {
  token: string
  symbol: string
  cvsInterval: string
  swapCount: number
  uniqueWhales: number
  netFlow: number
  marketCap: number
  price: number
  priceChange24h: number
  cvdData: Array<{
    timestamp: number
    delta: number
    cvd: number
  }>
  cached: boolean
}

export default function TokenFilter() {
  const [tokenAddress, setTokenAddress] = useState('')
  const [cvdInterval, setCvdInterval] = useState('15m')
  const [data, setData] = useState<TokenFilterData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const cvdIntervals = [
    { value: '15m', label: '15m' },
    { value: '1h', label: '1h' },
    { value: '4h', label: '4h' },
    { value: '1d', label: '1d' }
  ]

  const fetchTokenData = async () => {
    if (!tokenAddress.trim()) {
      setError('Please enter a token address')
      return
    }

    setLoading(true)
    setError('')
    setData(null)

    try {
      const res = await fetch(
        `/api/token-filter?token=${encodeURIComponent(tokenAddress)}&cvsInterval=${cvdInterval}`
      )

      if (!res.ok) {
        const errorData = await res.json()
        throw new Error(errorData.error || 'Failed to fetch token data')
      }

      const result = await res.json()
      setData(result)
    } catch (err: any) {
      setError(err.message || 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  const formatNumber = (num: number, decimals = 2) => {
    if (num >= 1e9) return `${(num / 1e9).toFixed(decimals)}B`
    if (num >= 1e6) return `${(num / 1e6).toFixed(decimals)}M`
    if (num >= 1e3) return `${(num / 1e3).toFixed(decimals)}K`
    return num.toFixed(decimals)
  }

  const formatTimestamp = (ts: number) => {
    // Timestamps from API are already in milliseconds, don't multiply again
    return new Date(ts).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-purple-900 to-gray-900 text-white p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-4xl font-bold mb-8 text-center bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">
          🐋 Token Filter - Whale Analytics
        </h1>

        {/* Input Section */}
        <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 mb-8 border border-purple-500/20">
          <div className="space-y-4">
            {/* Token Address Input */}
            <div>
              <label className="block text-sm font-medium mb-2">Token Contract Address</label>
              <input
                type="text"
                value={tokenAddress}
                onChange={(e) => setTokenAddress(e.target.value)}
                placeholder="Enter token mint address..."
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Timeframe (CVD Interval) */}
            <div>
              <label className="block text-sm font-medium mb-2">Timeframe</label>
              <div className="grid grid-cols-4 gap-2">
                {cvdIntervals.map((interval) => (
                  <button
                    key={interval.value}
                    onClick={() => setCvdInterval(interval.value)}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      cvdInterval === interval.value
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {interval.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Button */}
            <button
              onClick={fetchTokenData}
              disabled={loading}
              className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 disabled:from-gray-600 disabled:to-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-all"
            >
              {loading ? '🔄 Loading...' : '🔍 Analyze Token'}
            </button>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="bg-red-500/20 border border-red-500 rounded-lg p-4 mb-8">
            <p className="text-red-200">❌ {error}</p>
          </div>
        )}

        {/* Results Section */}
        {data && (
          <div className="space-y-6">
            {/* Token Info Header */}
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-2xl font-bold">{data.symbol}</h2>
                {data.cached && (
                  <span className="text-xs bg-blue-500/20 text-blue-300 px-2 py-1 rounded">
                    CACHED
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <p className="text-gray-400 text-sm">Price</p>
                  <p className="text-xl font-bold">${data.price.toFixed(6)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm">24h Change</p>
                  <p
                    className={`text-xl font-bold ${
                      data.priceChange24h >= 0 ? 'text-green-400' : 'text-red-400'
                    }`}
                  >
                    {data.priceChange24h >= 0 ? '+' : ''}
                    {data.priceChange24h.toFixed(2)}%
                  </p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm">Market Cap</p>
                  <p className="text-xl font-bold">${formatNumber(data.marketCap)}</p>
                </div>
                <div>
                  <p className="text-gray-400 text-sm">Current Price</p>
                  <p className="text-xl font-bold">${data.price.toFixed(6)}</p>
                </div>
              </div>
            </div>

            {/* Whale Activity Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
                <p className="text-gray-400 text-sm mb-2">Total Swaps</p>
                <p className="text-3xl font-bold text-purple-400">{data.swapCount}</p>
              </div>
              <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
                <p className="text-gray-400 text-sm mb-2">Unique Whales</p>
                <p className="text-3xl font-bold text-blue-400">{data.uniqueWhales}</p>
              </div>
              <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
                <p className="text-gray-400 text-sm mb-2">Net Flow</p>
                <p
                  className={`text-3xl font-bold ${
                    data.netFlow >= 0 ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {data.netFlow >= 0 ? '+' : ''}
                  {formatNumber(data.netFlow)}
                </p>
              </div>
            </div>

            {/* CVD Data Table */}
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
              <h3 className="text-xl font-bold mb-4">📊 Whale CVD ({cvdInterval} candles)</h3>
              {data.cvdData.length === 0 ? (
                <p className="text-gray-400 text-center py-8">No whale activity in this period</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-700">
                        <th className="text-left py-3 px-4">Time</th>
                        <th className="text-right py-3 px-4">Delta</th>
                        <th className="text-right py-3 px-4">Cumulative CVD</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.cvdData.map((row, idx) => (
                        <tr
                          key={idx}
                          className="border-b border-gray-700/50 hover:bg-gray-700/30"
                        >
                          <td className="py-3 px-4 text-gray-300">
                            {formatTimestamp(row.timestamp)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono ${
                              row.delta >= 0 ? 'text-green-400' : 'text-red-400'
                            }`}
                          >
                            {row.delta >= 0 ? '+' : ''}
                            {formatNumber(row.delta)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-purple-400">
                            {formatNumber(row.cvd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Chart Placeholder */}
            <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg p-6 border border-purple-500/20">
              <h3 className="text-xl font-bold mb-4">📈 Price Chart (Coming Soon)</h3>
              <div className="bg-gray-700/30 rounded-lg h-96 flex items-center justify-center">
                <p className="text-gray-500">
                  TradingView/DexScreener chart integration with CVD overlay will be added here
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
