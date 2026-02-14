'use client'

import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'

interface ActivityData {
  timestamp: number
  time: string
  swaps: number
}

export default function ActivityPage() {
  const [activityData, setActivityData] = useState<ActivityData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchActivityData = async () => {
      try {
        const response = await fetch('/api/activity-data')
        if (!response.ok) {
          throw new Error('Failed to fetch activity data')
        }
        const data = await response.json()
        setActivityData(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch data')
      } finally {
        setLoading(false)
      }
    }

    fetchActivityData()
  }, [])

  const totalSwaps = activityData.reduce((sum, item) => sum + item.swaps, 0)
  const avgSwapsPerInterval = totalSwaps > 0 ? Math.round(totalSwaps / activityData.length) : 0
  const maxSwapsInInterval = Math.max(...activityData.map(item => item.swaps), 0)

  // Find hot hours (above average activity)
  const hotHours = activityData
    .filter(item => item.swaps > avgSwapsPerInterval * 1.5) // 50% above average = hot
    .sort((a, b) => b.swaps - a.swaps)
    .slice(0, 3) // Top 3 hot periods

  // Find quiet hours (below average activity)  
  const quietHours = activityData
    .filter(item => item.swaps < avgSwapsPerInterval * 0.5) // 50% below average = quiet
    .sort((a, b) => a.swaps - b.swaps)
    .slice(0, 3) // Top 3 quiet periods

  return (
    <div className="max-w-7xl mx-auto p-8">
      {/* Header */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Whale Activity - Last 24 Hours</h1>
        <p className="text-gray-600 mt-1">Number of whale swaps every 15 minutes</p>
      </div>

      {loading && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
          <p className="text-gray-600">Loading activity data...</p>
        </div>
      )}

      {error && (
        <div className="bg-red-50 rounded-xl border border-red-200 p-6">
          <p className="text-red-800">Error: {error}</p>
        </div>
      )}

      {!loading && !error && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Total Swaps</h3>
              <p className="text-3xl font-bold text-gray-900">{totalSwaps.toLocaleString()}</p>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Average per 15min</h3>
              <p className="text-3xl font-bold text-gray-900">{avgSwapsPerInterval}</p>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Peak Activity</h3>
              <p className="text-3xl font-bold text-gray-900">{maxSwapsInInterval} swaps</p>
            </div>
          </div>

          {/* Hot and Quiet Hours */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">🔥 Hot Hours (High Activity)</h3>
              {hotHours.length > 0 ? (
                <div className="space-y-2">
                  {hotHours.map((hour) => (
                    <div key={hour.timestamp} className="flex justify-between items-center py-2 px-3 bg-red-50 rounded-lg border border-red-100">
                      <span className="text-gray-900 font-medium">{hour.time}</span>
                      <span className="text-red-700 font-semibold">{hour.swaps} swaps</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-gray-500">No hot periods detected</p>
              )}
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">😴 Quiet Hours (Low Activity)</h3>
              {quietHours.length > 0 ? (
                <div className="space-y-2">
                  {quietHours.map((hour) => (
                    <div key={hour.timestamp} className="flex justify-between items-center py-2 px-3 bg-gray-50 rounded-lg border border-gray-100">
                      <span className="text-gray-900 font-medium">{hour.time}</span>
                      <span className="text-gray-600 font-semibold">{hour.swaps} swaps</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-gray-500">No quiet periods detected</p>
              )}
            </div>
          </div>

          {/* Chart */}
          {activityData.length > 0 ? (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Activity Timeline</h3>
              <div style={{ width: '100%', height: '400px' }}>
                <ResponsiveContainer>
                  <LineChart data={activityData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="time"
                      tick={{ fontSize: 12 }}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      label={{ value: 'Number of Swaps', angle: -90, position: 'insideLeft' }}
                    />
                    <Tooltip
                      labelFormatter={(label) => `Time: ${label}`}
                      formatter={(value: number, name) => {
                        const isHot = value > avgSwapsPerInterval * 1.5
                        const isQuiet = value < avgSwapsPerInterval * 0.5
                        let status = ''
                        if (isHot) status = ' 🔥 HOT'
                        else if (isQuiet) status = ' 😴 QUIET'
                        return [value + status, 'Swaps']
                      }}
                    />
                    {/* Average line reference */}
                    <ReferenceLine
                      y={avgSwapsPerInterval}
                      stroke="#9ca3af"
                      strokeDasharray="5 5"
                      label={{ value: "Average", position: "topRight" }}
                    />
                    {/* Hot threshold line */}
                    <ReferenceLine
                      y={avgSwapsPerInterval * 1.5}
                      stroke="#ef4444"
                      strokeDasharray="3 3"
                      label={{ value: "Hot Zone", position: "topRight" }}
                    />
                    <Line
                      type="monotone"
                      dataKey="swaps"
                      stroke="#2563eb"
                      strokeWidth={2}
                      dot={(props: any) => {
                        const { cx, cy, payload } = props
                        const isHot = payload.swaps > avgSwapsPerInterval * 1.5
                        const isQuiet = payload.swaps < avgSwapsPerInterval * 0.5
                        let fill = '#2563eb'
                        if (isHot) fill = '#ef4444' // Red for hot
                        else if (isQuiet) fill = '#6b7280' // Gray for quiet
                        return <circle key={payload.timestamp} cx={cx} cy={cy} r={3} fill={fill} strokeWidth={2} stroke={fill} />
                      }}
                      activeDot={{ r: 5, stroke: '#2563eb', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
              <p className="text-gray-600">No activity data available for the last 24 hours</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}