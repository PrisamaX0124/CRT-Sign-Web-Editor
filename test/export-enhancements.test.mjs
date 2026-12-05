import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function harness(extras = {}) {
  const context = { ...extras };
  ['core', 'state', 'render', 'storage', 'exporters'].forEach(name =>
    runInNewContext(readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), context));
  return context;
}

test('safeFilename 清理非法文件名字符并在为空时回退默认值', () => {
  const { SignStorage: S } = harness();
  assert.equal(S.safeFilename('重庆 1 号线 / 出口:A*?', 'sign'), '重庆 1 号线 出口 A');
  assert.equal(S.safeFilename('  ...///:::  ', 'sign'), 'sign');
  assert.equal(S.safeFilename('', 'fallback'), 'fallback');
  assert.ok(S.safeFilename('a'.repeat(100), 'sign').length <= 60);
});

test('copyPNGToClipboard 在支持剪贴板图片写入时写入 image/png，不支持时返回明确提示', async () => {
  const written = [];
  class FakeClipboardItem {
    constructor(data) { this.data = data; }
  }
  const c1 = harness({
    ClipboardItem: FakeClipboardItem,
    navigator: {
      clipboard: {
        async write(items) { written.push(items); },
      },
    },
  });
  const blob = new Blob(['png-bytes'], { type: 'image/png' });
  await c1.SignExporters.copyPNGToClipboard(Promise.resolve(blob));
  assert.equal(written.length, 1);
  assert.ok(written[0][0] instanceof FakeClipboardItem);
  assert.ok('image/png' in written[0][0].data);

  const c2 = harness({ navigator: {} });
  await assert.rejects(
    c2.SignExporters.copyPNGToClipboard(Promise.resolve(blob)),
    /当前浏览器不支持直接复制图片/,
  );
});
