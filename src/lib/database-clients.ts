import { Pool } from 'pg'

// Railway PostgreSQL client - our primary database
// Railway provides DATABASE_URL or individual variables
const connectionString = process.env.DATABASE_URL ||
  `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT || 5432}/${process.env.POSTGRES_DB}`

export const railwayClient = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  }
})

// Export the Railway client as the main database client
export const dbClient = railwayClient