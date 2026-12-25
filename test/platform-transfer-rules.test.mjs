import { createStationProject } from './station-data.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

for (const file of [
  'core',
  'platform/reference',
  'platform/vertical-reference',
  'platform/state',
  'platform/route',
  'platform/hanging',
  'platform/vertical',
  'platform/render',
  'platform/presets',
]) {
  (0, eval)(readFileSync(new URL('../js/' + file + '.js', import.meta.url), 'utf8'));
}

const Core = globalThis.SignCore;
const S = globalThis.PlatformState;
const R = globalThis.PlatformRender;
const Q = Math.SQRT1_2;

const measure = (text, family, weight, size) => String(text).length * size * 0.9;
measure.ink = (text, family, weight, size) => ({
  abl: -size * 0.05,
  abr: measure(text, family, weight, size) - size * 0.05,
  adv: measure(text, family, weight, size),
});
measure.ascent = (text, family, weight, size) => size * 0.8;
measure.descent = (text, family, weight, size) => size * 0.1;

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-5, `${msg || 'mismatch'}: ${a} != ${b}`);

test('环线黄 (#F2A900) 在换乘圆标、本站圆标与配色对比中应使用白色文字，明黄 (#FCD600) 仍为黑色', () => {
  assert.equal(Core.contrastTextColor('#F2A900'), '#FFFFFF', '重庆环线黄应配白色文字');
  assert.equal(Core.contrastTextColor('#FCD600'), '#000000', '上海 3 号线明黄仍应配黑色文字');
  assert.equal(Core.lineColorFor('环', 'chongqing')?.bg, '#F2A900');
  assert.equal(Core.lineColorFor('S1', 'beijing')?.bg, '#A45A2A');
  assert.equal(Core.lineColorFor('S1', 'chengdu')?.bg, '#A4D65E');

  const base = createStationProject(S);
  const id = base.stations[2].id;
  const state = S.patchStation(base, id, { transfers: [{ number: '0', color: '#F2A900' }] });
  const route = R.metrics(state, measure);
  const numNode = route.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-number');
  assert.ok(numNode);
  assert.equal(numNode.attrs.fill, '#FFFFFF', '全线吊板环线换乘线路号文字应为白色');
});

test('全线吊板 3–4 条换乘沿 45° 斜线与站名共线排布，不横向折行碰撞相邻站且不越出画布', () => {
  for (const direction of [-1, 1]) {
    for (const countT of [3, 4]) {
      for (const height of [192, 256]) {
        const base = createStationProject(S);
        const transfers = [
          { number: '2', color: '#007A33' },
          { number: '3', color: '#003DA5' },
          { number: '9', color: '#862041' },
          { type: 'text', nameZh: '国博', color: '#F67599' },
        ].slice(0, countT);
        const s1 = base.stations[2].id;
        const s2 = base.stations[3].id;
        let state = S.patchStation(base, s1, { transfers });
        state = S.patchStation(state, s2, { transfers: [{ number: '9', color: '#862041' }] });
        state = S.setHangingHeight(S.settings(state, { direction }), height);
        const scene = R.metrics(state, measure);

        const circles = scene.nodes.filter(
          n => n.attrs['data-station-id'] === s1 && ['transfer-circle', 'transfer-text-badge'].includes(n.attrs['data-role'])
        );
        assert.equal(circles.length, countT);

        // 所有圆沿 45° 斜线（与站名共线）单调向外排布且彼此无重叠
        for (let i = 1; i < circles.length; i++) {
          const prev = circles[i - 1].attrs;
          const curr = circles[i].attrs;
          const dx = curr.cx - prev.cx;
          const dy = curr.cy - prev.cy;
          assert.ok(dx * direction > 0, `第 ${i + 1} 个圆应沿行车方向斜向延伸，dx=${dx}, dir=${direction}`);
          assert.ok(dy > 0, `第 ${i + 1} 个圆应向下延伸，dy=${dy}`);
          near(Math.abs(dx), dy, `第 ${i + 1} 个圆与前一圆应严格保持 45° 共线`);
          assert.ok(Math.hypot(dx, dy) > prev.r + curr.r, '相邻换乘圆标不得重叠');
        }

        // 所有换乘圆标在画布内且不与相邻站点的换乘圆标碰撞
        const neighbor = scene.nodes.find(
          n => n.attrs['data-station-id'] === s2 && n.attrs['data-role'] === 'transfer-circle'
        ).attrs;
        for (const c of circles) {
          const a = c.attrs;
          assert.ok(a.cx - a.r >= 0 && a.cx + a.r <= scene.width, `换乘圆标横向越界: ${JSON.stringify(a)}`);
          assert.ok(a.cy - a.r >= 0 && a.cy + a.r <= scene.height, `换乘圆标纵向越界: ${JSON.stringify(a)}`);
          const distToNeighbor = Math.hypot(a.cx - neighbor.cx, a.cy - neighbor.cy);
          assert.ok(distToNeighbor > a.r + neighbor.r, `换乘圆标与邻站换乘圆标重叠: dist=${distToNeighbor}`);
        }

        // 多换乘不绘制「换乘 / Transfer」字样
        const captions = scene.nodes.filter(
          n => n.attrs['data-station-id'] === s1 && n.attrs['data-role'] === 'transfer-caption'
        );
        assert.equal(captions.length, 0);
      }
    }
  }
});

