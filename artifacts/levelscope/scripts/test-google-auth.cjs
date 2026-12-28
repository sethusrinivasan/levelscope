const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadFromRoot(relFromRoot, dependencies = {}, extraGlobals = {}) {
  const fullPath = path.resolve(__dirname, '../../..', relFromRoot);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(transpiled, {
    module,
    exports: module.exports,
    URL, Request, Response, Headers, AbortSignal, Date, Math, JSON, Map, Set, Array, Object, Number, String, Boolean, Error, Promise,
    crypto: globalThis.crypto,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    ...extraGlobals,
    require: (name) => {
      assert(name in dependencies, `Unexpected dependency in ${relFromRoot}: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}

function toBase64Url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signJwt(privateKey, header, payload) {
  const h = toBase64Url(Buffer.from(JSON.stringify(header)));
  const p = toBase64Url(Buffer.from(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${toBase64Url(new Uint8Array(sig))}`;
}

function makeFakeD1() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...values) { args = values; return stmt; },
        async first() {
          if (sql.includes('SELECT')) return rows.get(args[0]) ?? null;
          return null;
        },
        async run() {
          if (sql.includes('INSERT INTO user_profiles')) {
            rows.set(args[0], { watchlist_json: args[1], preferences_json: args[2], updated_at: args[3] });
          } else if (sql.includes('DELETE FROM user_profiles')) {
            rows.delete(args[0]);
          }
          return { success: true };
        },
      };
      return stmt;
    },
  };
}

