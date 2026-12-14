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
