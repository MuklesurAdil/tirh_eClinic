import { spawnSync } from 'child_process';
import { resolve } from 'path';
import { config } from 'dotenv';

config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), 'apps/api/.env') });

const file = process.argv[2];
const databaseUrl = process.env.DATABASE_URL;
if (!file || !databaseUrl) {
  console.error('Usage: CONFIRM_RESTORE=yes node scripts/restore.mjs backups/eclinic-....dump');
  process.exit(1);
}
if (process.env.CONFIRM_RESTORE !== 'yes') {
  console.error('Refusing to restore. Set CONFIRM_RESTORE=yes. This replaces objects in DATABASE_URL.');
  process.exit(1);
}

const dump = spawnSync('pg_restore', ['--version'], { encoding: 'utf8' });
if (dump.error || dump.status !== 0) {
  console.error('pg_restore was not found. Install the PostgreSQL client tools, then run this again.');
  process.exit(1);
}

const result = spawnSync(
  'pg_restore',
  ['--dbname', databaseUrl, '--clean', '--if-exists', '--no-owner', '--no-privileges', resolve(file)],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
