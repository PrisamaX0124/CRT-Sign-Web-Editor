import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function readProject(relPath) {
  return readFileSync(new URL('../' + relPath, import.meta.url), 'utf8');
}

function loadScripts(paths, sandbox = {}) {
  const ctx = Object.assign({
    console,
    setTimeout,
    clearTimeout,
    Promise,
    Map,
    Set,
    WeakMap,
    WeakSet,
    URL,
    Blob,
    TextEncoder,
    Math,
    Date,
    Object,
    Array,
    Number,
    String,
    Boolean,
    JSON,
    RegExp,
    Error,
    TypeError,
    structuredClone,
  }, sandbox);
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  for (const rel of paths) {
    runInNewContext(readProject(rel), ctx, { filename: rel });
  }
  return ctx;
}

test('EditorControls 观察器跳过 SVG 子树且 label[for] 使用全局单一事件委托不泄漏监听器', () => {
  const docListeners = new Map();
  let observerCallback = null;
  let svgQueryCalls = 0;

  function makeElement(tag, ns = 'http://www.w3.org/1999/xhtml') {
    const attrs = new Map();
    const classes = new Set();
    const children = [];
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      namespaceURI: ns,
      id: '',
      value: '',
      disabled: false,
      multiple: false,
      size: 0,
      selectedIndex: 0,
      options: [{ value: 'a', textContent: 'A', selected: true, hidden: false, disabled: false }],
      children,
      parentNode: null,
      style: { setProperty() {} },
      dataset: {},
      classList: {
        add(...names) { names.forEach(n => classes.add(n)); },
        remove(...names) { names.forEach(n => classes.delete(n)); },
        toggle(n, f) { if (f === undefined) { classes.has(n) ? classes.delete(n) : classes.add(n); } else if (f) classes.add(n); else classes.delete(n); },
        contains(n) { return classes.has(n); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = String(v); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      matches(sel) { return sel === tag.toLowerCase(); },
      closest() { return null; },
      contains() { return false; },
      addEventListener() {},
      insertBefore(node, ref) {
        node.parentNode = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, node);
        else children.push(node);
      },
      append(...nodes) {
        nodes.forEach(n => {
          if (typeof n === 'object' && n) {
            n.parentNode = el;
            children.push(n);
          }
        });
      },
      querySelector() { return null; },
      querySelectorAll() {
        if (ns === 'http://www.w3.org/2000/svg') svgQueryCalls++;
        return [];
      },
    };
    return el;
  }

  const body = makeElement('body');
  const document = {
    readyState: 'complete',
    body,
    documentElement: { clientWidth: 1280, clientHeight: 800 },
    createElement: tag => makeElement(tag),
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      docListeners.set(type, (docListeners.get(type) || 0) + 1);
    },
  };

  class FakeMutationObserver {
    constructor(cb) {
      if (!observerCallback) observerCallback = cb;
    }
    observe() {}
  }

  const ctx = loadScripts(['js/editor-controls.js'], {
    document,
    MutationObserver: FakeMutationObserver,
    HTMLSelectElement: { prototype: {} },
    HTMLInputElement: { prototype: {} },
    HTMLElement: { prototype: {} },
    CSS: { escape: s => s },
    addEventListener() {},
    requestAnimationFrame: () => 1,
  });

  // 1. 添加 SVG 节点不应触发 querySelectorAll 扫描
  const svgGroup = makeElement('g', 'http://www.w3.org/2000/svg');
  observerCallback([{ addedNodes: [svgGroup] }]);
  assert.equal(svgQueryCalls, 0, 'MutationObserver 不应对 SVG 命名空间节点执行 querySelectorAll 扫描');

  // 2. 动态增强 5 个带 id 的 select，不应在 document 上累积 5 个 click 监听器
  const clicksBefore = docListeners.get('click') || 0;
  for (let i = 0; i < 5; i++) {
    const parent = makeElement('div');
    const select = makeElement('select');
    select.id = 'dyn-select-' + i;
    parent.append(select);
    ctx.EditorControls.scan(select);
  }
  const clicksAfter = docListeners.get('click') || 0;
  assert.equal(clicksAfter - clicksBefore, 0, '增强多个带 id 的 select 不应向 document 追加独立 click 监听器');
});

