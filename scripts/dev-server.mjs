import http from 'node:http';
import { spawn } from 'node:child_process';

// 1. Spawn wrangler pages dev on port 8788
console.log('Starting Cloudflare Pages local emulator on port 8788...');
const wrangler = spawn('npx', ['wrangler', 'pages', 'dev', 'artifacts/levelscope/dist', '--port', '8788', '--ip', '0.0.0.0'], {
  stdio: 'inherit',
  env: process.env,
});

wrangler.on('error', (err) => {
  console.error('Wrangler error:', err);
});

// Helper to create proxy to port 8788
function createProxy(listenPort) {
  const server = http.createServer((req, res) => {
    const options = {
      hostname: '127.0.0.1',
      port: 8788,
      path: req.url,
      method: req.method,
      headers: req.headers,
    };

    const proxyReq = http.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    });

    proxyReq.on('error', () => {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end('Wrangler server starting up on port 8788, please refresh in a moment.');
    });

    req.pipe(proxyReq, { end: true });
  });

  server.listen(listenPort, '0.0.0.0', () => {
    console.log(`Port forwarder listening on http://0.0.0.0:${listenPort} -> http://127.0.0.1:8788`);
  });

  server.on('error', (err) => {
    console.log(`Port ${listenPort} could not be bound (may already be in use):`, err.message);
  });
}

// Wait 2 seconds for wrangler to start, then bind 8081 and 5000
setTimeout(() => {
  createProxy(8081);
  createProxy(5000);
  createProxy(3000);
}, 2000);
