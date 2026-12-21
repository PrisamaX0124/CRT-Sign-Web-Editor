import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

function loadScripts(paths, extra = {}) {
  const context = { console, Math, Date, JSON, Object, Array, Set, Map, ...extra };
  context.globalThis = context;
  for (const rel of paths) {
    const filename = fileURLToPath(new URL('../' + rel, import.meta.url));
    runInNewContext(readFileSync(filename, 'utf8'), context, { filename });
  }
  return context;
}

test('EditorContextMenu.computePosition 在视口内优先右下展开，靠边时自动翻转并限位', () => {
  const { EditorContextMenu } = loadScripts(['js/context-menu.js']);

  const normal = EditorContextMenu.computePosition(120, 140, 220, 260, 1280, 800, 8);
  assert.deepEqual({ ...normal }, { left: 120, top: 140, origin: 'top left' });

  const flipRight = EditorContextMenu.computePosition(1200, 140, 220, 260, 1280, 800, 8);
  assert.deepEqual({ ...flipRight }, { left: 980, top: 140, origin: 'top right' });

  const flipBottom = EditorContextMenu.computePosition(120, 720, 220, 260, 1280, 800, 8);
  assert.deepEqual({ ...flipBottom }, { left: 120, top: 460, origin: 'bottom left' });

  const flipBoth = EditorContextMenu.computePosition(1220, 760, 220, 260, 1280, 800, 8);
  assert.deepEqual({ ...flipBoth }, { left: 1000, top: 500, origin: 'bottom right' });

  const clamped = EditorContextMenu.computePosition(100, 100, 220, 260, 200, 200, 8);
  assert.equal(clamped.left, 8);
  assert.equal(clamped.top, 8);
});

test('EditorContextMenu.isNativeContextTarget 保留文本输入、可编辑区、外部链接和 Shift+右键的原生菜单', () => {
  const { EditorContextMenu } = loadScripts(['js/context-menu.js']);

  function mockNode(matches = {}) {
    return {
      nodeType: 1,
      closest: selector => {
        for (const [key, value] of Object.entries(matches)) {
          if (selector.includes(key)) return value;
        }
        return null;
      },
    };
  }

  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ input: { type: 'text' } }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ input: { type: 'number' } }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ input: { type: 'search' } }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ input: { type: 'range' } }), {}), false);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ input: { type: 'checkbox' } }), {}), false);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ textarea: {} }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ '[contenteditable]': {} }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({ 'a[href][target="_blank"]': {} }), {}), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({}), { shiftKey: true }), true);
  assert.equal(EditorContextMenu.isNativeContextTarget(mockNode({}), { shiftKey: false }), false);
});

test('EditorContextMenu.normalizeItems 自动折叠连续分隔线、裁掉首尾分隔线并过滤隐藏项与空分段条', () => {
  const { EditorContextMenu } = loadScripts(['js/context-menu.js']);
  const cleaned = EditorContextMenu.normalizeItems([
    { type: 'separator' },
    null,
    { id: 'hidden', label: '隐藏', hidden: true },
    { id: 'a', label: 'A' },
    { type: 'separator' },
    { type: 'separator' },
    { type: 'strip', label: '空条', items: [{ id: 'x', hidden: true }] },
    { type: 'strip', label: '有效条', items: [{ id: 'y', label: 'Y' }, { id: 'z', hidden: true }] },
    { type: 'separator' },
  ]);

  assert.equal(cleaned.length, 3);
  assert.equal(cleaned[0].id, 'a');
  assert.equal(cleaned[1].type, 'separator');
  assert.equal(cleaned[2].type, 'strip');
  assert.equal(cleaned[2].items.length, 1);
  assert.equal(cleaned[2].items[0].id, 'y');
});

test('SignState.duplicateRow 与 clearRow 返回新不可变对象并保留原状态供撤销使用', () => {
  const ctx = loadScripts(['js/core.js', 'js/palettes.js', 'js/icons.js', 'js/directions.js', 'js/state.js']);
  const { SignState } = ctx;
  let sign = SignState.createSign();
  const rowId = sign.rows[0].id;
  const el = SignState.createElement('bilingual-text', { textZh: '人民广场', textEn: 'People Square' });
  sign = SignState.addElement(sign, rowId, el);
  sign = SignState.updateRowSettings(sign, rowId, { backgroundColor: '#123456' });

  const duplicated = SignState.duplicateRow(sign, rowId);
  assert.notEqual(duplicated, sign);
  assert.equal(sign.rows.length, 1, '原状态行数不应被修改');
  assert.equal(duplicated.rows.length, 2);
  assert.notEqual(duplicated.rows[1].id, rowId, '复制行必须生成新标识');
  assert.equal(duplicated.rows[1].backgroundColor, '#123456', '复制行应保留原行背景色');
  assert.equal(duplicated.rows[1].elements.length, 1);
  assert.notEqual(duplicated.rows[1].elements[0].id, el.id, '复制行内元素必须生成新标识');
  assert.equal(duplicated.rows[1].elements[0].props.textZh, '人民广场');

  const cleared = SignState.clearRow(duplicated, rowId);
  assert.notEqual(cleared, duplicated);
  assert.equal(duplicated.rows[0].elements.length, 1, '清空前原状态元素应保持不变');
  assert.equal(cleared.rows[0].elements.length, 0);
  assert.equal(cleared.rows[0].backgroundColor, '#123456', '清空行元素时应保留行背景色');
  assert.equal(cleared.rows[1].elements.length, 1, '其他行不受影响');
  assert.equal(SignState.clearRow(cleared, rowId), cleared, '空行再次清空应返回原引用');
});

test('三个编辑器入口页面均引入共享右键菜单脚本', () => {
  for (const page of ['index.html', 'platform.html']) {
    const html = readFileSync(fileURLToPath(new URL('../' + page, import.meta.url)), 'utf8');
    assert.match(html, /js\/context-menu\.js\?v=[0-9a-f]+/, page + ' 应加载带版本号的 js/context-menu.js');
  }
});

test('站台标识右键菜单注册了快速开关线路底纹并导向外观标签页与强调高亮', () => {
  const code = readFileSync(fileURLToPath(new URL('../js/platform/main.js', import.meta.url)), 'utf8');
  assert.match(code, /id:\s*['"]pf-board-line-pattern['"]/, '站台牌面右键菜单应包含线路底纹快速开关');
  assert.match(code, /propertyTabs\.show\(['"]appearance['"]\)/, '点击线路底纹开关应导向外观标签页');
  assert.match(code, /Menu\.highlightTarget\(\$\(['"]line-pattern-section['"]\)\)/, '点击线路底纹开关应对线路底纹区块做强调高亮');

  const css = readFileSync(fileURLToPath(new URL('../style.css', import.meta.url)), 'utf8');
  const flashMatch = css.match(/\.context-target-flash\s*\{[^}]*\}/);
  assert.ok(flashMatch, 'style.css 应定义 .context-target-flash');
  assert.match(flashMatch[0], /border-radius:\s*0;/, '右栏分区黄色强调高亮应采用无圆角通栏样式');
  assert.match(flashMatch[0], /inset\s+3px\s+0\s+0\s+var\(--attention-yellow\)/, '右栏分区黄色强调高亮应带有左侧强调竖条');
});