test('SignRender.renderSignInto 复用预计算 metrics 避免重复测量，且单次批量挂载 SVG', () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let appendToSvgCount = 0;
  let replaceChildrenCount = 0;

  function makeSvgNode(tag) {
    const node = {
      tagName: tag,
      attributes: {},
      children: [],
      style: {},
      textContent: '',
      get firstChild() { return node.children[0] || null; },
      setAttribute(k, v) { node.attributes[k] = String(v); },
      getAttribute(k) { return node.attributes[k] ?? null; },
      removeAttribute(k) { delete node.attributes[k]; },
      appendChild(child) {
        if (child && child.isFragment) {
          node.children.push(...child.children);
          child.children = [];
        } else {
          node.children.push(child);
        }
        return child;
      },
      removeChild(child) {
        const i = node.children.indexOf(child);
        if (i >= 0) node.children.splice(i, 1);
      },
      replaceChildren(...items) {
        node.children = [];
        for (const item of items) node.appendChild(item);
      },
    };
    return node;
  }

  const document = {
    createElementNS: (_ns, tag) => makeSvgNode(tag),
    createDocumentFragment: () => ({
      isFragment: true,
      children: [],
      appendChild(c) { this.children.push(c); return c; },
    }),
  };

  const ctx = loadScripts(['js/core.js', 'js/icons.js', 'js/directions.js', 'js/state.js', 'js/render.js'], { document });
  let sign = ctx.SignState.createSign();
  const r0 = sign.rows[0].id;
  sign = ctx.SignState.addElement(sign, r0, ctx.SignState.createElement('bilingual-text', { textZh: '人民广场', textEn: 'People Square' }));
  sign = ctx.SignState.addElement(sign, r0, ctx.SignState.createElement('number-line', { lines: [{ number: '1', color: '#E4002B' }] }));
  sign = ctx.SignState.addElement(sign, r0, ctx.SignState.createElement('exit', { code: '2' }));

  let measureCalls = 0;
  const measure = (text, _f, _w, size) => { measureCalls++; return text.length * size * 0.6; };
  measure.ascent = (_t, _f, _w, size) => { measureCalls++; return size * 0.8; };
  measure.descent = (_t, _f, _w, size) => { measureCalls++; return size * 0.2; };
  measure.ink = (t, _f, _w, size) => { measureCalls++; return { abl: 0, abr: t.length * size * 0.55, adv: t.length * size * 0.6 }; };

  const layoutMeasureStart = measureCalls;
  ctx.SignRender.layoutSign(sign, measure);
  const singleLayoutCost = measureCalls - layoutMeasureStart;

  const svg = makeSvgNode('svg');
  const origAppend = svg.appendChild.bind(svg);
  const origReplace = svg.replaceChildren.bind(svg);
  svg.appendChild = child => { appendToSvgCount++; return origAppend(child); };
  svg.replaceChildren = (...items) => { replaceChildrenCount++; return origReplace(...items); };

  measureCalls = 0;
  ctx.SignRender.renderSignInto(svg, sign, measure, {});
  const renderCost = measureCalls;

  assert.ok(renderCost <= singleLayoutCost,
    `renderSignInto 不应重复计算 elementMetrics（实际测量 ${renderCost} 次，单次排版为 ${singleLayoutCost} 次）`);
  assert.ok(replaceChildrenCount === 1 && appendToSvgCount <= 1,
    `renderSignInto 应使用离屏片段一次性挂载到 SVG（replaceChildren=${replaceChildrenCount}, appendChild=${appendToSvgCount}）`);
});

test('SignRender.canMoveVisualElement 只读判定左右移能力并与 moveVisualElementsBy 一致', () => {
  const ctx = loadScripts(['js/core.js', 'js/icons.js', 'js/directions.js', 'js/state.js', 'js/render.js']);
  assert.equal(typeof ctx.SignRender.canMoveVisualElement, 'function', '应提供只读判定 canMoveVisualElement');
  const measure = (text, _f, _w, size) => text.length * size * 0.6;
  measure.ascent = (_t, _f, _w, size) => size * 0.8;
  measure.descent = (_t, _f, _w, size) => size * 0.2;
  measure.ink = (t, _f, _w, size) => ({ abl: 0, abr: t.length * size * 0.55, adv: t.length * size * 0.6 });

  let sign = ctx.SignState.createSign();
  const r0 = sign.rows[0].id;
  const a = ctx.SignState.createElement('big-number', { text: '1' });
  const b = ctx.SignState.createElement('big-number', { text: '2' });
  const c = ctx.SignState.createElement('big-number', { text: '3' });
  sign = ctx.SignState.addElement(sign, r0, a);
  sign = ctx.SignState.addElement(sign, r0, b);
  sign = ctx.SignState.addElement(sign, r0, c);
  const layout = ctx.SignRender.layoutSign(sign, measure);

  for (const el of [a, b, c]) {
    for (const dir of [-1, 1]) {
      const expected = ctx.SignRender.moveVisualElementsBy(sign, layout, [el.id], dir) !== sign;
      const actual = ctx.SignRender.canMoveVisualElement(sign, layout, el.id, dir);
      assert.equal(actual, expected, `元素 ${el.props.text} 方向 ${dir} 判定应与 moveVisualElementsBy 一致`);
    }
  }
});

