import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function loadGuidance() {
  const ctx = { serial: 0, crypto: { randomUUID: () => 'u-' + (++ctx.serial) } };
  for (const file of ['core', 'palettes', 'icons', 'directions', 'state', 'render']) {
    runInNewContext(readFileSync(new URL('../js/' + file + '.js', import.meta.url), 'utf8'), ctx);
  }
  return ctx;
}

const measure = (text, family, weight, size) => String(text).length * size * 0.85;
measure.ink = (text, family, weight, size) => ({ abl: 0, abr: measure(text, family, weight, size), adv: measure(text, family, weight, size) });
measure.ascent = (text, family, weight, size) => size * 0.8;
measure.descent = (text, family, weight, size) => size * 0.2;

test('分隔线默认颜色为深色（#000000），单侧相邻其他元素时左右内边距保持严格对称', () => {
  const { SignState: S, SignRender: R } = loadGuidance();
  let sign = S.createSign();
  const text = S.createElement('bilingual-text');
  const divider = S.createElement('divider');
  assert.equal(divider.props.color, '#000000', '分隔线默认颜色不应过浅');
  assert.equal(divider.props.padding.left, divider.props.padding.right, '新建分隔线左右边距应相等');

  // 放在已有元素右侧（左有邻居、右无邻居），经过 applyPaddingAuto 后左右边距仍必须完全相等
  sign = S.addElement(sign, sign.rows[0].id, text);
  sign = S.addElement(sign, sign.rows[0].id, divider);
  sign = S.applyPaddingAuto(sign);
  const placed = sign.rows[0].elements[1];
  assert.equal(placed.props.padding.left, placed.props.padding.right, '经过自动内边距管线后分隔线左右边距仍应相等');

  const mt = R.elementMetrics(placed, 192, measure);
  const leftMargin = mt.barX;
  const rightMargin = mt.width - (mt.barX + mt.barWidth);
  assert.ok(Math.abs(leftMargin - rightMargin) < 1e-6, '排版坐标中竖线应严格水平居中');

  const restored = S.deserializeSign(S.serializeSign(sign));
  const el = restored.rows[0].elements[1];
  assert.equal(el.type, 'divider');
  assert.equal(el.props.color, '#000000');
  assert.equal(el.props.padding.left, el.props.padding.right);
});

test('导向图标支持上传自定义 PNG/SVG 数据地址并拦截非法协议与超限体积', () => {
  const { SignState: S } = loadGuidance();
  const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let sign = S.createSign();
  const icon = S.createElement('icon', { customImage: pngData, customName: '示例徽标', scaleRatio: 0.9 });
  sign = S.addElement(sign, sign.rows[0].id, icon);

  const restored = S.deserializeSign(S.serializeSign(sign));
  assert.equal(restored.rows[0].elements[0].props.customImage, pngData);
  assert.equal(restored.rows[0].elements[0].props.customName, '示例徽标');
  assert.equal(restored.rows[0].elements[0].props.scaleRatio, 0.9);

  const bad = JSON.parse(S.serializeSign(sign));
  bad.sign.rows[0].elements[0].props.customImage = 'javascript:alert(1)';
  assert.equal(S.deserializeSign(JSON.stringify(bad)).rows[0].elements[0].props.customImage, null);

  bad.sign.rows[0].elements[0].props.customImage = 'data:image/png;base64,' + 'A'.repeat(400000);
  assert.equal(S.deserializeSign(JSON.stringify(bad)).rows[0].elements[0].props.customImage, null);
});