test('字母及字母+数字线路（S1、O、A、S12、APM 等）作为编号换乘完整展示且使用 Frutiger 字体', () => {
  const parsed = S.parseTransfers('S1:#A45A2A,O:#F2A900,A:#0057B8,S12:#007A33', 'beijing');
  assert.deepEqual(parsed.map(t => t.number), ['S1', 'O', 'A', 'S12']);
  assert.ok(parsed.every(t => t.type !== 'text'));

  // 带「号线/线」后缀的字母编号自动剥离后缀保留编号本身
  const withSuffix = S.parseTransfers('S1号线:#A45A2A,10号线', 'beijing');
  assert.deepEqual(withSuffix.map(t => t.number), ['S1', '10']);

  const base = createStationProject(S);
  const id = base.stations[2].id;
  const state = S.patchStation(base, id, { transfers: parsed });
  for (const mode of ['route', 'vertical']) {
    const scene = R.metrics(S.settings(state, { mode }), measure);
    const numRole = mode === 'route' ? 'transfer-number' : 'vertical-transfer-number';
    const circleRole = mode === 'route' ? 'transfer-circle' : 'vertical-transfer-circle';
    const nums = scene.nodes.filter(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === numRole);
    const circles = scene.nodes.filter(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === circleRole);
    assert.deepEqual(nums.map(n => n.text), ['S1', 'O', 'A', 'S12']);
    nums.forEach((n, idx) => {
      assert.equal(n.attrs['font-family'], Core.FONT_NUM, `${mode} ${n.text} 应使用 Frutiger 编号字体`);
      const c = circles[idx].attrs;
      const b = n.bounds;
      const corners = [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x + b.width, b.y + b.height],
        [b.x, b.y + b.height],
      ];
      for (const [px, py] of corners) {
        const m = n.matrix || [1, 0, 0, 1, 0, 0];
        const rx = m[0] * px + m[2] * py + m[4];
        const ry = m[1] * px + m[3] * py + m[5];
        assert.ok(Math.hypot(rx - c.cx, ry - c.cy) <= c.r + 1e-4, `${mode} ${n.text} 角点超出圆标边界`);
      }
    });
  }
});

