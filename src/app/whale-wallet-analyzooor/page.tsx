'use client'

import { useState, useEffect } from 'react'

interface WhaleStats {
  walletAddress: string
  totalTrades: number
  wins: number
  losses: number
  winRate: number
  avgWinPercent: number
  avgLossPercent: number
  bestTradeToken: string | null
  bestTradePercent: number | null
}

interface TokenInflow {
  symbol: string
  mint: string
  totalSwaps: number
  inflow: number
  inflowUSD: number
  currentPrice: number
  marketCap: number
  priceChange24h: number
}

interface TokenOutflow {
  symbol: string
  mint: string
  totalSwaps: number
  outflow: number
  outflowUSD: number
  currentPrice: number
  marketCap: number
  priceChange24h: number
}

interface PortfolioHolding {
  symbol: string
  mint: string
  amount: number
  valueUSD: number
  percentOfPortfolio: number
  currentPrice: number
}

interface WhaleAnalysis {
  walletAddress: string
  period: string
  tokenInflows: TokenInflow[]
  tokenOutflows: TokenOutflow[]
  portfolio: PortfolioHolding[]
  winRate: {
    totalTrades: number
    wins: number
    losses: number
    winRate: number
    avgWinPercent: number
    avgLossPercent: number
    bestTrade: { token: string; profitPercent: number } | null
    worstTrade: { token: string; profitPercent: number } | null
  }
  totalSwaps: number
}

