import { railwayClient } from '../src/lib/database-clients'
import fs from 'fs'
import path from 'path'

async function createWhaleStatsTable() {
  try {
    console.log('📊 Creating whale_stats table...')

    const sql = fs.readFileSync(
      path.join(__dirname, '..', 'create-whale-stats-table.sql'),
      'utf-8'
    )

    await railwayClient.query(sql)

    console.log('✅ Successfully created whale_stats table!')
    process.exit(0)
  } catch (error) {
    console.error('❌ Error creating table:', error)
    process.exit(1)
  }
}

createWhaleStatsTable()
