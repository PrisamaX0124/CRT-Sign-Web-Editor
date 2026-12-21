import { createStationProject } from './station-data.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

for (const file of [
  'core', 'platform/reference', 'platform/vertical-reference',
  'platform/state', 'platform/route', 'platform/hanging',
  'platform/vertical', 'platform/render',
]) {
  (0, eval)(readFileSync(new URL('../js/' + file + '.js', import.meta.url), 'utf8'));
}

const S = PlatformState;
const R = PlatformRender;
const Q = Math.SQRT1_2;

const measure = (text, family, weight, size) => String(text).length * size * 0.9;
measure.ink = (text, family, weight, size) => ({
  abl: -size * 0.05,
  abr: measure(text, family, weight, size) - size * 0.05,
  adv: measure(text, family, weight, size),
});
measure.ascent = (text, family, weight, size) => size * 0.8;
measure.descent = (text, family, weight, size) => size * 0.1;

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || 'mismatch'}: ${a} != ${b}`);
const pts = (node) => node.attrs.points.split(' ').map(p => p.split(',').map(Number));

function quad(node) {
  const b = node.bounds;
  const m = node.matrix || [1, 0, 0, 1, 0, 0];
  return [
    [b.x, b.y],
    [b.x + b.width, b.y],
    [b.x + b.width, b.y + b.height],
    [b.x, b.y + b.height],
  ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
}

function bbox(points) {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

test('右行全线吊板：站名、白缺口、换乘支线、换乘圆标、文字换乘块与换乘说明全部向右倾斜', () => {
  const base = createStationProject(S);
  const stations = base.stations.map((s, i) => ({
    ...s,
    transfers: i === 1
      ? [{ number: '6', color: '#FF6699' }, { number: '10', color: '#5F249F' }]
      : i === 4
        ? [{ number: '2', color: '#007A33' }]
        : i === 6
          ? [{ type: 'text', nameZh: '机场线', nameEn: 'Airport Line', color: '#0057B8' }]
          : [],
  }));
  const state = S.settings(S.replaceStations(base, stations), {
    mode: 'route',
    direction: 1,
    currentId: stations[4].id,
  });
  const scene = R.metrics(state, measure);

  // 1. 站名全部使用 +45° 旋转（向右下方倾斜），位于圆标左上方
  const captions = scene.nodes.filter(n => ['name-zh', 'name-en'].includes(n.attrs['data-role']));
  assert.ok(captions.length >= stations.length * 2);
  for (const n of captions) {
    near(n.matrix[0], Q, `${n.text} m[0]`);
    near(n.matrix[1], Q, `${n.text} m[1] 应为 +45°`);
    near(n.matrix[2], -Q, `${n.text} m[2] 应为 +45°`);
    near(n.matrix[3], Q, `${n.text} m[3]`);
    const circle = scene.nodes.find(c =>
      c.attrs['data-station-id'] === n.attrs['data-station-id']
      && ['station-number', 'current-badge'].includes(c.attrs['data-role']));
    const box = bbox(quad(n));
    assert.ok(box.x + box.width / 2 < circle.attrs.cx, `${n.text} 应位于站标左上方`);
  }

  // 2. 站点白色斜缺口全部向右下倾斜（dx = +dy > 0）
  const notches = scene.nodes.filter(n => n.attrs['data-role'] === 'station-notch');
  assert.equal(notches.length, stations.length - 1);
  for (const notch of notches) {
    const p = pts(notch);
    const dx = p[3][0] - p[0][0];
    const dy = p[3][1] - p[0][1];
    assert.ok(dy > 0 && dx > 0, '白缺口应向右下方倾斜');
    near(dx, dy, '白缺口应保持 45° 向右下倾斜');
  }

  // 3. 换乘白边与支线全部向右下倾斜
  for (const role of ['transfer-clearance', 'transfer-branch']) {
    const list = scene.nodes.filter(n => n.attrs['data-role'] === role);
    assert.equal(list.length, 3);
    for (const item of list) {
      const p = pts(item);
      const dx = p[2][0] - p[1][0];
      const dy = p[2][1] - p[1][1];
      assert.ok(dy > 0 && dx > 0, `${role} 应向右下方倾斜`);
      near(dx, dy, `${role} 应保持 45° 向右下倾斜`);
    }
  }

  // 4. 双线换乘两圆沿右下方向错开
  const doubleCircles = scene.nodes.filter(n =>
    n.attrs['data-station-id'] === stations[1].id && n.attrs['data-role'] === 'transfer-circle');
  assert.equal(doubleCircles.length, 2);
  assert.ok(doubleCircles[1].attrs.cx > doubleCircles[0].attrs.cx, '右行双线换乘第二圆应偏右');
  assert.ok(doubleCircles[1].attrs.cy > doubleCircles[0].attrs.cy, '右行双线换乘第二圆应偏下');

  // 5. 文字换乘色块与双语文字使用 +45° 旋转
  const textBadge = scene.nodes.find(n => n.attrs['data-role'] === 'transfer-text-badge');
  assert.ok(textBadge);
  near(textBadge.matrix[0], Q);
  near(textBadge.matrix[1], Q);
  near(textBadge.matrix[2], -Q);
  near(textBadge.matrix[3], Q);

  // 6. 单线换乘“换乘 / Transfer”说明使用 +45° 旋转并位于换乘标右下方
  const transferCaptions = scene.nodes.filter(n => n.attrs['data-role'] === 'transfer-caption');
  assert.equal(transferCaptions.length, 4);
  for (const tc of transferCaptions) {
    near(tc.matrix[0], tc.matrix[3], '说明文字等比缩放');
    near(tc.matrix[1], tc.matrix[0], '说明文字应为 +45°');
    near(tc.matrix[2], -tc.matrix[0], '说明文字应为 +45°');
    const anchor = scene.nodes.find(n =>
      n.attrs['data-station-id'] === tc.attrs['data-station-id']
      && ['transfer-circle', 'transfer-text-badge'].includes(n.attrs['data-role']));
    const anchorX = anchor.attrs.cx ?? (anchor.attrs.x + anchor.attrs.width / 2);
    const box = bbox(quad(tc));
    assert.ok(box.x + box.width / 2 > anchorX, '右行换乘说明应位于换乘标右侧');
  }
});

test('左右行全线吊板互为精确水平镜像（站序倒置后所有几何元素严格对称且不出界）', () => {
  const base = createStationProject(S);
  for (const height of [192, 256]) {
    for (const currentIdx of [0, 3, 7]) {
      const stations = base.stations.map((s, i) => ({
        ...s,
        unopened: i === 2,
        transfers: i === 0
          ? [{ number: '1', color: '#D7002A' }]
          : i === 1
            ? [{ number: '2', color: '#007A33' }, { number: '3', color: '#003DA5' }]
            : i === 4
              ? [{ type: 'text', nameZh: '机场线', nameEn: 'Airport Line', color: '#0057B8' }]
              : i === 6
                ? Array.from({ length: 6 }, (_, j) => ({ number: String(j + 1), color: '#5F249F' }))
                : [],
      }));
      const leftState = S.setHangingHeight(
        S.settings(S.replaceStations(base, stations), {
          mode: 'route', direction: -1, currentId: stations[currentIdx].id,
        }),
        height
      );
      const rightState = S.setHangingHeight(
        S.settings(S.replaceStations(base, stations.slice().reverse()), {
          mode: 'route', direction: 1, currentId: stations[currentIdx].id,
        }),
        height
      );

      const leftScene = R.metrics(leftState, measure);
      const rightScene = R.metrics(rightState, measure);
      const W = leftScene.width;
      assert.equal(rightScene.width, W);
      assert.equal(rightScene.height, leftScene.height);

      // 主横条（灰底、斜切端头、活动色带）精确水平镜像
      const lp = leftScene.nodes.find(n => n.attrs['data-role'] === 'passed-line').attrs;
      const rp = rightScene.nodes.find(n => n.attrs['data-role'] === 'passed-line').attrs;
      near(lp.x + rp.x + rp.width, W, 'passed-line 水平镜像');
      near(lp.width, rp.width, 'passed-line 等宽');
      near(lp.y, rp.y);
      near(lp.height, rp.height);

      // 每个站点的外接框精确水平镜像且不越界
      for (const s of stations) {
        const key = 'route:' + s.id;
        const lb = leftScene.elements.find(e => e.key === key).box;
        const rb = rightScene.elements.find(e => e.key === key).box;
        near(lb.x + rb.x + rb.width, W, `${s.zh} 水平镜像 x`);
        near(lb.y, rb.y, `${s.zh} 镜像 y`);
        near(lb.width, rb.width, `${s.zh} 镜像 width`);
        near(lb.height, rb.height, `${s.zh} 镜像 height`);
        assert.ok(rb.x >= -0.01 && rb.x + rb.width <= W + 0.01, `${s.zh} 横向不越界`);
        assert.ok(rb.y >= -0.01 && rb.y + rb.height <= rightScene.height + 0.01, `${s.zh} 纵向不越界`);
      }
    }
  }
});