export default function WhaleWalletAnalyzooor() {
  const [leaderboard, setLeaderboard] = useState<WhaleStats[]>([])
  const [sortBy, setSortBy] = useState<'winRate' | 'avgWin'>('avgWin')
  const [topN, setTopN] = useState(10)
  const [loading, setLoading] = useState(true)

  const [selectedWallet, setSelectedWallet] = useState('')
  const [period, setPeriod] = useState('1D')
  const [analysis, setAnalysis] = useState<WhaleAnalysis | null>(null)
  const [analyzing, setAnalyzing] = useState(false)

  useEffect(() => {
    fetchLeaderboard()
  }, [sortBy, topN])

  const fetchLeaderboard = async () => {
    setLoading(true)
    try {
      // Map frontend sortBy to API sortBy
      const apiSortBy = sortBy === 'avgWin' ? 'avgProfit' : sortBy
      const res = await fetch(`/api/whale-leaderboard?sortBy=${apiSortBy}&limit=${topN}`)
      const data = await res.json()
      // API returns 'leaderboard', not 'whales'
      setLeaderboard(data.leaderboard || [])
    } catch (error) {
      console.error('Failed to fetch leaderboard:', error)
    }
    setLoading(false)
  }

  const analyzeWallet = async (wallet?: string) => {
    const walletToAnalyze = wallet || selectedWallet
    if (!walletToAnalyze) return

    setAnalyzing(true)
    try {
      const res = await fetch(`/api/whale-analysis?wallet=${walletToAnalyze}&period=${period}`)
      const data = await res.json()
      setAnalysis(data)
      setSelectedWallet(walletToAnalyze)
    } catch (error) {
      console.error('Failed to analyze wallet:', error)
    }
    setAnalyzing(false)
  }

  const formatNumber = (num: number) => {
    if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(2)}B`
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}K`
    return `$${num.toFixed(2)}`
  }

  const formatPercent = (num: number) => {
    const color = num >= 0 ? 'text-green-600' : 'text-red-600'
    return <span className={color}>{num >= 0 ? '+' : ''}{num.toFixed(2)}%</span>
  }

  return (
    <div className="max-w-[1400px] mx-auto p-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-lg shadow p-6">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          🐋 Whale Wallet Analyzooor
        </h1>
        <p className="text-gray-600 mt-2">Analyze whale trading patterns, portfolio holdings, and win rate</p>
      </div>

      {/* Whale Leaderboard */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-bold mb-4">🏆 Whale Leaderboard</h2>

        <div className="flex gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="border rounded px-3 py-2"
            >
              <option value="avgWin">Avg Win %</option>
              <option value="winRate">Win Rate</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Top</label>
            <select
              value={topN}
              onChange={(e) => setTopN(Number(e.target.value))}
              className="border rounded px-3 py-2"
            >
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
              <option value={50}>Top 50</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Rank</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Wallet</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Trades</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Win Rate</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Avg Win %</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Best Trade</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-500">Loading...</td></tr>
              ) : leaderboard.map((whale, idx) => (
                <tr key={whale.walletAddress} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-bold">#{idx + 1}</td>
                  <td className="px-4 py-3 font-mono text-sm">
                    {whale.walletAddress.slice(0, 4)}...{whale.walletAddress.slice(-4)}
                  </td>
                  <td className="px-4 py-3">{whale.totalTrades}</td>
                  <td className="px-4 py-3">
                    <span className="text-green-600 font-semibold">{whale.winRate.toFixed(1)}%</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-green-600 font-semibold">+{whale.avgWinPercent.toFixed(2)}%</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-green-600 font-semibold">
                      {whale.bestTradeToken} +{whale.bestTradePercent?.toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => analyzeWallet(whale.walletAddress)}
                      className="bg-blue-600 text-white px-4 py-1 rounded hover:bg-blue-700"
                    >
                      Analyze
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Wallet Analysis Input */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex gap-4 items-end">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1">Wallet Address</label>
            <input
              type="text"
              value={selectedWallet}
              onChange={(e) => setSelectedWallet(e.target.value)}
              placeholder="Enter wallet address to analyze"
              className="w-full border rounded px-4 py-2"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Time Period</label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="border rounded px-4 py-2"
            >
              <option value="10M">10 Minutes</option>
              <option value="30M">30 Minutes</option>
              <option value="1H">1 Hour</option>
              <option value="2H">2 Hours</option>
              <option value="4H">4 Hours</option>
              <option value="12H">12 Hours</option>
              <option value="1D">1 Day</option>
              <option value="3D">3 Days</option>
              <option value="1W">1 Week</option>
              <option value="1MO">1 Month</option>
            </select>
          </div>

          <button
            onClick={() => analyzeWallet()}
            disabled={!selectedWallet || analyzing}
            className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center gap-2"
          >
            🔍 Analyze Wallet
          </button>
        </div>
      </div>

      {/* Analysis Results */}
      {analysis && (
        <>
          {/* Stats Overview */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="text-gray-600 mb-2">Total Swaps</div>
              <div className="text-3xl font-bold">{analysis.totalSwaps}</div>
            </div>

            <div className="bg-white rounded-lg shadow p-6">
              <div className="text-gray-600 mb-2">Win Rate</div>
              <div className="text-3xl font-bold text-green-600">{analysis.winRate.winRate.toFixed(1)}%</div>
            </div>
          </div>

          {/* Trading Performance */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-4">📊 Trading Performance</h2>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <div className="text-gray-600 mb-1">Avg Win (%)</div>
                <div className="text-2xl font-bold text-green-600">
                  +{analysis.winRate.avgWinPercent.toFixed(2)}%
                </div>
              </div>

              <div>
                <div className="text-gray-600 mb-1">Best Trade</div>
                <div className="text-2xl font-bold text-green-600">
                  {analysis.winRate.bestTrade?.token} +{analysis.winRate.bestTrade?.profitPercent.toFixed(1)}%
                </div>
              </div>

              <div>
                <div className="text-gray-600 mb-1">Avg Loss (%)</div>
                <div className="text-2xl font-bold text-red-600">
                  {analysis.winRate.avgLossPercent.toFixed(2)}%
                </div>
              </div>

              <div>
                <div className="text-gray-600 mb-1">Worst Trade</div>
                <div className="text-2xl font-bold text-red-600">
                  {analysis.winRate.worstTrade?.token} {analysis.winRate.worstTrade?.profitPercent.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>

          {/* Current Portfolio Holdings */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-2">💼 Current Portfolio Holdings</h2>
            <p className="text-gray-600 text-sm mb-4">Based on net token flows in the selected period</p>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Token</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Contract</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Amount</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Value (USD)</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">% Portfolio</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {analysis.portfolio.map((holding) => (
                    <tr key={holding.mint} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold">{holding.symbol}</td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">
                        {holding.mint.slice(0, 6)}...{holding.mint.slice(-4)}
                      </td>
                      <td className="px-4 py-3 text-right">{holding.amount.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatNumber(holding.valueUSD)}</td>
                      <td className="px-4 py-3 text-right">{holding.percentOfPortfolio.toFixed(1)}%</td>
                      <td className="px-4 py-3 text-right">${holding.currentPrice.toFixed(6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Token Inflows */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-2">📈 Token Inflows (Bought)</h2>
            <p className="text-gray-600 text-sm mb-4">Tokens bought in the selected period</p>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Token</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Contract</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Swaps</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Inflow</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Inflow USD</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Price</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Market Cap</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">24H %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {analysis.tokenInflows.map((token) => (
                    <tr key={token.mint} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-blue-600 cursor-pointer hover:underline">
                        {token.symbol}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">
                        {token.mint.slice(0, 6)}...{token.mint.slice(-4)}
                      </td>
                      <td className="px-4 py-3 text-right">{token.totalSwaps}</td>
                      <td className="px-4 py-3 text-right text-green-600">+{token.inflow.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-green-600 font-semibold">
                        +{formatNumber(token.inflowUSD)}
                      </td>
                      <td className="px-4 py-3 text-right">${token.currentPrice.toFixed(6)}</td>
                      <td className="px-4 py-3 text-right">{formatNumber(token.marketCap)}</td>
                      <td className="px-4 py-3 text-right">{formatPercent(token.priceChange24h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Token Outflows */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-2">📉 Token Outflows (Sold)</h2>
            <p className="text-gray-600 text-sm mb-4">Tokens sold in the selected period</p>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Token</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Contract</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Swaps</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Outflow</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Outflow USD</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Price</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Market Cap</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">24H %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {analysis.tokenOutflows.map((token) => (
                    <tr key={token.mint} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-blue-600 cursor-pointer hover:underline">
                        {token.symbol}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">
                        {token.mint.slice(0, 6)}...{token.mint.slice(-4)}
                      </td>
                      <td className="px-4 py-3 text-right">{token.totalSwaps}</td>
                      <td className="px-4 py-3 text-right text-red-600">-{token.outflow.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-red-600 font-semibold">
                        -{formatNumber(token.outflowUSD)}
                      </td>
                      <td className="px-4 py-3 text-right">${token.currentPrice.toFixed(6)}</td>
                      <td className="px-4 py-3 text-right">{formatNumber(token.marketCap)}</td>
                      <td className="px-4 py-3 text-right">{formatPercent(token.priceChange24h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {analyzing && (
        <div className="text-center py-12 text-gray-500">
          Analyzing wallet...
        </div>
      )}
    </div>
  )
}