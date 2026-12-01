/** Database pool and startup schema initializer for the chat API. */
import 'dotenv/config';
import pg from 'pg';
import { readFile } from 'node:fs/promises';

const { Pool } = pg;
/** Shared PostgreSQL connection pool used by API services. */
export const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://vakar:vakar@localhost:5432/vakar' });

/** Applies the idempotent SQL schema before the HTTP server begins accepting requests. @returns {Promise<void>} */
export async function initializeDatabase() {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  let lastError;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try { await pool.query(schema); return; }
    catch (error) { lastError = error; await new Promise((resolve) => setTimeout(resolve, 1000)); }
  }
  throw lastError;
}
