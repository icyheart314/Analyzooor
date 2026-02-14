// Helper function to get token symbol from database data
// All symbols are now correctly stored in the database via heliusSwapsServer's DexScreener fallback
export const getTokenSymbol = (mint: string, fallbackSymbol?: string): string => {
  return fallbackSymbol || 'Unknown'
}