test('全线吊板文字线路换乘采用球棍圆形：双字随行车方向斜向 45°，单字保持正向不旋转，仅绘制中文', () => {
  const base = createStationProject(S);
  const id = base.stations[2].id;
  for (const direction of [-1, 1]) {
    const state = S.settings(
      S.patchStation(base, id, { transfers: [{ type: 'text', nameZh: '国博', color: '#F67599' }] }),
      { direction }
    );
    const scene = R.metrics(state, measure);
    const badge = scene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-text-badge');
    const zh = scene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-text-zh');
    const en = scene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-text-en');
    assert.ok(badge && badge.tag === 'circle');
    assert.ok(zh && zh.text === '国博');
    assert.equal(en, undefined, '文字换乘不再绘制英文名');
    assert.ok(zh.matrix, '双字文字换乘应旋转 45°');
    near(zh.matrix[0], Q, 'cos(±45°)');
    near(zh.matrix[1], direction * Q, 'sin(dir * 45°)');
    near(zh.matrix[2], -direction * Q, '-sin(dir * 45°)');
    near(zh.matrix[3], Q, 'cos(±45°)');

    // 旋转后四角严格位于圆内
    const b = zh.bounds;
    const m = zh.matrix;
    for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]]) {
      const px = m[0] * x + m[2] * y + m[4];
      const py = m[1] * x + m[3] * y + m[5];
      assert.ok(Math.hypot(px - badge.attrs.cx, py - badge.attrs.cy) <= badge.attrs.r + 1e-4, '旋转后文字角点不得超出圆标');
    }

    // 单字文字换乘（如「环」）保持水平正立不倾斜
    const singleState = S.settings(
      S.patchStation(base, id, { transfers: [{ type: 'text', nameZh: '环', color: '#F2A900' }] }),
      { direction }
    );
    const singleScene = R.metrics(singleState, measure);
    const singleBadge = singleScene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-text-badge');
    const singleZh = singleScene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'transfer-text-zh');
    assert.ok(singleBadge && singleBadge.tag === 'circle');
    assert.ok(singleZh && singleZh.text === '环');
    assert.equal(singleZh.matrix, undefined, '单字文字换乘不应旋转 45°');
    assert.equal(singleZh.attrs.transform, undefined, '单字文字换乘不应设置旋转 transform');
    assert.equal(singleZh.attrs.fill, '#FFFFFF', '环线单字换乘文字应为白色');
  }
});

test('换乘限制：编号最多 4 字符、文字最多 2 个汉字、单站最多 4 条；旧存档超限自动平滑截断迁移', () => {
  // 批量解析严格校验
  assert.throws(() => S.parseTransfers('1,2,3,4,5', 'chongqing'), /4/);
  assert.throws(() => S.parseTransfers('12345', 'chongqing'), /4/);
  assert.throws(() => S.parseTransfers('S1234', 'chongqing'), /4/);
  assert.throws(() => S.parseTransfers('国博线', 'chongqing'), /2/);
  assert.throws(() => S.parseTransfers('机场线', 'chongqing'), /2/);
  assert.throws(() => S.parseTransfers('环~Loop:#F2A900', 'chongqing'));

  const valid = S.parseTransfers('1,S1,国博:#F67599,环:#F2A900', 'chongqing');
  assert.equal(valid.length, 4);
  assert.equal(valid[2].type, 'text');
  assert.equal(valid[2].nameZh, '国博');
  assert.equal(valid[2].nameEn, undefined);
  assert.equal(S.formatTransfers(valid), '1:#E4002B,S1:#424A52,国博:#F67599,环:#F2A900');

  // 旧存档兼容：超过 4 条截断为 4 条；文字超 2 字截断为前 2 个汉字并去除英文；旧文本存的字母编号自动迁移为编号线路
  const legacy = JSON.parse(S.serialize(createStationProject(S)));
  legacy.stations[0].transfers = [
    { number: '12345', color: '#E4002B' },
    { type: 'text', nameZh: 'S1', nameEn: 'Line S1', color: '#A45A2A' },
    { type: 'text', nameZh: '碧桐线', nameEn: 'Bitong Line', color: '#0057B8' },
    { type: 'text', nameZh: '机场线', nameEn: 'Airport Line', color: '#008C95' },
    { number: '9', color: '#862041' },
  ];
  const restored = S.deserialize(JSON.stringify(legacy));
  const ts = restored.stations[0].transfers;
  assert.equal(ts.length, 4, '旧存档超过 4 条换乘应截断保留前 4 条');
  assert.deepEqual(ts[0], { number: '1234', color: '#E4002B' });
  assert.deepEqual(ts[1], { number: 'S1', color: '#A45A2A' });
  assert.deepEqual(ts[2], { type: 'text', nameZh: '碧桐', color: '#0057B8' });
  assert.deepEqual(ts[3], { type: 'text', nameZh: '机场', color: '#008C95' });
});

