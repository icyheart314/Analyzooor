-- Create whale_stats table for caching all-time trading performance
CREATE TABLE IF NOT EXISTS whale_stats (
    id SERIAL PRIMARY KEY,
    wallet_address VARCHAR(255) UNIQUE NOT NULL,
    total_trades INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    win_rate DECIMAL(5, 2) NOT NULL DEFAULT 0,
    avg_win_percent DECIMAL(10, 2) NOT NULL DEFAULT 0,
    avg_loss_percent DECIMAL(10, 2) NOT NULL DEFAULT 0,
    best_trade_token VARCHAR(255),
    best_trade_percent DECIMAL(10, 2),
    worst_trade_token VARCHAR(255),
    worst_trade_percent DECIMAL(10, 2),
    last_swap_timestamp BIGINT,
    last_calculated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_whale_stats_wallet ON whale_stats(wallet_address);
CREATE INDEX IF NOT EXISTS idx_whale_stats_winrate ON whale_stats(win_rate);
CREATE INDEX IF NOT EXISTS idx_whale_stats_avg_win_percent ON whale_stats(avg_win_percent);
CREATE INDEX IF NOT EXISTS idx_whale_stats_last_swap ON whale_stats(last_swap_timestamp);
CREATE INDEX IF NOT EXISTS idx_whale_stats_last_calculated ON whale_stats(last_calculated_at);