async function run() {
  const stockAnalysis = loadFromRoot('lib/stock-core/src/stock-analysis.ts');
  const marketQuote = loadFromRoot('lib/stock-core/src/market-quote.ts');
  const stockService = loadFromRoot('lib/stock-core/src/stock-service.ts', {
    './stock-analysis': stockAnalysis,
    './market-quote': marketQuote,
  });
  const googleAuth = loadFromRoot('lib/stock-core/src/google-auth.ts', {
    './stock-service': stockService,
  });

  // Generate real RS256 keypair to test full Web Crypto signature verification
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'test-kid-1', use: 'sig', alg: 'RS256' };
  const clientId = '12345.apps.googleusercontent.com';
  const nowSec = Math.floor(Date.now() / 1000);

  const validToken = await signJwt(
    kp.privateKey,
    { alg: 'RS256', kid: 'test-kid-1', typ: 'JWT' },
    { iss: 'https://accounts.google.com', aud: clientId, sub: 'google-sub-alice', exp: nowSec + 3600, nbf: nowSec - 10, email_verified: true },
  );
  const verified = await googleAuth.verifyGoogleIdToken(validToken, clientId, { nowSec, keysOverride: [publicJwk] });
  assert.equal(verified.sub, 'google-sub-alice');

  // Reject wrong audience, expired, unverified email, tampered payload
  const badAud = await signJwt(kp.privateKey, { alg: 'RS256', kid: 'test-kid-1' }, { iss: 'https://accounts.google.com', aud: 'wrong', sub: 's', exp: nowSec + 60, email_verified: true });
  await assert.rejects(() => googleAuth.verifyGoogleIdToken(badAud, clientId, { nowSec, keysOverride: [publicJwk] }), /audience/i);

  const expired = await signJwt(kp.privateKey, { alg: 'RS256', kid: 'test-kid-1' }, { iss: 'https://accounts.google.com', aud: clientId, sub: 's', exp: nowSec - 10, email_verified: true });
  await assert.rejects(() => googleAuth.verifyGoogleIdToken(expired, clientId, { nowSec, keysOverride: [publicJwk] }), /expired/i);

  const unverified = await signJwt(kp.privateKey, { alg: 'RS256', kid: 'test-kid-1' }, { iss: 'https://accounts.google.com', aud: clientId, sub: 's', exp: nowSec + 60, email_verified: false });
  await assert.rejects(() => googleAuth.verifyGoogleIdToken(unverified, clientId, { nowSec, keysOverride: [publicJwk] }), /verified/i);

  const [h, p, s] = validToken.split('.');
  const tamperedPayload = toBase64Url(Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: clientId, sub: 'google-sub-eve', exp: nowSec + 3600, email_verified: true })));
  await assert.rejects(() => googleAuth.verifyGoogleIdToken(`${h}.${tamperedPayload}.${s}`, clientId, { nowSec, keysOverride: [publicJwk] }), /signature/i);

  // Profile validation
  const clean = googleAuth.validateProfilePayload({ watchlist: ['aapl', 'AAPL', 'brk.b'], preferences: { showPosition: true, debugMode: 'ignored' } });
  assert.deepEqual([...clean.watchlist], ['AAPL', 'BRK.B']);
  assert.deepEqual({ ...clean.preferences }, { showPosition: true, debugMode: false });
  assert.throws(() => googleAuth.validateProfilePayload({ watchlist: ['../bad'] }), /Invalid ticker/);

  // Test functions/api/profile.ts with mocked fetch returning test JWKS & fake D1
  const db = makeFakeD1();
  const profileFn = loadFromRoot('functions/api/profile.ts', {
    '../../lib/stock-core/src/google-auth': {
      validateProfilePayload: googleAuth.validateProfilePayload,
      verifyGoogleIdToken: (t, cid) => googleAuth.verifyGoogleIdToken(t, cid, { nowSec, keysOverride: [publicJwk] }),
    },
  });

  // Fail closed (503) when unconfigured
  const uncfg = await profileFn.onRequestGet({ request: new Request('https://levelscope.pages.dev/api/profile') });
  assert.equal(uncfg.status, 503);

  const env = { GOOGLE_CLIENT_ID: clientId, USER_PROFILES_DB: db };
  // Missing auth => 401
  const noAuth = await profileFn.onRequestGet({ env, request: new Request('https://levelscope.pages.dev/api/profile') });
  assert.equal(noAuth.status, 401);

  // GET empty => exists: false
  const emptyGet = await profileFn.onRequestGet({
    env,
    request: new Request('https://levelscope.pages.dev/api/profile', { headers: { Authorization: `Bearer ${validToken}` } }),
  });
  assert.equal(emptyGet.status, 200);
  assert.equal(emptyGet.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await emptyGet.json()).exists, false);

  // PUT => saves strictly under google-sub-alice
  const putRes = await profileFn.onRequestPut({
    env,
    request: new Request('https://levelscope.pages.dev/api/profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${validToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ watchlist: ['pltr', 'nvda'], preferences: { showPosition: true, debugMode: true } }),
    }),
  });
  assert.equal(putRes.status, 200);
  assert(db.rows.has('google-sub-alice'));

  // Row isolation: Bob cannot see Alice's profile
  const bobToken = await signJwt(
    kp.privateKey,
    { alg: 'RS256', kid: 'test-kid-1' },
    { iss: 'https://accounts.google.com', aud: clientId, sub: 'google-sub-bob', exp: nowSec + 3600, email_verified: true },
  );
  const bobGet = await profileFn.onRequestGet({
    env,
    request: new Request('https://levelscope.pages.dev/api/profile', { headers: { Authorization: `Bearer ${bobToken}` } }),
  });
  assert.equal((await bobGet.json()).exists, false, 'Bob must never see Alice profile');

  // DELETE => removes Alice's row cleanly
  const delRes = await profileFn.onRequestDelete({
    env,
    request: new Request('https://levelscope.pages.dev/api/profile', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${validToken}` },
    }),
  });
  assert.equal(delRes.status, 200);
  assert.equal(db.rows.has('google-sub-alice'), false);

  // Verify first-page UI wiring & security invariants
  const indexSrc = fs.readFileSync(path.resolve(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
  assert(indexSrc.includes('<GoogleSignInButton />'), 'First page (Analyze) must render GoogleSignInButton');
  const rootLayoutSrc = fs.readFileSync(path.resolve(__dirname, '../app/_layout.tsx'), 'utf8');
  assert(rootLayoutSrc.indexOf('<GoogleAuthProvider>') > rootLayoutSrc.indexOf('<LaunchDisclaimer>'), 'GoogleAuthProvider must stay gated inside LaunchDisclaimer');
  const authCtxSrc = fs.readFileSync(path.resolve(__dirname, '../context/GoogleAuthContext.tsx'), 'utf8');
  const authCtxCode = authCtxSrc.replace(/\/\/.*$/gm, '');
  assert(!authCtxCode.includes('AsyncStorage') && !authCtxCode.includes('localStorage'), 'Google ID tokens must stay strictly in memory, never persisted');
  const headersSrc = fs.readFileSync(path.resolve(__dirname, '../public/_headers'), 'utf8');
  assert(headersSrc.includes('https://accounts.google.com/gsi/client'), 'CSP must allow Google Identity Services script');

  console.log('PASS: Google ID token RS256 verification (valid, bad aud, expired, unverified, tampered), /api/profile D1 CRUD + row isolation + 503 fail-closed, first-page Sign-In button wiring, in-memory token invariant, and CSP.');
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
