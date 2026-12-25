import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function loadScript(relativePath, sandbox = {}) {
  const code = readFileSync(new URL('../' + relativePath, import.meta.url), 'utf8');
  const fn = new Function('window', 'globalThis', 'document', code);
  fn(sandbox, sandbox, sandbox.document);
  return sandbox;
}

test('HTML 页面使用移动端响应式视口并引入手机 Lite 样式与脚本', () => {
  for (const page of ['index.html', 'platform.html']) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    assert.match(html, /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1,\s*viewport-fit=cover"/,
      `${page} 应使用响应式 viewport`);
    assert.match(html, /href="mobile-lite\.css\?v=/, `${page} 应引入 mobile-lite.css`);
    assert.match(html, /src="js\/mobile-lite\.js\?v=/, `${page} 应引入 js/mobile-lite.js`);
  }
});

test('PreviewZoom 暴露双指捏合缩放计算函数且正确限制范围', () => {
  const env = loadScript('js/preview-zoom.js', {});
  assert.equal(typeof env.PreviewZoom.scaleFromPinch, 'function', 'PreviewZoom 应提供 scaleFromPinch');
  assert.equal(env.PreviewZoom.scaleFromPinch(1, 100, 200), 2);
  assert.equal(env.PreviewZoom.scaleFromPinch(1, 100, 10), 0.25);
  assert.equal(env.PreviewZoom.scaleFromPinch(2, 100, 500), 4);
  // 若起始比例本就低于手动下限（适应大牌面），缩小不应向上跳变
  assert.equal(env.PreviewZoom.scaleFromPinch(0.15, 100, 80), 0.15);
  assert.ok(env.PreviewZoom.scaleFromPinch(0.15, 100, 200) > 0.29);
});

test('MobileLite 断点判定、默认导出倍率与分步教程配置正确', () => {
  const env = loadScript('js/mobile-lite.js', {
    document: { documentElement: { dataset: {} }, readyState: 'loading', addEventListener() {} },
  });
  const lite = env.MobileLite;
  assert.ok(lite, '应导出 window.MobileLite');
  assert.equal(lite.MAX_WIDTH, 768);
  assert.equal(lite.DEFAULT_PNG_SCALE, 2);
  assert.equal(lite.isLiteWidth(320), true);
  assert.equal(lite.isLiteWidth(390), true);
  assert.equal(lite.isLiteWidth(768), true);
  assert.equal(lite.isLiteWidth(769), false);
  assert.equal(lite.isLiteWidth(1100), false);

  for (const editor of ['guidance', 'transfer', 'platform']) {
    const slides = lite.tutorialSlides(editor);
    assert.ok(Array.isArray(slides) && slides.length === 4, `${editor} 应提供 4 页手机分步展示内容`);
    for (const slide of slides) {
      assert.ok(slide.title && slide.description && slide.visual, '每页分步展示应包含标题、说明与示意图标识');
    }
  }
});

test('手机 Lite 版动效仅使用 GPU 合成属性，禁止抽屉 height/box-shadow 过渡与全屏遮罩模糊', () => {
  const css = readFileSync(new URL('../mobile-lite.css', import.meta.url), 'utf8');
  // 1. 底部抽屉不得对 height 或 box-shadow 做 CSS 过渡（会触发每帧重排与 SVG 重复重绘）
  const sheetBlock = css.slice(css.indexOf('/* ─── 底部抽屉'), css.indexOf(':root[data-layout="mobile-lite"] .ml-sheet-bar-btn[hidden]'));
  assert.ok(sheetBlock.length > 0, '应能定位底部抽屉样式块');
  assert.doesNotMatch(sheetBlock, /transition:[^;]*\bheight\b/, '底部抽屉不得使用 transition: height');
  assert.doesNotMatch(sheetBlock, /transition:[^;]*\bbox-shadow\b/, '底部抽屉不得使用 transition: box-shadow');

  // 2. 全屏半透明遮罩不得叠加 backdrop-filter 模糊（会造成整屏 GPU 回读掉帧）
  const backdropMatch = css.match(/\.ml-popover-backdrop\s*\{[^}]*\}/);
  assert.ok(backdropMatch, '应定义 .ml-popover-backdrop');
  assert.doesNotMatch(backdropMatch[0], /backdrop-filter:\s*blur\(/, '全屏遮罩不得使用 backdrop-filter: blur');

  // 3. 手机版紧凑浮层与工具栏由统一毛玻璃开关控制，开启时启用轻量毛玻璃
  for (const selector of ['.ml-topbar', '.ml-bottom-bar', '.ml-zoom-pill', '.ml-export-sheet']) {
    assert.ok(css.includes(selector), `mobile-lite.css 应包含 ${selector}`);
  }
  const glassIdx = css.indexOf(':root[data-layout="mobile-lite"][data-editor-glass="on"]');
  assert.ok(glassIdx > 0, 'mobile-lite.css 应仅在 data-editor-glass="on" 下开启毛玻璃');
  assert.doesNotMatch(css.slice(0, glassIdx), /backdrop-filter:\s*blur\(/, '手机版默认关闭态不得残留无条件毛玻璃模糊');
  assert.match(css.slice(glassIdx), /backdrop-filter:\s*blur\(1[0-4]px\)\s*saturate\(/, '手机版开启毛玻璃后应启用轻量毛玻璃效果');

  // 4. 引导圆点不得动画 width（避免触发重排）
  const dotMatch = css.match(/\.ml-tut-dot\s*\{[^}]*\}/);
  assert.ok(dotMatch, '应定义 .ml-tut-dot');
  assert.doesNotMatch(dotMatch[0], /transition:[^;]*\bwidth\b/, '引导圆点不得过渡 width');
});

test('右键菜单具备统一毛玻璃开关控制与 GPU 入场动效', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const interfaceCss = readFileSync(new URL('../editor-interface.css', import.meta.url), 'utf8');
  const menuMatch = css.match(/\.context-menu\s*\{[^}]*\}/);
  assert.ok(menuMatch, '应定义 .context-menu');
  assert.doesNotMatch(menuMatch[0], /backdrop-filter:\s*blur\(/, '默认关闭毛玻璃时右键菜单不应启用 backdrop-filter');
  assert.match(menuMatch[0], /contain:\s*layout style/, '右键菜单应隔离布局与样式计算以保证性能');
  const glassBlock = interfaceCss.slice(interfaceCss.indexOf(':root[data-editor-glass="on"]'));
  assert.ok(glassBlock.includes('.context-menu'), '开启毛玻璃后右键菜单应统一启用通透毛玻璃');
});
