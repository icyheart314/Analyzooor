const { spawn } = require('child_process');

console.log('🚀 Starting Analyzooor services...');

// Start Next.js production server
console.log('📦 Starting Next.js server...');
const web = spawn('node', ['node_modules/next/dist/bin/next', 'start'], {
  stdio: 'inherit',
  env: process.env
});

// Start background worker
console.log('🤖 Starting background data collector...');
const worker = spawn('node', ['scripts/worker.js'], {
  stdio: 'inherit',
  env: process.env
});

// Start whale profits cron (refreshes cache every 5 mins)
console.log('🏆 Starting whale profits cache refresher...');
const whaleProfitsCron = spawn('node', ['scripts/top-whale-profits-cron.js'], {
  stdio: 'inherit',
  env: process.env
});

// Handle process termination
process.on('SIGTERM', () => {
  console.log('⚠️  SIGTERM received, shutting down all services...');
  web.kill('SIGTERM');
  worker.kill('SIGTERM');
  whaleProfitsCron.kill('SIGTERM');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('⚠️  SIGINT received, shutting down all services...');
  web.kill('SIGINT');
  worker.kill('SIGINT');
  whaleProfitsCron.kill('SIGINT');
  process.exit(0);
});

// Handle child process exits
web.on('exit', (code) => {
  console.error(`❌ Next.js server exited with code ${code}`);
  worker.kill();
  whaleProfitsCron.kill();
  process.exit(code || 1);
});

worker.on('exit', (code) => {
  console.error(`❌ Worker exited with code ${code}`);
  web.kill();
  whaleProfitsCron.kill();
  process.exit(code || 1);
});

whaleProfitsCron.on('exit', (code) => {
  console.error(`❌ Whale Profits Cron exited with code ${code}`);
  web.kill();
  worker.kill();
  process.exit(code || 1);
});

console.log('✅ All services started successfully');
