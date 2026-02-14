'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  Card,
  CardHeader,
  CardTitle,
  CardAction,
  CardContent,
} from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface WhaleProfit {
  tokenSymbol: string
  tokenAddress: string
  profitPercent: number
  marketCap: number
  signature: string
}

interface TokenFlow {
  symbol: string
  mint: string
  netInflowUSD: number
  marketCap: number
  price: number
  priceChange24h: number
}

function formatMarketCap(value: number): string {
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `$${(value / 1e3).toFixed(2)}K`
  return `$${value.toFixed(2)}`
}

function formatVolume(value: number): string {
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `$${(value / 1e3).toFixed(2)}K`
  return `$${value.toFixed(2)}`
}

export default function Home() {
  const [whaleProfits, setWhaleProfits] = useState<WhaleProfit[]>([])
  const [tokenFlows, setTokenFlows] = useState<TokenFlow[]>([])
  const [activeWhales, setActiveWhales] = useState<number | null>(null)
  const [uniqueTokensCalled, setUniqueTokensCalled] = useState<number | null>(null)
  const [volume24h, setVolume24h] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [flowsLoading, setFlowsLoading] = useState(false)
  const [inflowPeriod, setInflowPeriod] = useState('1H')
  const [inflowMarketCap, setInflowMarketCap] = useState('all')
  const [trendingPeriod, setTrendingPeriod] = useState('1H')
  const [trendingMarketCap, setTrendingMarketCap] = useState('all')
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null)

  // Initial load: whale profits + dashboard stats (run once)
  useEffect(() => {
    Promise.all([
      fetch('/api/top-whale-profits').then((res) => res.json()),
      fetch('/api/dashboard-stats').then((res) => res.json()),
    ])
      .then(([profitsData, statsData]) => {
        setWhaleProfits(Array.isArray(profitsData) ? profitsData : [])
        if (statsData.activeWhales != null) setActiveWhales(statsData.activeWhales)
        if (statsData.uniqueTokensCalled != null) setUniqueTokensCalled(statsData.uniqueTokensCalled)
        if (statsData.volume24h != null) setVolume24h(statsData.volume24h)
      })
      .catch((err) => {
        console.error('Failed to load data:', err)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  // Token inflows: re-fetch when period or market cap changes
  useEffect(() => {
    setFlowsLoading(true)
    fetch(`/api/token-flows-summary?period=${inflowPeriod}&limit=10`)
      .then((res) => res.json())
      .then((flowsData) => {
        let flows = Array.isArray(flowsData.inflows)
          ? flowsData.inflows
          : []

        if (inflowMarketCap !== 'all') {
          flows = flows.filter((flow: TokenFlow) => {
            if (inflowMarketCap === 'small') return flow.marketCap < 1_000_000
            if (inflowMarketCap === 'medium')
              return (
                flow.marketCap >= 1_000_000 && flow.marketCap <= 20_000_000
              )
            if (inflowMarketCap === 'large')
              return flow.marketCap > 20_000_000
            return true
          })
        }

        setTokenFlows(flows.slice(0, 10))
      })
      .catch((err) => {
        console.error('Failed to load token flows:', err)
      })
      .finally(() => {
        setFlowsLoading(false)
      })
  }, [inflowPeriod, inflowMarketCap])

  const copyToClipboard = (address: string) => {
    navigator.clipboard.writeText(address)
    setCopiedAddress(address)
    setTimeout(() => setCopiedAddress(null), 1500)
  }

  const topProfitToken = whaleProfits.length > 0 ? whaleProfits[0] : null

  return (
    <div className="min-h-screen p-4 md:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* ── Stats Cards ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Active Whales */}
          <Card className="border-primary">
            <CardContent className="flex flex-col items-center justify-center py-4">
              <span className="text-sm berkeley-regular text-foreground-muted mb-1">
                Active Whales
              </span>
              <span className="text-3xl berkeley-bold text-foreground">
                {activeWhales != null ? activeWhales.toLocaleString() : '--'}
              </span>
            </CardContent>
          </Card>

          {/* Card 2: Top Profit Token (real data) */}
          <Card className="border-primary">
            <CardContent className="flex flex-col items-center justify-center py-4">
              <span className="text-sm berkeley-regular text-foreground-muted mb-1">
                Top Profit
              </span>
              {topProfitToken ? (
                <>
                  <a
                    href={`https://dexscreener.com/solana/${topProfitToken.tokenAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-lg berkeley-bold text-primary hover:underline"
                  >
                    {topProfitToken.tokenSymbol}
                  </a>
                  <span className="text-2xl berkeley-bold text-buy mt-1">
                    +{topProfitToken.profitPercent.toFixed(2)}%
                  </span>
                </>
              ) : (
                <span className="text-lg berkeley-bold text-foreground">
                  --
                </span>
              )}
            </CardContent>
          </Card>

          {/* Card 3: Unique Tokens Called (24h) */}
          <Card className="border-primary">
            <CardContent className="flex flex-col items-center justify-center py-4">
              <span className="text-sm berkeley-regular text-foreground-muted mb-1">
                Unique Tokens Called (24h)
              </span>
              <span className="text-3xl berkeley-bold text-foreground">
                {uniqueTokensCalled != null ? uniqueTokensCalled.toLocaleString() : '--'}
              </span>
            </CardContent>
          </Card>

          {/* Card 4: Whaleooor 24h Volume */}
          <Card className="border-primary">
            <CardContent className="flex flex-col items-center justify-center py-4">
              <span className="text-sm berkeley-regular text-foreground-muted mb-1">
                Whaleooor 24h Vol
              </span>
              <span className="text-3xl berkeley-bold text-foreground">
                {volume24h != null ? formatVolume(volume24h) : '--'}
              </span>
            </CardContent>
          </Card>
        </div>

        {/* ── Data Tables ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Top Whale Profits */}
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="text-lg berkeley-bold text-primary uppercase tracking-wide">
                Top Whale Profits (Last 24h)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="pepo-table overflow-x-auto">
                {loading && whaleProfits.length === 0 ? (
                  <div className="p-8 text-center berkeley-regular text-foreground">
                    Loading...
                  </div>
                ) : whaleProfits.length === 0 ? (
                  <div className="p-8 text-center berkeley-regular text-foreground">
                    No data available
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th className="berkeley-bold">#</th>
                        <th className="berkeley-bold">Token</th>
                        <th className="berkeley-bold !text-right">
                          Profit %
                        </th>
                        <th className="berkeley-bold !text-right">
                          Market Cap
                        </th>
                        <th className="berkeley-bold !text-center">Buy TX</th>
                      </tr>
                    </thead>
                    <tbody>
                      {whaleProfits.map((profit, idx) => (
                        <tr key={profit.tokenAddress + idx}>
                          <td className="berkeley-regular">{idx + 1}</td>
                          <td>
                            <a
                              href={`https://dexscreener.com/solana/${profit.tokenAddress}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="berkeley-regular text-primary hover:underline"
                            >
                              {profit.tokenSymbol || 'Unknown'}
                            </a>
                            <button
                              onClick={() =>
                                copyToClipboard(profit.tokenAddress)
                              }
                              className="berkeley-regular text-foreground-muted hover:underline cursor-pointer block"
                              title="Click to copy"
                            >
                              {copiedAddress === profit.tokenAddress
                                ? 'Copied!'
                                : `${profit.tokenAddress.slice(0, 8)}...`}
                            </button>
                          </td>
                          <td className="!text-right berkeley-bold text-buy">
                            +{profit.profitPercent.toFixed(2)}%
                          </td>
                          <td className="!text-right berkeley-regular text-foreground">
                            {formatMarketCap(profit.marketCap)}
                          </td>
                          <td className="!text-center">
                            <a
                              href={`https://solscan.io/tx/${profit.signature}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline berkeley-regular"
                            >
                              View
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Top Token Inflows */}
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="text-lg berkeley-bold text-primary uppercase tracking-wide">
                Top Token Inflows
              </CardTitle>
              <CardAction>
                <div className="flex gap-2">
                  <Select
                    value={inflowPeriod}
                    onValueChange={setInflowPeriod}
                  >
                    <SelectTrigger className="w-[90px] h-8">
                      <SelectValue placeholder="Period" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1H">1H</SelectItem>
                      <SelectItem value="4H">4H</SelectItem>
                      <SelectItem value="12H">12H</SelectItem>
                      <SelectItem value="1D">1D</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={inflowMarketCap}
                    onValueChange={setInflowMarketCap}
                  >
                    <SelectTrigger className="w-[130px] h-8">
                      <SelectValue placeholder="Market Cap" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="small">
                        Small (&lt;$1M)
                      </SelectItem>
                      <SelectItem value="medium">
                        Medium ($1M-$20M)
                      </SelectItem>
                      <SelectItem value="large">
                        Large (&gt;$20M)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardAction>
            </CardHeader>
            <CardContent>
              <div className="pepo-table overflow-x-auto">
                {flowsLoading && tokenFlows.length === 0 ? (
                  <div className="p-8 text-center berkeley-regular text-foreground">
                    Loading...
                  </div>
                ) : tokenFlows.length === 0 ? (
                  <div className="p-8 text-center berkeley-regular text-foreground">
                    No data available
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th className="berkeley-bold">Token</th>
                        <th className="berkeley-bold !text-right">
                          Market Cap
                        </th>
                        <th className="berkeley-bold !text-right">
                          USD Volume
                        </th>
                        <th className="berkeley-bold !text-right">
                          Price Change
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tokenFlows.map((flow) => (
                        <tr key={flow.mint}>
                          <td>
                            <a
                              href={`https://dexscreener.com/solana/${flow.mint}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="berkeley-regular text-primary hover:underline"
                            >
                              {flow.symbol || 'Unknown'}
                            </a>
                            <button
                              onClick={() => copyToClipboard(flow.mint)}
                              className="berkeley-regular text-foreground-muted hover:underline cursor-pointer block"
                              title="Click to copy"
                            >
                              {copiedAddress === flow.mint
                                ? 'Copied!'
                                : `${flow.mint.slice(0, 8)}...`}
                            </button>
                          </td>
                          <td className="!text-right berkeley-regular text-foreground">
                            {formatMarketCap(flow.marketCap)}
                          </td>
                          <td className="!text-right berkeley-bold text-buy">
                            {formatVolume(flow.netInflowUSD)}
                          </td>
                          <td
                            className={`!text-right berkeley-bold ${
                              flow.priceChange24h >= 0
                                ? 'text-buy'
                                : 'text-sell'
                            }`}
                          >
                            {flow.priceChange24h >= 0 ? '+' : ''}
                            {flow.priceChange24h.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── Trending Tokens ── */}
        <Card className="border-primary">
          <CardHeader>
            <CardTitle className="text-lg berkeley-bold text-primary uppercase tracking-wide">
              Trending Tokens
            </CardTitle>
            <CardAction>
              <div className="flex gap-2">
                <Select
                  value={trendingPeriod}
                  onValueChange={setTrendingPeriod}
                >
                  <SelectTrigger className="w-[90px] h-8">
                    <SelectValue placeholder="Period" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1H">1H</SelectItem>
                    <SelectItem value="1D">1D</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={trendingMarketCap}
                  onValueChange={setTrendingMarketCap}
                >
                  <SelectTrigger className="w-[130px] h-8">
                    <SelectValue placeholder="Market Cap" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="small">Small (&lt;$1M)</SelectItem>
                    <SelectItem value="medium">
                      Medium ($1M-$20M)
                    </SelectItem>
                    <SelectItem value="large">Large (&gt;$20M)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="py-8 text-center">
              <p className="text-base berkeley-bold text-foreground mb-2">
                Coming Soon
              </p>
              <p className="berkeley-regular text-foreground-muted">
                Trending tokens sorted by whale volume will appear here
              </p>
              <p className="berkeley-regular text-foreground-muted mt-2">
                Selected:{' '}
                {trendingPeriod} |{' '}
                {trendingMarketCap === 'all'
                  ? 'All Market Caps'
                  : `${trendingMarketCap.charAt(0).toUpperCase() + trendingMarketCap.slice(1)} Cap`}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── Tools ── */}
        <div>
          <h2 className="berkeley-bold text-primary">Tools</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <Link href="/token-flows" className="group">
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Token Flows
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    View real-time whale token movements and flow analysis
                  </p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/activity" className="group">
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Whale Activity
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    Monitor whale trading activity over the past 24 hours
                  </p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/whaleooor-data" className="group">
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Whaleooor Data
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    Browse and filter swap transaction records
                  </p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/token-analytics" className="group">
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Token Analytics
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    Advanced token filtering and analysis tools
                  </p>
                </CardContent>
              </Card>
            </Link>

            <Link href="/whale-wallet-analytics" className="group">
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Whale Wallet Analytics
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    Deep dive into whale wallet behaviors and patterns
                  </p>
                </CardContent>
              </Card>
            </Link>

            <a
              href="https://t.me/Whaleooor_Pingooor_bot"
              target="_blank"
              rel="noopener noreferrer"
              className="group"
            >
              <Card className="border-primary h-full transition-all hover:bg-table-hover">
                <CardContent className="py-4">
                  <h3 className="text-base berkeley-bold text-foreground group-hover:text-primary mb-1">
                    Telegram Bot
                  </h3>
                  <p className="berkeley-regular text-foreground">
                    Get whale alerts directly on Telegram
                  </p>
                </CardContent>
              </Card>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
