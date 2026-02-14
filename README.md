# Whale Analyzooor

A comprehensive whale data gathering and analysis tool built for the Solana ecosystem. Track whale movements, analyze token flows, and get real-time alerts on whale activities.

**Live Demo:** https://whaleooor-playground-prod.up.railway.app

## 🐋 What is Whale Analyzooor?

Whale Analyzooor extends [Whaleooor by Pepo](https://app.pepo.fun/whaleooor) with additional tools to gather, store, and analyze whale transaction data on Solana. We built this to solve key limitations:

- **Real-time data without storage** → We store all whale transactions in a database
- **No historical analysis** → We enable filtering and analysis of historical whale behavior
- **Raw data without insights** → We process data into actionable market intelligence

## 🚀 Features

### 1. **Token Flow Rankings**
- Track real-time whale token movements and flow analysis
- Net inflow/outflow calculations across multiple timeframes (10M, 1H, 1D, 3D, 1W)
- See which tokens whales are accumulating vs distributing
- Filter by market cap, sort by volume/swaps/whales

### 2. **Database Viewer**
- 1M+ whale transactions stored and searchable
- Filter by token, wallet, timestamp, transaction size, DEX source
- Analyze historical whale behavior and identify patterns over time

### 3. **Whale Activity (24h)**
- Monitor all whale trading activity over the past 24 hours
- Real-time updates as new whale transactions occur

### 4. **Telegram Ping Bot**
- Get whale alerts directly on Telegram based on your custom filters
- **Three alert modes:**
  - **All Tokens:** Get alerts for all whale transactions (with token blacklist)
  - **Token Filter:** Only get alerts for whitelisted tokens
  - **First Mention Only:** Get alerted when whales trade a token for the FIRST time (most popular!)
- Set minimum purchase amounts, max market cap filters, track specific whale addresses
- **[View Telegram Bot Repository](https://github.com/pepo-fun/whale-analyzooor-telegram)**

## 🏗️ Architecture

**Main Web Application** (this repo)
- Next.js 15 with App Router
- Railway PostgreSQL for data storage
- Background worker collects data every 20 seconds
- Recharts for data visualization

**Telegram Bot** ([whale-analyzooor-telegram](https://github.com/pepo-fun/whale-analyzooor-telegram))
- Grammy bot framework
- Railway PostgreSQL for user filters
- Runs every 10 seconds checking for new whale activities

## 🛠️ Tech Stack

- **Frontend:** Next.js 15, React 19, TailwindCSS 4
- **Backend:** Next.js API Routes, Node.js
- **Database:** PostgreSQL (Railway)
- **Deployment:** Railway
- **Data Source:** Whaleooor API by Pepo

## 📦 Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL database (Railway recommended)
- Whaleooor API access

### Installation

1. Clone the repository
```bash
git clone https://github.com/pepo-fun/analyzooor-playground.git
cd analyzooor-playground
```

2. Install dependencies
```bash
npm install
```

3. Set up environment variables
```bash
cp .env.example .env
```

Edit `.env` with your credentials:
```env
DATABASE_URL=postgresql://user:password@host:port/database
NEXT_PUBLIC_WHALEOOOR_API_URL=https://app.pepo.fun/whaleooor
WHALEOOOR_API_KEY=your_api_key_here
```

4. Set up the database
```bash
# Run the schema setup (see railway-schema.sql)
psql $DATABASE_URL < railway-schema.sql
```

5. Build and start
```bash
npm run build
npm start
```

The app will start on `http://localhost:3000` with both the web server and background worker running.

## 🔗 Related Repositories

- **[Telegram Bot Repository](https://github.com/pepo-fun/whale-analyzooor-telegram)** - Get whale alerts on Telegram

## 📊 Database Schema

- `swaps` - All whale transaction records
- `unique_tokens` - Track first mentions of tokens by whales
- `users` - Telegram bot users
- `user_filters` - User-specific alert filters

See `railway-schema.sql` for full schema.

## 🤝 Contributing

This project was built for a hackathon. Contributions, issues, and feature requests are welcome!

## 📝 License

This project is open source and available under the MIT License.

## 🙏 Credits

Built by the Pepo team extending [Whaleooor](https://app.pepo.fun/whaleooor) functionality.

---

**Built with ❤️ for the Solana ecosystem**
