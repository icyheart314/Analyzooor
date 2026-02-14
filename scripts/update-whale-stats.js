// NOTE: This script is no longer used as a standalone scheduled script.
// Whale stats updates are now triggered by cron-job.org calling:
// /api/populate-whale-stats?incremental=true&batchSize=10&delay=1000
//
// This file is kept for reference and manual testing only.
// To manually trigger whale stats update, run: node scripts/update-whale-stats.js

const baseUrl = process.env.RAILWAY_PUBLIC_DOMAIN
  ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
  : 'https://whaleooor-playground-prod.up.railway.app';

async function updateWhaleStats() {
  try {
    console.log('🕐 Starting whale stats update...');
    console.log(`   🌐 Target: ${baseUrl}/api/populate-whale-stats`);

    const response = await fetch(
      `${baseUrl}/api/populate-whale-stats?incremental=true&batchSize=10&delay=1000`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error('❌ Whale stats update failed:', result);
      process.exit(1);
    }

    console.log('✅ Whale stats update completed successfully:');
    console.log(`   📊 Result:`, result);
    console.log(`   🕐 Time: ${new Date().toISOString()}`);

  } catch (error) {
    console.error('❌ Whale stats update error:', error);
    process.exit(1);
  }
}

// Only run once if executed directly (for manual testing)
if (require.main === module) {
  updateWhaleStats();
}
