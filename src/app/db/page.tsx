import { prisma } from '@/lib/prisma'
import { DatabaseClient } from './client'

type SearchParams = Promise<{
  limit?: string
  offset?: string
  order?: string
  id?: string
  swapId?: string
  feePayer?: string
  source?: string
  whaleSymbol?: string
  inputTokenMint?: string
  inputTokenSymbol?: string
  outputTokenMint?: string
  outputTokenSymbol?: string
  signature?: string
  minTimestamp?: string
  maxTimestamp?: string
  minInputAmount?: string
  maxInputAmount?: string
  minOutputAmount?: string
  maxOutputAmount?: string
}>

export default async function DatabaseViewer({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams

  // Parse query parameters
  const limit = parseInt(params.limit || '100')
  const offset = parseInt(params.offset || '0')
  const order = (params.order || 'desc') as 'asc' | 'desc'

  // Build where clause
  const where: any = {}

  if (params.id) {
    where.id = BigInt(params.id)
  }

  if (params.swapId) {
    where.swapId = { contains: params.swapId, mode: 'insensitive' }
  }

  if (params.feePayer) {
    where.feePayer = { contains: params.feePayer, mode: 'insensitive' }
  }

  if (params.source) {
    where.source = { contains: params.source, mode: 'insensitive' }
  }

  if (params.whaleSymbol) {
    where.whaleSymbol = { contains: params.whaleSymbol, mode: 'insensitive' }
  }

  if (params.inputTokenMint) {
    where.inputTokenMint = params.inputTokenMint
  }

  if (params.inputTokenSymbol) {
    where.inputTokenSymbol = { contains: params.inputTokenSymbol, mode: 'insensitive' }
  }

  if (params.outputTokenMint) {
    where.outputTokenMint = params.outputTokenMint
  }

  if (params.outputTokenSymbol) {
    where.outputTokenSymbol = { contains: params.outputTokenSymbol, mode: 'insensitive' }
  }

  if (params.signature) {
    where.signature = { contains: params.signature, mode: 'insensitive' }
  }

  // Timestamp range filter
  if (params.minTimestamp || params.maxTimestamp) {
    where.timestamp = {}
    if (params.minTimestamp) where.timestamp.gte = BigInt(params.minTimestamp)
    if (params.maxTimestamp) where.timestamp.lte = BigInt(params.maxTimestamp)
  }

  // Input amount range filter
  if (params.minInputAmount || params.maxInputAmount) {
    where.inputTokenAmount = {}
    if (params.minInputAmount) where.inputTokenAmount.gte = parseFloat(params.minInputAmount)
    if (params.maxInputAmount) where.inputTokenAmount.lte = parseFloat(params.maxInputAmount)
  }

  // Output amount range filter
  if (params.minOutputAmount || params.maxOutputAmount) {
    where.outputTokenAmount = {}
    if (params.minOutputAmount) where.outputTokenAmount.gte = parseFloat(params.minOutputAmount)
    if (params.maxOutputAmount) where.outputTokenAmount.lte = parseFloat(params.maxOutputAmount)
  }

  // Fetch swaps with filters
  const [swaps, totalCount] = await Promise.all([
    prisma.swap.findMany({
      where,
      orderBy: { timestamp: order },
      take: Math.min(limit, 1000),
      skip: offset
    }),
    prisma.swap.count({ where })
  ])

  // Convert BigInt values to strings for JSON serialization
  const serializedSwaps = swaps.map(swap => ({
    id: swap.id.toString(),
    swapId: swap.swapId,
    timestamp: swap.timestamp.toString(),
    feePayer: swap.feePayer,
    source: swap.source,
    signature: swap.signature,
    inputTokenMint: swap.inputTokenMint,
    inputTokenSymbol: swap.inputTokenSymbol,
    inputTokenAmount: swap.inputTokenAmount?.toString() || '',
    outputTokenMint: swap.outputTokenMint,
    outputTokenSymbol: swap.outputTokenSymbol,
    outputTokenAmount: swap.outputTokenAmount?.toString() || '',
    whaleSymbol: swap.whaleSymbol
  }))

  const pagination = {
    total: totalCount,
    limit,
    offset,
    hasMore: offset + limit < totalCount
  }

  return <DatabaseClient initialSwaps={serializedSwaps} initialPagination={pagination} />
}
