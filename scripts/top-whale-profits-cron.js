require('dotenv').config();

const PORT = process.env.PORT || 3000;
const WHALE_PROFITS_API_URL = `http://localhost:${PORT}/api/top-whale-profits`;
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 minutes - cache never expires, just gets refreshed
const INITIAL_DELAY = 15000; // Wait 15 seconds for Next.js to be ready

console.log(`🏆 Top Whale Profits Cron started - will refresh cache every 5 minutes`);
console.log(`   API URL: ${WHALE_PROFITS_API_URL}`);

async function refreshCache() {
  try {
    const startTime = Date.now();
    console.log(`[${new Date().toISOString()}] 🔄 Refreshing whale profits cache...`);

    const response = await fetch(WHALE_PROFITS_API_URL);
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    if (response.ok) {
      const data = await response.json();
      console.log(`[${new Date().toISOString()}] ✅ Cache refreshed (${duration}s) - ${data.length} results`);
    } else {
      console.error(`[${new Date().toISOString()}] ❌ Failed to refresh cache: ${response.status}`);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}] ❌ Error refreshing cache:`, error.message);
  }
}

// Wait for Next.js to be ready, then start refreshing
console.log(`   Waiting ${INITIAL_DELAY/1000}s for Next.js to be ready...`);
setTimeout(() => {
  console.log(`   Starting cache refresh cycle`);
  refreshCache(); // Initial refresh
  setInterval(refreshCache, REFRESH_INTERVAL); // Schedule regular refreshes
}, INITIAL_DELAY);
