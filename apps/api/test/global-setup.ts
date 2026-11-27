import { execSync } from 'child_process';
import net from 'net';
import path from 'path';
import { Client } from 'pg';

const databaseUrl = 'postgresql://eclinic:eclinic@localhost:5432/eclinic_test';
const adminUrl = 'postgresql://eclinic:eclinic@localhost:5432/eclinic';

function waitForPort(port: number, host = '127.0.0.1'): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(port, host);
      socket.once('connect', () => {
        socket.end();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started > 45000) {
          reject(new Error(`Timed out waiting for ${host}:${port}`));
          return;
        }
        setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

module.exports = async function globalSetup() {
  process.env.DATABASE_URL = databaseUrl;
  await waitForPort(5432);

  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'eclinic_test'");
  if (existing.rowCount === 0) {
    await admin.query('CREATE DATABASE eclinic_test');
  }
  await admin.end();

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
};
