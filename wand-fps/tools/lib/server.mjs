// Build (vite) into a private temp dir and serve it on a random port.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { PROJECT_DIR, mkdirp } from './env.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };

export function build({ quiet = true } = {}) {
  const out = path.join(PROJECT_DIR, '.tmp', `build-${process.pid}-${Date.now()}`);
  mkdirp(path.dirname(out));
  const cmd = `npx vite build --outDir "${out}" --emptyOutDir --logLevel ${quiet ? 'error' : 'info'}`;
  // Vite allows one build per checkout at a time. A build takes ~1 s, so when another tool
  // of this checkout is building, wait for its turn instead of failing.
  for (let k = 0; ; k++) {
    try { execSync(cmd, { cwd: PROJECT_DIR, stdio: quiet ? 'pipe' : 'inherit' }); return out; } catch (e) {
      const msg = String(e.stderr || '');
      if (!/Found another Vite build process/.test(msg) || k >= 120) { if (msg) throw new Error(`vite build failed\n${msg}`); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400 + (process.pid % 9) * 40);
    }
  }
}

export function serve(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      let p = path.join(root, decodeURIComponent(u.pathname));
      if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      fs.readFile(p, (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ url: `http://127.0.0.1:${port}/`, close: () => new Promise((r) => server.close(r)), root });
    });
  });
}

/** Build + serve; returns {url, close()} and removes the build dir on close. */
export async function buildAndServe(opts = {}) {
  const dir = opts.dist || build(opts);
  const s = await serve(dir);
  return { url: s.url, close: async () => { await s.close(); if (!opts.dist) fs.rmSync(dir, { recursive: true, force: true }); } };
}
