import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '..', 'migrations');

async function main() {
  await pool.query(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, ran_at timestamptz DEFAULT now())`);
  const done = new Set((await pool.query('SELECT name FROM _migrations')).rows.map((r) => r.name));
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    console.log(`[migrate] ${file}`);
    await pool.query(fs.readFileSync(path.join(dir, file), 'utf8'));
    await pool.query('INSERT INTO _migrations(name) VALUES ($1)', [file]);
  }
  console.log('[migrate] ok');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
