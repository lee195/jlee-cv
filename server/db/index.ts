import { Pool } from '@neondatabase/serverless'
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless'
import { createError, useRuntimeConfig } from 'nuxt/server'
import * as schema from './schema'

export type ClubDatabase = NeonDatabase<typeof schema>

let cachedUrl: string | null = null
let cachedPool: Pool | null = null
let cachedDb: ClubDatabase | null = null

function resolveDatabaseUrl(): string {
  const config = useRuntimeConfig()
  const fromConfig = typeof config.databaseUrl === 'string' ? config.databaseUrl.trim() : ''
  const fromEnv = typeof process.env.DATABASE_URL === 'string' ? process.env.DATABASE_URL.trim() : ''
  return fromConfig || fromEnv
}

/**
 * Returns a Drizzle client backed by Neon's serverless WebSocket Pool,
 * enabling interactive Postgres transactions on Vercel serverless functions.
 */
export function getClubDb(): ClubDatabase | null {
  const connectionString = resolveDatabaseUrl()
  if (!connectionString) return null

  if (cachedDb && cachedUrl === connectionString) {
    return cachedDb
  }

  if (cachedPool) {
    void cachedPool.end().catch(() => {})
  }

  cachedPool = new Pool({ connectionString })
  cachedDb = drizzle({ client: cachedPool, schema })
  cachedUrl = connectionString
  return cachedDb
}

export function requireClubDb(): ClubDatabase {
  const db = getClubDb()
  if (!db) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Club database is not configured (missing DATABASE_URL)'
    })
  }
  return db
}
