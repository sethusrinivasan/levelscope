const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const TSX_LOADER = path.join(REPO_ROOT, 'scripts/node_modules/tsx/dist/loader.mjs');
const PORT = 18891;
const BASE = `http://127.0.0.1:${PORT}`;

function rawGet(rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: PORT, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/healthz`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('local-server.ts did not start in time');
}

async function testLocalServer() {
  const child = spawn(
    process.execPath,
    ['--import', TSX_LOADER, 'scripts/src/local-server.ts', '--port', String(PORT), '--host', '127.0.0.1'],
    { cwd: REPO_ROOT, stdio: 'pipe' },
  );
  try {
    await waitForServer();

    // GET & HEAD /api/healthz
    const hz = await fetch(`${BASE}/api/healthz`);
    assert.equal(hz.status, 200);
    assert.deepEqual(await hz.json(), { status: 'ok' });

    const hzHead = await fetch(`${BASE}/api/healthz`, { method: 'HEAD' });
    assert.equal(hzHead.status, 200);
    assert.equal(hzHead.headers.get('content-type'), 'application/json');
    assert.equal(await hzHead.text(), '');

    // Disallowed method => 405
    const del = await fetch(`${BASE}/api/healthz`, { method: 'DELETE' });
    assert.equal(del.status, 405);

    // Path traversal must never escape DIST_DIR
    const trav = await rawGet('/%2e%2e/%2e%2e/package.json');
    assert(!trav.body.includes('"packageManager"'), 'Path traversal must never serve package.json');

    // /api/feedback unconsented (400) & consented dry-run (200)
    const noConsent = await fetch(`${BASE}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, consent: { explicitUserConsent: false }, events: [] }),
    });
    assert.equal(noConsent.status, 400);

    const okFb = await fetch(`${BASE}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemaVersion: 1,
        app: { name: 'LevelScope', version: '1.0.0', buildNumber: '46', deployedAt: '2026-12-26T16:26:00Z' },
        environment: { platform: 'web', viewport: '390x844', currentPath: '/feedback' },
        consent: { explicitUserConsent: true },
        userFeedback: { category: 'bug', message: 'test test@example.com' },
        events: [],
      }),
    });
    assert.equal(okFb.status, 200);
    const fbJson = await okFb.json();
    assert.equal(fbJson.mode, 'analyzed_only');
    assert(!fbJson.classification.issueBody.includes('test@example.com'));

    // Static routes (verified when dist/ has been built; CI runs tests before build:web)
    const hasDist = fs.existsSync(path.join(REPO_ROOT, 'artifacts/levelscope/dist/index.html'));
    if (hasDist) {
      const idx = await fetch(`${BASE}/`);
      assert.equal(idx.status, 200);
      const fbPage = await fetch(`${BASE}/feedback`);
      assert.equal(fbPage.status, 200);
    }
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
  }
}

async function testAwsLambdaAdapter() {
  // Run aws/lambda.ts directly in pure Node 22 (zero Docker / zero LocalStack).
  const script = `
    import assert from 'node:assert/strict';
    import { handler } from './aws/lambda.ts';

    const hz = await handler({ rawPath: '/api/healthz', requestContext: { http: { method: 'GET' } } });
    assert.equal(hz.statusCode, 200);
    assert.deepEqual(JSON.parse(hz.body), { status: 'ok' });

    const hzHead = await handler({ rawPath: '/api/healthz', requestContext: { http: { method: 'HEAD' } } });
    assert.equal(hzHead.statusCode, 200);
    assert.equal(hzHead.body, '');

    const opt = await handler({ rawPath: '/api/stocks/AAPL/analysis', requestContext: { http: { method: 'OPTIONS' } } });
    assert.equal(opt.statusCode, 204);
    assert(opt.headers['access-control-allow-headers']?.includes('X-Trace-Id'));

    const badMethod = await handler({ rawPath: '/api/healthz', requestContext: { http: { method: 'DELETE' } } });
    assert.equal(badMethod.statusCode, 405);

    const notFound = await handler({ rawPath: '/api/unknown', requestContext: { http: { method: 'GET' } } });
    assert.equal(notFound.statusCode, 404);

    const fbNoConsent = await handler({
      rawPath: '/api/feedback',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, consent: { explicitUserConsent: false }, events: [] }),
      requestContext: { http: { method: 'POST' } },
    });
    assert.equal(fbNoConsent.statusCode, 400);

    const fbOk = await handler({
      rawPath: '/api/feedback',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schemaVersion: 1,
        app: { name: 'LevelScope', version: '1.0.0', buildNumber: '46', deployedAt: '2026-12-26T16:26:00Z' },
        environment: { platform: 'web', viewport: '390x844', currentPath: '/' },
        consent: { explicitUserConsent: true },
        userFeedback: { category: 'idea', message: 'lambda test' },
        events: [],
      }),
      requestContext: { http: { method: 'POST' } },
    });
    assert.equal(fbOk.statusCode, 200);
    assert.equal(JSON.parse(fbOk.body).mode, 'analyzed_only');

    // /api/profile fails closed (503) when unconfigured & handles OPTIONS (204)
    const profOpt = await handler({ rawPath: '/api/profile', requestContext: { http: { method: 'OPTIONS' } } });
    assert.equal(profOpt.statusCode, 204);
    const profUncfg = await handler({ rawPath: '/api/profile', requestContext: { http: { method: 'GET' } } });
    assert.equal(profUncfg.statusCode, 503);

    // Local AWS emulator (zero LocalStack / zero Docker) wraps exact same Lambda HTTP API v2 handler
    const { createAwsEmulatorServer, createLocalDynamoProfileStore } = await import('./aws/emulator.ts');
    const emu = createAwsEmulatorServer({ profileStore: createLocalDynamoProfileStore(), environment: 'test' });
    await new Promise((resolve) => emu.listen(0, '127.0.0.1', resolve));
    const addr = emu.address();
    try {
      const emuHz = await fetch('http://127.0.0.1:' + addr.port + '/api/healthz');
      assert.equal(emuHz.status, 200);
      assert(emuHz.headers.get('x-aws-emulator')?.includes('http-api-v2+lambda-arm64+dynamodb'));
      assert.deepEqual(await emuHz.json(), { status: 'ok' });
      const emuProf = await fetch('http://127.0.0.1:' + addr.port + '/api/profile');
      assert.equal(emuProf.status, 503);
    } finally {
      await new Promise((resolve) => emu.close(resolve));
    }
  `;
  const res = spawn(process.execPath, ['--import', TSX_LOADER, '--input-type=module', '-e', script], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  const code = await new Promise((r) => res.once('exit', r));
  assert.equal(code, 0, 'AWS Lambda adapter test failed');

  // Verify frugal template.yaml services, required resource tags, and zero LocalStack dependency
  const tpl = fs.readFileSync(path.join(REPO_ROOT, 'template.yaml'), 'utf8');
  for (const req of [
    'arm64',
    'nodejs22.x',
    'PAY_PER_REQUEST',
    'PriceClass_100',
    'RetentionInDays: 14',
    'ThrottlingRateLimit:',
    'OriginAccessControl',
    'ResponseHeadersPolicy',
    'AWS::Budgets::Budget',
    'Project: LevelScope',
    'Key: Project',
    'Key: Environment',
    'Key: ManagedBy',
    'Key: Owner',
    'Key: CostCenter',
  ]) {
    assert(tpl.includes(req), `template.yaml missing frugal/tag requirement: ${req}`);
  }
  assert(!/localstack/i.test(tpl), 'template.yaml must not rely on LocalStack');
  const emuSrc = fs.readFileSync(path.join(REPO_ROOT, 'aws/emulator.ts'), 'utf8');
  assert(!/localstack/i.test(emuSrc.replace(/zero LocalStack/gi, '')), 'aws/emulator.ts must not rely on LocalStack');
}

(async () => {
  await testLocalServer();
  await testAwsLambdaAdapter();
  console.log('PASS: local-server (GET/HEAD/405/path traversal/feedback/static routes) and AWS Lambda HTTP API v2 adapter (zero LocalStack).');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
