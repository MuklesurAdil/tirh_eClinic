import net from 'net';
import { spawn } from 'child_process';

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1000);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

const postgresUp = await portOpen(5432);
if (postgresUp) {
  console.log('Postgres is already listening.');
  process.exit(0);
}

console.log('Starting Postgres with Docker Compose.');
const child = spawn('docker', ['compose', 'up', '-d', 'postgres'], { stdio: 'inherit' });
const timer = setTimeout(() => {
  child.kill('SIGTERM');
  console.error('Docker did not finish starting Postgres within 90 seconds.');
  process.exit(1);
}, 90000);
child.on('exit', (code) => {
  clearTimeout(timer);
  process.exit(code ?? 1);
});
