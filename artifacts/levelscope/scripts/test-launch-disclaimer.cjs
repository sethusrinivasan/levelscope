const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let os, access, effects = [], cleanup, quitCalls = 0;
const handlers = [];
const child = { type: 'private-app-content', props: {} };
const moduleUnderTest = { exports: {} };
const code = fs.readFileSync(path.join(__dirname, '../components/LaunchDisclaimer.tsx'), 'utf8');
const react = {
  __esModule: true,
  default: {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  },
  useState: initial => {
    if (access === undefined) access = initial;
    return [access, value => { access = value; }];
  },
  useEffect: effect => effects.push(effect),
};
const dependencies = {
  react,
  'react-native': {
    View: 'view', Text: 'text', ScrollView: 'scroll', Pressable: 'button',
    StyleSheet: { hairlineWidth: 1 },
    Platform: { get OS() { return os; } },
    BackHandler: {
      exitApp: () => { quitCalls++; },
      addEventListener: (event, callback) => {
        assert.equal(event, 'hardwareBackPress');
        const handler = { callback, removed: false };
        handlers.push(handler);
        return { remove: () => { handler.removed = true; } };
      },
    },
  },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 20, bottom: 10, left: 0, right: 0 }) },
  '@/hooks/useColors': { useColors: () => ({}) },
  '@/components/ui': { Card: 'card', F: {} },
};
vm.runInNewContext(ts.transpileModule(code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, {
  module: moduleUnderTest, exports: moduleUnderTest.exports,
  require: name => {
    assert(name in dependencies, `Disclaimer must not access stock data or saved portfolio: ${name}`);
    return dependencies[name];
  },
});
const { LaunchDisclaimer } = moduleUnderTest.exports;
function render() {
  effects = [];
  const tree = LaunchDisclaimer({ children: child });
  cleanup?.();
  cleanup = undefined;
  for (const effect of effects) cleanup = effect();
  return tree;
}
function flatten(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(flatten);
  return [node, ...flatten(node.props?.children)];
}
function button(tree, id) {
  const target = flatten(tree).find(node => node.props?.testID === id);
  assert(target, `Missing ${id}`);
  return target.props.onPress;
}
for (os of ['web', 'ios', 'android']) {
  access = undefined; quitCalls = 0;
  let tree = render();
  assert(!flatten(tree).includes(child), 'No app access before consent');
  const notice = JSON.stringify(tree);
  for (const required of ['Yahoo Finance', 'own risk', 'Not financial advice', 'No warranties', 'Limitation of creator liability', 'cannot lawfully']) {
    assert(notice.includes(required), `Notice must disclose ${required}`);
  }
  button(tree, 'disclaimer-disagree')();
  tree = render();
  assert(!flatten(tree).includes(child), 'Declining must keep the app unmounted');
  assert.equal(quitCalls, os === 'android' ? 1 : 0, 'Native exit requested only on Android');
  assert(!flatten(tree).some(node => node.props?.testID === 'disclaimer-agree'), 'Review is required before accepting after decline');
  button(tree, 'disclaimer-review')();
  tree = render();
  assert(!flatten(tree).includes(child), 'Review alone must not accept the notice');
  button(tree, 'disclaimer-agree')();
  tree = render();
  assert(flatten(tree).includes(child), 'Explicit agreement opens the app');
  assert.equal(handlers.filter(handler => !handler.removed).length, 0, 'Remove consent-only Back handling after agreement');
  assert(flatten(render()).includes(child), 'Ordinary re-renders keep session consent');
  access = undefined;
  tree = render();
  assert(!flatten(tree).includes(child), 'A new launch requires agreement again');
  if (os === 'android') {
    assert.equal(handlers.findLast(handler => !handler.removed).callback(), true);
    assert.equal(access, 'declined', 'Hardware Back cannot bypass the gate');
  }
}
cleanup?.();

// Every data-loading provider and route remains a descendant of the gate,
// including direct Watchlist/Learn URLs. Checking ancestry catches accidental
// placement of the disclaimer as a cosmetic overlay over an already mounted app.
const layout = ts.createSourceFile('layout.tsx',
  fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const protectedTags = new Set(['AnalysisCache', 'AppProvider', 'RootLayoutNav']);
const found = new Set();
function visit(node, ancestors = []) {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
    const tag = (ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName).getText(layout);
    if (protectedTags.has(tag)) {
      assert(ancestors.includes('LaunchDisclaimer'), `${tag} must be gated before mounting`);
      found.add(tag);
    }
    ancestors = [...ancestors, tag];
  }
  ts.forEachChild(node, childNode => visit(childNode, ancestors));
}
visit(layout);
assert.equal(found.size, protectedTags.size);
console.log('PASS: explicit acceptance, refusal lockout, Android quit/Back, iPhone/web fallback, review, repeat launches, and gating of all stock/portfolio screens without changing saved data.');
