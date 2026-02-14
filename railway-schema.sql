-- Whale Tracker Railway PostgreSQL Database Schema
-- Run this in Railway PostgreSQL to create the required tables

CREATE TABLE swaps (
    id BIGSERIAL PRIMARY KEY,
    swap_id TEXT UNIQUE NOT NULL,
    timestamp BIGINT NOT NULL,
    fee_payer TEXT NOT NULL,
    source TEXT NOT NULL,
    signature TEXT NOT NULL,
    description TEXT,
    whale_asset TEXT,
    whale_symbol TEXT,
    input_token_mint TEXT,
    input_token_amount DECIMAL,
    input_token_symbol TEXT,
    output_token_mint TEXT,
    output_token_amount DECIMAL,
    output_token_symbol TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX idx_swaps_timestamp ON swaps(timestamp);
CREATE INDEX idx_swaps_input_token ON swaps(input_token_mint);
CREATE INDEX idx_swaps_output_token ON swaps(output_token_mint);
CREATE INDEX idx_swaps_created_at ON swaps(created_at);

-- Telegram Bot User Tables
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    telegram_id BIGINT UNIQUE NOT NULL,
    username TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE user_filters (
    id SERIAL PRIMARY KEY,
    telegram_id BIGINT NOT NULL,
    filter_type TEXT NOT NULL,
    filter_value TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    FOREIGN KEY (telegram_id) REFERENCES users (telegram_id)
);

-- Create indexes for telegram bot tables
CREATE INDEX idx_users_telegram_id ON users(telegram_id);
CREATE INDEX idx_user_filters_telegram_id ON user_filters(telegram_id);
CREATE INDEX idx_user_filters_type ON user_filters(filter_type);

-- First Token Mention Tracking Table
CREATE TABLE unique_tokens (
    id SERIAL PRIMARY KEY,
    token_mint TEXT UNIQUE NOT NULL,
    first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    token_symbol TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for fast token lookups
CREATE INDEX idx_unique_tokens_mint ON unique_tokens(token_mint);