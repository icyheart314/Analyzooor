'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useEffect } from 'react'

type Swap = {
  id: string
  swapId: string
  timestamp: string
  feePayer: string
  source: string
  signature: string
  inputTokenMint: string
  inputTokenSymbol: string
  inputTokenAmount: string
  outputTokenMint: string
  outputTokenSymbol: string
  outputTokenAmount: string
  whaleSymbol: string
}

type PaginationInfo = {
  total: number
  limit: number
  offset: number
  hasMore: boolean
}

type Props = {
  initialSwaps: Swap[]
  initialPagination: PaginationInfo
}

export function DatabaseClient({ initialSwaps, initialPagination }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [filters, setFilters] = useState<Record<string, string>>({})
  const [rangeFilters, setRangeFilters] = useState<Record<string, { min: string; max: string }>>({})
  const [dateTimeFilters, setDateTimeFilters] = useState<{ min: string; max: string }>({ min: '', max: '' })
  const [pageInput, setPageInput] = useState('1')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const currentPage = Math.floor(initialPagination.offset / initialPagination.limit) + 1
  const totalPages = Math.ceil(initialPagination.total / initialPagination.limit)
  const sortOrder = (searchParams.get('order') || 'desc') as 'asc' | 'desc'

  const buildUrl = (newParams: Record<string, string>) => {
    const params = new URLSearchParams()

    // Keep existing params
    searchParams.forEach((value, key) => {
      params.set(key, value)
    })

    // Apply new params
    Object.entries(newParams).forEach(([key, value]) => {
      if (value) {
        params.set(key, value)
      } else {
        params.delete(key)
      }
    })

    return `/db?${params.toString()}`
  }

  const applyFilters = () => {
    const params: Record<string, string> = { offset: '0' }

    // Add text filters
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params[key] = value
    })

    // Add range filters
    if (rangeFilters.timestamp?.min) params.minTimestamp = rangeFilters.timestamp.min
    if (rangeFilters.timestamp?.max) params.maxTimestamp = rangeFilters.timestamp.max
    if (rangeFilters.inputTokenAmount?.min) params.minInputAmount = rangeFilters.inputTokenAmount.min
    if (rangeFilters.inputTokenAmount?.max) params.maxInputAmount = rangeFilters.inputTokenAmount.max
    if (rangeFilters.outputTokenAmount?.min) params.minOutputAmount = rangeFilters.outputTokenAmount.min
    if (rangeFilters.outputTokenAmount?.max) params.maxOutputAmount = rangeFilters.outputTokenAmount.max

    router.push(buildUrl(params))
  }

  const clearFilters = () => {
    setFilters({})
    setRangeFilters({})
    setDateTimeFilters({ min: '', max: '' })
    router.push('/db?order=' + sortOrder)
  }

  const handleFilterChange = (column: string, value: string) => {
    setFilters(prev => ({ ...prev, [column]: value }))
  }

  const handleRangeFilterChange = (column: string, type: 'min' | 'max', value: string) => {
    setRangeFilters(prev => ({
      ...prev,
      [column]: {
        ...prev[column],
        [type]: value
      }
    }))
  }

  const handleDateTimeChange = (type: 'min' | 'max', value: string) => {
    setDateTimeFilters(prev => ({ ...prev, [type]: value }))
    if (value) {
      const timestamp = new Date(value).getTime().toString()
      handleRangeFilterChange('timestamp', type, timestamp)
    } else {
      handleRangeFilterChange('timestamp', type, '')
    }
  }

  const toggleSort = () => {
    const newOrder = sortOrder === 'asc' ? 'desc' : 'asc'
    router.push(buildUrl({ order: newOrder }))
  }

  const handleFirst = () => {
    router.push(buildUrl({ offset: '0' }))
    setPageInput('1')
  }

  const handleLast = () => {
    const lastOffset = ((totalPages - 1) * initialPagination.limit).toString()
    router.push(buildUrl({ offset: lastOffset }))
    setPageInput(totalPages.toString())
  }

  const handlePrevious = () => {
    const newOffset = Math.max(0, initialPagination.offset - initialPagination.limit).toString()
    router.push(buildUrl({ offset: newOffset }))
    setPageInput((Math.floor(parseInt(newOffset) / initialPagination.limit) + 1).toString())
  }

  const handleNext = () => {
    const newOffset = (initialPagination.offset + initialPagination.limit).toString()
    router.push(buildUrl({ offset: newOffset }))
    setPageInput((Math.floor(parseInt(newOffset) / initialPagination.limit) + 1).toString())
  }

  const handlePageInput = (e: React.FormEvent) => {
    e.preventDefault()
    const pageNum = parseInt(pageInput)
    if (pageNum >= 1 && pageNum <= totalPages) {
      const newOffset = ((pageNum - 1) * initialPagination.limit).toString()
      router.push(buildUrl({ offset: newOffset }))
    }
  }

  const PaginationControls = () => (
    <div className="flex items-center gap-2 my-4">
      <button
        onClick={handleFirst}
        disabled={currentPage === 1}
        className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-all"
      >
        First
      </button>
      <button
        onClick={handlePrevious}
        disabled={initialPagination.offset === 0}
        className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-all"
      >
        Previous
      </button>
      <form onSubmit={handlePageInput} className="inline-flex items-center gap-2">
        <span className="text-gray-700">Page</span>
        <input
          type="number"
          value={pageInput}
          onChange={(e) => setPageInput(e.target.value)}
          className="w-16 px-2 py-1 border border-gray-300 rounded-lg text-center"
          min="1"
          max={totalPages}
        />
        <span className="text-gray-700">of {totalPages}</span>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium transition-all"
        >
          Go
        </button>
      </form>
      <button
        onClick={handleNext}
        disabled={!initialPagination.hasMore}
        className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-all"
      >
        Next
      </button>
      <button
        onClick={handleLast}
        disabled={currentPage === totalPages}
        className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-all"
      >
        Last
      </button>
    </div>
  )

  return (
    <div className="max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Database Viewer</h1>
            <p className="text-gray-600 mt-1">Browse and filter swap transactions</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-600">
              <span className="font-semibold text-gray-900">{mounted ? initialPagination.total.toLocaleString() : initialPagination.total}</span> records
            </p>
            <p className="text-sm text-gray-500">Page {currentPage} of {totalPages}</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 mt-4">
          <button
            onClick={toggleSort}
            className="inline-flex items-center px-4 py-2 rounded-lg border-2 border-gray-200 text-gray-700 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 font-medium transition-all"
          >
            Sort by Time: {sortOrder === 'asc' ? '↑ Ascending' : '↓ Descending'}
          </button>
          <button
            onClick={applyFilters}
            className="inline-flex items-center px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium transition-all"
          >
            Apply Filters
          </button>
          <button
            onClick={clearFilters}
            className="inline-flex items-center px-4 py-2 rounded-lg border-2 border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50 font-medium transition-all"
          >
            Clear Filters
          </button>
        </div>
      </div>

      <PaginationControls />

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">ID</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Swap ID</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Timestamp</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Fee Payer</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Source</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Whale Symbol</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Input Token Mint</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Input Token Symbol</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Input Amount</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Output Token Mint</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Output Token Symbol</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Output Amount</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Signature</th>
              </tr>
              <tr className="bg-white border-b border-gray-200">
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter ID"
                    value={filters.id || ''}
                    onChange={(e) => handleFilterChange('id', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Swap ID"
                    value={filters.swapId || ''}
                    onChange={(e) => handleFilterChange('swapId', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <div className="flex flex-col gap-1">
                    <input
                      type="datetime-local"
                      placeholder="Min date"
                      value={dateTimeFilters.min}
                      onChange={(e) => handleDateTimeChange('min', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="datetime-local"
                      placeholder="Max date"
                      value={dateTimeFilters.max}
                      onChange={(e) => handleDateTimeChange('max', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Fee Payer"
                    value={filters.feePayer || ''}
                    onChange={(e) => handleFilterChange('feePayer', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Source"
                    value={filters.source || ''}
                    onChange={(e) => handleFilterChange('source', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Whale"
                    value={filters.whaleSymbol || ''}
                    onChange={(e) => handleFilterChange('whaleSymbol', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Input Mint"
                    value={filters.inputTokenMint || ''}
                    onChange={(e) => handleFilterChange('inputTokenMint', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Input Symbol"
                    value={filters.inputTokenSymbol || ''}
                    onChange={(e) => handleFilterChange('inputTokenSymbol', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <div className="flex flex-col gap-1">
                    <input
                      type="number"
                      placeholder="Min amount"
                      value={rangeFilters.inputTokenAmount?.min || ''}
                      onChange={(e) => handleRangeFilterChange('inputTokenAmount', 'min', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="number"
                      placeholder="Max amount"
                      value={rangeFilters.inputTokenAmount?.max || ''}
                      onChange={(e) => handleRangeFilterChange('inputTokenAmount', 'max', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Output Mint"
                    value={filters.outputTokenMint || ''}
                    onChange={(e) => handleFilterChange('outputTokenMint', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Output Symbol"
                    value={filters.outputTokenSymbol || ''}
                    onChange={(e) => handleFilterChange('outputTokenSymbol', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
                <th className="px-4 py-2">
                  <div className="flex flex-col gap-1">
                    <input
                      type="number"
                      placeholder="Min amount"
                      value={rangeFilters.outputTokenAmount?.min || ''}
                      onChange={(e) => handleRangeFilterChange('outputTokenAmount', 'min', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="number"
                      placeholder="Max amount"
                      value={rangeFilters.outputTokenAmount?.max || ''}
                      onChange={(e) => handleRangeFilterChange('outputTokenAmount', 'max', e.target.value)}
                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </th>
                <th className="px-4 py-2">
                  <input
                    type="text"
                    placeholder="Filter Signature"
                    value={filters.signature || ''}
                    onChange={(e) => handleFilterChange('signature', e.target.value)}
                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {initialSwaps.map((swap) => (
                <tr key={swap.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.id}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.swapId}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                    {mounted ? new Date(parseInt(swap.timestamp)).toLocaleString() : new Date(parseInt(swap.timestamp)).toISOString().replace('T', ' ').substring(0, 19)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.feePayer}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.source}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.whaleSymbol}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.inputTokenMint}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.inputTokenSymbol}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.inputTokenAmount}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.outputTokenMint}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.outputTokenSymbol}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.outputTokenAmount}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{swap.signature}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PaginationControls />
    </div>
  )
}
