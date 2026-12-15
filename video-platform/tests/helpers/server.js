/**
 * Démarre une instance réelle du serveur pour les tests d'intégration.
 * Les variables d'environnement (Supabase, R2…) viennent du processus de test :
 *   node --env-file=.env.test --test tests/integration/
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

export async function startServer({ role = 'all', env = {}, port: fixedPort } = {}) {
  const port = fixedPort || await freePort();
  const base = `http://localhost:${port}`;
  const logs = [];
  const child = spawn(process.execPath, ['index.js', `--role=${role}`], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', PUBLIC_URL: base, ALLOWED_ORIGINS: base,
      LOG_LEVEL: process.env.TEST_LOG_LEVEL || 'warn', WORKER_POLL_MS: '500', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => logs.push(d.toString()));
  child.stderr.on('data', (d) => logs.push(d.toString()));
  const deadline = Date.now() + 20_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Le serveur s'est arrêté :\n${logs.join('')}`);
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) break;
    } catch { /* pas encore prêt */ }
    if (Date.now() > deadline) { child.kill('SIGKILL'); throw new Error(`Délai de démarrage dépassé :\n${logs.join('')}`); }
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    base, port, logs,
    async stop() {
      if (child.exitCode !== null) return;
      child.kill('SIGTERM');
      await new Promise((r) => { child.once('exit', r); setTimeout(() => { child.kill('SIGKILL'); r(); }, 15_000); });
    },
  };
}