test('SignProjects 自动保存不冗余调用 deserialize，且状态未变时不二次 serialize', async () => {
  const ctx = loadScripts(['js/core.js', 'js/projects/manager.js']);
  let serializeCalls = 0;
  let deserializeCalls = 0;
  const library = ctx.SignProjects.createLibrary({
    databaseName: 'test-perf-db',
    legacyKey: 'legacy',
    legacyName: '旧项目',
    createDefault: () => ({ count: 0 }),
    serialize: s => { serializeCalls++; return JSON.stringify(s); },
    deserialize: str => { deserializeCalls++; return JSON.parse(str); },
    describe: s => ({ count: s.count }),
  });

  let stored = {
    id: 'p1', name: '项目', createdAt: 1, updatedAt: 1, revision: 1, contentRevision: 1,
    data: JSON.stringify({ count: 0 }), count: 0,
  };
  let liveState = { count: 0 };
  const store = {
    async initialize() { return stored; },
    async read(id) { return id === stored.id ? stored : null; },
    async write(next) { stored = next; return next; },
    async list() { return [stored]; },
    async select() {},
  };
  const manager = library.createManager({
    store,
    getState: () => liveState,
    applyState: s => { liveState = s; },
    onStatus() {},
    onCurrent() {},
    delay: 10,
  });
  await manager.initialize();

  serializeCalls = 0;
  deserializeCalls = 0;
  liveState = { count: 1 };
  manager.schedule();
  await manager.flush();

  assert.equal(deserializeCalls, 0, 'save() 不应为计算 describe 而反序列化刚刚生成的 JSON');
  assert.equal(serializeCalls, 1, '写盘期间状态引用未变时，save() 只需序列化一次');
});

test('EditorWorkflow.syncTrigger 数量和模式未变时跳过重建按钮 DOM', () => {
  const ctx = loadScripts(['js/editor-workflow.js'], {
    document: {
      createElement(tag) {
        return { tagName: tag, className: '', textContent: '', setAttribute() {} };
      },
    },
  });
  let replaceCount = 0;
  const button = {
    dataset: {},
    classList: { toggle() {} },
    setAttribute() {},
    replaceChildren() { replaceCount++; },
  };
  ctx.EditorWorkflow.syncTrigger(button, 2, { compact: true });
  ctx.EditorWorkflow.syncTrigger(button, 2, { compact: true });
  assert.equal(replaceCount, 1, '相同警告数与形态下不应重复重建导出前检查按钮子节点');
  ctx.EditorWorkflow.syncTrigger(button, 3, { compact: true });
  assert.equal(replaceCount, 2, '警告数变化时应正常更新');
});

test('SignFontManager.restoreLocalFonts 在已知无本机字体时跳过打开 IndexedDB', async () => {
  const ls = new Map();
  let idbOpenCount = 0;
  const localStorage = {
    getItem: k => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: k => ls.delete(k),
  };
  const fakeIdb = {
    open() {
      idbOpenCount++;
      const req = {};
      setTimeout(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx = {};
            return {
              objectStore: () => {
                const r = {};
                setTimeout(() => {
                  r.result = [];
                  r.onsuccess && r.onsuccess();
                  tx.oncomplete && tx.oncomplete();
                }, 0);
                return { getAll: () => r };
              },
              set oncomplete(fn) { tx.oncomplete = fn; },
              set onerror(fn) { tx.onerror = fn; },
              set onabort(fn) { tx.onabort = fn; },
            };
          },
          close() {},
        };
        req.onsuccess && req.onsuccess();
      }, 0);
      return req;
    },
  };

  // 首次访问无缓存标记：查询一次并记录无本机字体
  const ctx1 = loadScripts(['js/font-manager.js'], { localStorage, indexedDB: fakeIdb });
  await ctx1.SignFontManager.restoreLocalFonts();
  assert.equal(idbOpenCount, 1, '首次访问应探测一次 IndexedDB');

  // 第二次页面打开：命中无本机字体标记，直接跳过 IndexedDB 打开
  idbOpenCount = 0;
  const ctx2 = loadScripts(['js/font-manager.js'], { localStorage, indexedDB: fakeIdb });
  await ctx2.SignFontManager.restoreLocalFonts();
  assert.equal(idbOpenCount, 0, '已知未导入本机字体时启动阶段应直接跳过打开 IndexedDB');
});

