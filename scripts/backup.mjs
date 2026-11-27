import { spawnSync } from 'child_process';
import { mkdirSync } from 'fs';
import { resolve } from 'path';
import { config } from 'dotenv';

config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), 'apps/api/.env') });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const dump = spawnSync('pg_dump', ['--version'], { encoding: 'utf8' });
if (dump.error || dump.status !== 0) {
  console.error('pg_dump was not found. Install the PostgreSQL client tools, then run this again.');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const directory = resolve(process.cwd(), process.argv[2] || 'backups');
mkdirSync(directory, { recursive: true });
const file = resolve(directory, `eclinic-${stamp}.dump`);

const result = spawnSync('pg_dump', ['--dbname', databaseUrl, '--format', 'custom', '--no-owner', '--file', file], {
  stdio: 'inherit',
});
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Wrote ${file}`);
