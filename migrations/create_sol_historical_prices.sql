-- Create table for storing SOL historical prices (collected every 1 minute)
CREATE TABLE IF NOT EXISTS sol_historical_prices (
  id SERIAL PRIMARY KEY,
  timestamp BIGINT NOT NULL UNIQUE, -- Unix timestamp in milliseconds
  price DECIMAL(20, 10) NOT NULL, -- SOL price in USD (e.g., 245.1234567890)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index on timestamp for fast lookups (most common query)
CREATE INDEX idx_sol_price_timestamp ON sol_historical_prices(timestamp DESC);

-- Index on created_at for cleanup queries
CREATE INDEX idx_sol_price_created_at ON sol_historical_prices(created_at);

-- Comment on table
COMMENT ON TABLE sol_historical_prices IS 'Historical SOL price data collected every 1 minute for accurate buy price calculations';
COMMENT ON COLUMN sol_historical_prices.timestamp IS 'Unix timestamp in milliseconds when price was recorded';
COMMENT ON COLUMN sol_historical_prices.price IS 'SOL price in USD at the timestamp';