test('SignExporters 按倍率分级超采样控制移动端内存峰值，且 PNG 导出跳过 DOMParser 往返', () => {
  const ctx = loadScripts(['js/core.js', 'js/exporters.js']);
  assert.equal(typeof ctx.SignExporters.samplingForExport, 'function', '应提供可测试的超采样倍率计算函数');
  // 1× 导出保留最高 4× 超采样；2× 导出限制为 2× 超采样（总有效密度仍达 4×）；4× 导出直接 1× 光栅化
  assert.equal(ctx.SignExporters.samplingForExport(1024, 192, 1), 4);
  assert.equal(ctx.SignExporters.samplingForExport(2048, 384, 2), 2);
  assert.equal(ctx.SignExporters.samplingForExport(4096, 768, 4), 1);

  const src = readProject('js/exporters.js');
  const createImageBody = src.slice(src.indexOf('function createImage('), src.indexOf('function copyPNGToClipboard('));
  assert.doesNotMatch(createImageBody, /buildExportSVGString\(/, 'createImage 不应再先序列化完整字符串再交给 DOMParser 反解析');
});

test('资源加载与 SW 缓存优化：按编辑器分载、zip 懒加载、预览图懒加载与 SW 哈希静态缓存', () => {
  const indexHtml = readProject('index.html');
  const platformHtml = readProject('platform.html');
  const swJs = readProject('sw.js');
  const mobileCss = readProject('mobile-lite.css');

  // 1. platform.html 首屏不再同步阻塞加载 vendor/zip.min.js
  assert.doesNotMatch(platformHtml, /<script\s+src="vendor\/zip\.min\.js/, 'platform.html 不应首屏同步加载 vendor/zip.min.js');

  // 2. index.html 默认导向模式不再以静态标签阻塞加载换乘专属脚本与样式
  assert.doesNotMatch(indexHtml, /<link\s+rel="stylesheet"\s+href="transfer\.css/, 'index.html 不应对导向模式静态阻塞加载 transfer.css');
  assert.doesNotMatch(indexHtml, /<script\s+src="assets\/platform-patterns\.js/, 'index.html 不应对导向模式静态阻塞加载 assets/platform-patterns.js');
  assert.doesNotMatch(indexHtml, /<script\s+src="js\/transfer\/main\.js/, 'index.html 不应对导向模式静态阻塞加载 js/transfer/main.js');

  // 3. 隐藏下拉菜单中的编辑器预览图启用懒加载
  for (const [name, html] of [['index.html', indexHtml], ['platform.html', platformHtml]]) {
    const imgs = html.match(/<img[^>]+assets\/editor-previews\/[^>]+>/g) || [];
    assert.equal(imgs.length, 3, `${name} 应有 3 张编辑器预览图`);
    for (const img of imgs) {
      assert.match(img, /loading="lazy"/, `${name} 预览图应设置 loading="lazy"`);
      assert.match(img, /decoding="async"/, `${name} 预览图应设置 decoding="async"`);
    }
  }

  // 4. Service Worker 缓存带 ?v= 版本哈希的静态脚本/样式/图标，但不缓存 HTML
  assert.match(swJs, /STATIC_CACHE_PREFIX|STATIC_CACHE_NAME/, 'sw.js 应为带版本哈希的静态资源维护独立缓存');
  assert.match(swJs, /searchParams\.has\(['"]v['"]\)|[?&]v=/, 'sw.js 应仅对携带 ?v= 版本哈希的静态资源启用缓存优先');

  // 5. mobile-lite.css 避免 .ml-sheet-active 持久挂 will-change，并用 .direction-grid 替代 :has(.direction-card)
  const activeSheetMatch = mobileCss.match(/\.ml-sheet-active\s*\{[^}]*\}/);
  assert.ok(activeSheetMatch, '应存在 .ml-sheet-active 规则');
  assert.doesNotMatch(activeSheetMatch[0], /will-change:/, '.ml-sheet-active 不应常驻 will-change 占用显存');
  assert.doesNotMatch(mobileCss, /\.palette-grid:has\(\.direction-card\)/, '应直接使用 .palette-grid.direction-grid 替代 :has()');
});

test('交互热路径：PreviewZoom 被动监听与 rAF 拖拽、ElementAlignment 单次布局读取、MobileLite 合帧同步', () => {
  const previewZoomJs = readProject('js/preview-zoom.js');
  const alignmentJs = readProject('js/element-alignment.js');
  const mobileLiteJs = readProject('js/mobile-lite.js');

  assert.match(previewZoomJs, /addEventListener\('scroll',[\s\S]*?\{\s*passive:\s*true\s*\}/, 'PreviewZoom scroll 监听应标记 passive: true');
  assert.match(previewZoomJs, /drag\.frame/, 'PreviewZoom 鼠标拖拽平移应使用 requestAnimationFrame 合帧');
  assert.doesNotMatch(alignmentJs, /graphic\.getBoundingClientRect\(\)\.width\s*\/\s*canvasWidth/,
    'ElementAlignment.draw 不应在修改预览 DOM 后重复调用 graphic.getBoundingClientRect()');
  assert.match(mobileLiteJs, /api\.sync\s*=\s*scheduleSync\b/, 'MobileLite.sync 应走 scheduleSync 合并到同一帧');
});