test('纵向线路图：1–4 条换乘均保持单行大圆标不折行，且双线编号换乘显示「号线 / Line」', () => {
  const base = createStationProject(S);
  const sDual = base.stations[1].id;
  const sQuad = base.stations[2].id;
  const sMixedDual = base.stations[3].id;
  let state = S.patchStation(base, sDual, {
    transfers: [{ number: '1', color: '#E4002B' }, { number: '6', color: '#F67599' }],
  });
  state = S.patchStation(state, sQuad, {
    transfers: [
      { number: 'S1', color: '#F67599' },
      { number: '10', color: '#5F249F' },
      { type: 'text', nameZh: '国博', color: '#F67599' },
      { type: 'text', nameZh: '环', color: '#F2A900' },
    ],
  });
  state = S.patchStation(state, sMixedDual, {
    transfers: [{ number: '9', color: '#862041' }, { type: 'text', nameZh: '环', color: '#F2A900' }],
  });

  for (const verticalVariant of ['left', 'right', 'double']) {
    const scene = R.metrics(S.settings(state, { mode: 'vertical', verticalVariant }), measure);

    // 1. 双线编号换乘应绘制「号线 / Line」后缀，且位于第二个圆标右侧
    const dualCircles = scene.nodes.filter(n => n.attrs['data-station-id'] === sDual && n.attrs['data-role'] === 'vertical-transfer-circle');
    const dualLabels = scene.nodes.filter(n => n.attrs['data-station-id'] === sDual && n.attrs['data-role'] === 'vertical-transfer-label');
    assert.equal(dualCircles.length, 2);
    assert.deepEqual(dualLabels.map(n => n.label), ['号线', 'Line'], `${verticalVariant} 双线编号换乘应显示 号线/Line`);
    const labelLeft = Math.min(...dualLabels.map(n => n.bounds.x * n.matrix[0] + n.matrix[4]));
    assert.ok(labelLeft > dualCircles[1].attrs.cx + dualCircles[1].attrs.r, `${verticalVariant} 号线/Line 应位于第二个换乘圆标右侧`);

    // 2. 末项为文字线路的双线换乘显示「线 / Line」
    const mixedLabels = scene.nodes.filter(n => n.attrs['data-station-id'] === sMixedDual && n.attrs['data-role'] === 'vertical-transfer-label');
    assert.deepEqual(mixedLabels.map(n => n.label || n.text), ['线', 'Line'], `${verticalVariant} 末项为文字线路的双线换乘应显示 线/Line`);

    // 3. 四线换乘单行等高排布，圆标不折行、不缩成极小圆点且不越界
    const quadCircles = scene.nodes.filter(
      n => n.attrs['data-station-id'] === sQuad && ['vertical-transfer-circle', 'vertical-transfer-text-badge'].includes(n.attrs['data-role'])
    );
    assert.equal(quadCircles.length, 4);
    quadCircles.forEach((c, i) => {
      near(c.attrs.cy, quadCircles[0].attrs.cy, `${verticalVariant} 四线换乘应单行水平对齐`);
      assert.ok(c.attrs.r >= 13.5, `${verticalVariant} 四线换乘圆标应保持大尺寸，r=${c.attrs.r}`);
      if (i > 0) {
        assert.ok(c.attrs.cx - quadCircles[i - 1].attrs.cx > c.attrs.r + quadCircles[i - 1].attrs.r, `${verticalVariant} 相邻换乘圆标不得重叠`);
      }
      assert.ok(c.attrs.cx - c.attrs.r >= 0 && c.attrs.cx + c.attrs.r <= scene.width, `${verticalVariant} 四线换乘圆标不得越出画布`);
    });
    if (verticalVariant === 'double') {
      const el = scene.elements.find(e => e.key === 'vertical:transfer:' + sQuad);
      assert.ok(el.box.x > scene.columns[0].markerX + 22 && el.box.x + el.box.width < scene.columns[1].markerX - 22, '双列四线换乘须位于两列站号圆标之间');
    }
  }
});
