// Starts throwaway Redis and MongoDB containers on free ports, runs every test
// against them, then removes the containers, whether the tests pass or not.
import { spawnSync } from 'node:child_process';

const project = `nescord-test-${process.pid}`;
const compose = ['compose', '-p', project, '-f', 'docker-compose.test.yml'];
const docker = (...args) =>
  spawnSync('docker', [...compose, ...args], { encoding: 'utf8' });
const hostPort = (service, port) =>
  docker('port', service, String(port)).stdout.trim().split(':').pop();
let status = 1;

try {
  const up = docker('up', '-d', '--wait');

  if (up.status !== 0) {
    console.error(
      up.stderr || 'Could not start the test containers. Is Docker running?',
    );
  } else {
    const env = {
      ...process.env,
      REDIS_URL: `redis://127.0.0.1:${hostPort('redis', 6379)}`,
      MONGO_URL: `mongodb://127.0.0.1:${hostPort('mongo', 27017)}`,
    };

    console.log(`Redis ${env.REDIS_URL}, MongoDB ${env.MONGO_URL}`);
    status = spawnSync('npm', ['test'], { stdio: 'inherit', env }).status ?? 1;
  }
} finally {
  docker('down', '-v', '--remove-orphans');
}

process.exit(status);
