const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let width = 400;
let os = 'web';
const effects = [], timings = [];
let stopped = 0;
const animation = () => ({ start() {}, stop() { stopped++; } });
const react = {
  __esModule: true,
  default: {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  },
  useMemo: fn => fn(),
  useState: () => [width, () => {}],
  useRef: value => ({ current: value }),
  useEffect: fn => effects.push(fn),
};
const native = {
  Text: 'text', View: 'view', Pressable: 'pressable',
  Platform: { get OS() { return os; } },
  StyleSheet: { absoluteFill: {}, hairlineWidth: 1 },
  Animated: {
    View: 'animated-view',
    Value: class { interpolate() { return 0; } },
    timing: (_, options) => { timings.push(options); return animation(); },
    sequence: animation,
    loop: animation,
  },
};
function load(file, dependencies) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React, esModuleInterop: true,
    },
  }).outputText, {
    module, exports: module.exports,
    require: name => {
      assert(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}
const shared = {
  react, 'react-native': native,
  '@/hooks/useColors': { useColors: () => ({}) },
};
const ui = load('components/ui.tsx', {
  ...shared,
  'expo-router': { Link: 'link' },
  '@expo/vector-icons': { Feather: 'icon' },
  'expo-haptics': { selectionAsync: async () => {} },
});
const { LevelChart } = load('components/LevelChart.tsx', {
  ...shared, '@/components/ui': ui,
  'react-native-svg': {
    __esModule: true, default: 'svg', Line: 'line', Rect: 'rect',
    Path: 'path', Text: 'svg-text',
  },
});
function flatten(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(flatten);
  return [node, ...flatten(node.props?.children)];
}
const selected = [];
const input = {
  candles: [{ date: '2026-11-25', open: 99, high: 102, low: 98, close: 101, volume: 100 }],
  levels: [99, 200, 101].map(price => ({
    price, low: price - .1, high: price + .1,
    kind: price < 100 ? 'support' : 'resistance', confluence: 2,
  })),
  range: '1M', selected: null, price: 100,
  onSelect: index => selected.push(index),
};
for (os of ['web', 'ios', 'android']) {
  const nodes = flatten(LevelChart(input));
  for (const svg of nodes.filter(node => node.type === 'svg')) {
    for (const node of flatten(svg)) {
      assert(!Object.keys(node.props).some(key => /^on[A-Z]/.test(key)),
        `SVG must not receive event handlers on ${os}`);
    }
  }
  const buttons = nodes.filter(node => node.type === 'pressable');
  assert.equal(buttons.length, 2, 'Only visible levels have hit targets');
  buttons.forEach(button => {
    assert.equal(button.props.accessibilityRole, 'button');
    assert.equal(button.props.style.width, 348);
    button.props.onPress();
  });
  assert.deepEqual(selected.splice(0), [0, 2], 'Preserve original level indices');
  for (const render of [() => ui.Pulse({ style: {} }), () => ui.FadeIn({ children: null })]) {
    timings.length = effects.length = 0;
    render();
    const cleanups = effects.map(effect => effect());
    assert(timings.length > 0);
    assert(timings.every(options => options.useNativeDriver === (os !== 'web')));
    const before = stopped;
    cleanups.forEach(cleanup => cleanup());
    assert(stopped > before, 'Stop animations when unmounted');
  }
}
width = 0;
assert(!flatten(LevelChart(input)).some(node => node.type === 'pressable'));
assert.equal(LevelChart({ ...input, candles: [] }), null);
width = 400;
for (const price of [80, 250]) {
  const marker = flatten(LevelChart({ ...input, price })).find(node => node.type === 'rect' && node.props.x === 349);
  assert(marker && marker.props.y >= 0 && marker.props.y + 16 <= 280,
    'A current quote beyond the historical range must remain visible');
}
console.log('PASS: handler-free SVG, tappable visible levels, correct selection, and platform-specific animation drivers on web/iOS/Android.');
