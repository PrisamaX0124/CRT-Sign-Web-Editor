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
]) {
  (0, eval)(readFileSync(new URL('../js/' + file + '.js', import.meta.url), 'utf8'));
}

const S = globalThis.PlatformState;
const R = globalThis.PlatformRender;

const measure = (text, family, weight, size) => String(text).length * size * 0.9;
measure.ink = (text, family, weight, size) => ({
  abl: -size * 0.05,
  abr: measure(text, family, weight, size) - size * 0.05,
  adv: measure(text, family, weight, size),
});
measure.ascent = (text, family, weight, size) => size * 0.8;
measure.descent = (text, family, weight, size) => size * 0.1;

function inkBox(n) {
  const b = n.bounds;
  if (!b) return null;
  if (!n.matrix) return b;
  const m = n.matrix;
  const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]]
    .map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

function boxesOverlap(a, b, pad = 0) {
  return !(a.x + a.width <= b.x + pad || b.x + b.width <= a.x + pad || a.y + a.height <= b.y + pad || b.y + b.height <= a.y + pad);
}

function buildLine3AirportSample() {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|鱼洞|Yudong|2',
    '18|两路口|Lianglukou|1',
    '19|牛角沱|Niujiaotuo|2',
    '22|红旗河沟|Hongqihegou|6',
    '27|重庆北站南广场|Chongqing North Station South Square|10,环:#F2A900',
    '35|长福路|Changfulu',
    '38|双龙|Shuanglong',
    '39|碧津|Bijin',
    '40|江北机场T2航站楼|Jiangbei Airport T2 Terminal|10',
  ].join('\n'), 'chongqing');
  let state = S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '3', lineName: '3号线', color: '#003DA5', direction: 1, currentId: main[3].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '空港线', nameEn: 'Konggang Line', showBadge: true, color: '#003DA5',
    junctionId: main[7].id, // 39 碧津（非末站，但在主线右半侧）
    side: -1, // 用户为了缩短总长，自定义向左折返延伸
    stations: [
      { id: 'kg-1', code: '01', zh: '双凤桥', en: 'Shuangfengqiao', transfers: [] },
      { id: 'kg-2', code: '02', zh: '空港广场', en: 'Konggang Square', transfers: [] },
      { id: 'kg-3', code: '03', zh: '高堡湖', en: 'Gaobaohu', transfers: [] },
      { id: 'kg-4', code: '04', zh: '观月路', en: 'Guanyuelu', transfers: [] },
      { id: 'kg-5', code: '05', zh: '莲花', en: 'Lianhua', transfers: [] },
      { id: 'kg-6', code: '06', zh: '举人坝', en: 'Jurenba', transfers: [] },
    ],
  });
  return { state, main };
}

test('全线吊板行车方向检测：非末站引出支线（如3号线39碧津→空港线）自定义向左折返后，右行前往碧津时仍应染色，左行或已驶过时变灰', () => {
  const { state, main } = buildLine3AirportSample();

  // 1. 本站在 22 红旗河沟，向右行驶（往碧津/江北机场），空港线虽然折返向左，但在行车方向前方应染色
  const forwardScene = R.metrics(state, measure);
  assert.ok(forwardScene.nodes.some(n => n.attrs['data-role'] === 'branch-active-line'), '右行未驶过 39 碧津时，折返空港线应染色');
  const kgCircle = forwardScene.nodes.find(n => n.attrs['data-station-id'] === 'kg-1' && n.attrs['data-role'] === 'station-number');
  assert.equal(kgCircle.attrs.stroke, '#003DA5', '活动折返支线站号圆框应染色');

  // 2. 本站在 22 红旗河沟，向左行驶（往鱼洞，背离 39 碧津），空港线应变灰
  const backwardScene = R.metrics(S.settings(state, { direction: -1 }), measure);
  assert.equal(backwardScene.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '左行背离碧津时空港线不应染色');

  // 3. 本站在 40 江北机场T2，向右行驶（已驶过 39 碧津），空港线应变灰
  const passedScene = R.metrics(S.settings(state, { currentId: main[8].id, direction: 1 }), measure);
  assert.equal(passedScene.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '已驶过 39 碧津时空港线不应染色');
});

test('纵向线路图完整支持支线：单列左/单列右/双列均绘制圆弧拐臂与全部支线站、按方向染色、所有文字不越界不重叠', () => {
  const { state, main } = buildLine3AirportSample();
  for (const verticalVariant of ['left', 'right', 'double']) {
    const vState = S.settings(state, { mode: 'vertical', verticalVariant, direction: 1, currentId: main[5].id });
    const scene = R.metrics(vState, measure);

    // 应绘制支线弯臂路径和全部 6 个支线站点
    const branchBars = scene.nodes.filter(n => n.attrs['data-role'] === 'vertical-branch-bar');
    assert.ok(branchBars.length >= (verticalVariant === 'double' ? 2 : 1), `${verticalVariant} 应绘制支线竖带与圆弧拐臂`);
    for (let k = 1; k <= 6; k++) {
      const sid = 'kg-' + k;
      assert.ok(scene.stationIds.includes(sid), `${verticalVariant} stationIds 应包含支线站 ${sid}`);
      const zh = scene.nodes.filter(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'vertical-station-zh');
      assert.equal(zh.length, verticalVariant === 'double' ? 2 : 1, `${verticalVariant} 应绘制支线站 ${sid} 站名`);
    }

    // 双列中：仅上行（朝江北机场/碧津方向）列支线染色，下行（朝鱼洞）列支线保持灰色
    const activeBranches = scene.nodes.filter(n => n.attrs['data-role'] === 'vertical-branch-active-bar');
    assert.equal(activeBranches.length, 1, `${verticalVariant} 在当前行车方向下应有且仅有 1 条活动染色支线`);

    // 引出站（39 碧津）应自动为独立线路名支线「空港线」生成「换乘 [空港] 线 / Transfer Line」换乘信息
    const junctionId = main[7].id;
    const jBadge = scene.nodes.find(n => n.attrs['data-station-id'] === junctionId && n.attrs['data-role'] === 'vertical-transfer-text-badge');
    const jZh = scene.nodes.find(n => n.attrs['data-station-id'] === junctionId && n.attrs['data-role'] === 'vertical-transfer-text-zh');
    const jLabels = scene.nodes.filter(n => n.attrs['data-station-id'] === junctionId && n.attrs['data-role'] === 'vertical-transfer-label');
    assert.ok(jBadge && jZh && jZh.text === '空港', `${verticalVariant} 独立支线引出站应显示「空港」圆形换乘标`);
    assert.deepEqual(jLabels.map(n => n.label || n.text), ['线', 'Line'], `${verticalVariant} 独立文字支线引出站应显示「线 / Line」`);

    // 全部文本墨区不越出画布且位于顶栏下方
    scene.nodes.filter(n => n.bounds && !String(n.attrs['data-role'] || '').startsWith('vertical-title') && !String(n.attrs['data-role'] || '').startsWith('vertical-direction')).forEach(n => {
      const b = inkBox(n);
      assert.ok(b.x >= -0.5 && b.x + b.width <= scene.width + 0.5, `${verticalVariant} ${n.text || n.label} 横向越界: ${JSON.stringify(b)} / W=${scene.width}`);
      assert.ok(b.y >= 71.5 && b.y + b.height <= scene.height + 0.5, `${verticalVariant} ${n.text || n.label} 纵向越界: ${JSON.stringify(b)} / H=${scene.height}`);
    });

    // 同侧支线站名与同高主线站名（如 40 江北机场T2 与 01 双凤桥）不得重叠
    const mainEndZh = scene.nodes.filter(n => n.attrs['data-station-id'] === main[8].id && n.attrs['data-role'] === 'vertical-station-zh');
    const kgFirstZh = scene.nodes.filter(n => n.attrs['data-station-id'] === 'kg-1' && n.attrs['data-role'] === 'vertical-station-zh');
    for (const a of mainEndZh) {
      for (const b of kgFirstZh) {
        assert.equal(boxesOverlap(inkBox(a), inkBox(b)), false, `${verticalVariant} 主线末站名与支线首站名不得重叠`);
      }
    }

    // 引出站（39 碧津）与相邻站（38 双龙）站名及换乘信息不得重叠
    const jMainZh = scene.nodes.filter(n => n.attrs['data-station-id'] === main[7].id && (n.attrs['data-role'] === 'vertical-station-zh' || n.attrs['data-role'] === 'vertical-station-en'));
    const prevMainZh = scene.nodes.filter(n => n.attrs['data-station-id'] === main[6].id && (n.attrs['data-role'] === 'vertical-station-zh' || n.attrs['data-role'] === 'vertical-station-en'));
    for (const a of jMainZh) {
      for (const b of prevMainZh) {
        assert.equal(boxesOverlap(inkBox(a), inkBox(b)), false, `${verticalVariant} 引出站与相邻站站名不得重叠`);
      }
    }
    if (verticalVariant !== 'double') {
      assert.equal(jBadge.attrs.stroke, '#FFFFFF', `${verticalVariant} 单列横臂上的换乘圆标应带反白描边以保证辨识度`);
    }
  }
});

test('纵向线路图支持上下双向双支线：首端向下弯出与末端向上弯出互不越界、按各自方向独立染色', () => {
  const { state, main } = buildLine3AirportSample();
  const dual = S.addBranch(state, {
    name: '南延线', nameEn: 'South Extension', showBadge: true, color: '#007A33',
    junctionId: main[1].id, // 18 两路口（左半侧 -> travelDir = -1，向下弯出）
    side: -1,
    stations: [
      { id: 'se-1', code: '01', zh: '南延伸一站', en: 'South Ext 1', transfers: [] },
      { id: 'se-2', code: '02', zh: '南延伸二站', en: 'South Ext 2', transfers: [] },
    ],
  });
  for (const verticalVariant of ['left', 'double']) {
    const vState = S.settings(dual, { mode: 'vertical', verticalVariant, direction: 1, currentId: main[3].id });
    const scene = R.metrics(vState, measure);
    const branchBars = scene.nodes.filter(n => n.attrs['data-role'] === 'vertical-branch-bar');
    assert.equal(branchBars.length, verticalVariant === 'double' ? 4 : 2, `${verticalVariant} 双支线应全部绘制`);
    const activeBars = scene.nodes.filter(n => n.attrs['data-role'] === 'vertical-branch-active-bar');
    // 双列中左列朝上(dir=+1)仅空港线染色，右列朝下(dir=-1)仅南延线染色 -> 共2条活动支线；单列朝上仅空港线染色 -> 1条
    assert.equal(activeBars.length, verticalVariant === 'double' ? 2 : 1, `${verticalVariant} 上下双支线应按行车方向独立染色`);
    scene.nodes.filter(n => n.bounds && !String(n.attrs['data-role'] || '').startsWith('vertical-title') && !String(n.attrs['data-role'] || '').startsWith('vertical-direction')).forEach(n => {
      const b = inkBox(n);
      assert.ok(b.x >= -0.5 && b.x + b.width <= scene.width + 0.5, `${verticalVariant} 双支线节点横向越界`);
      assert.ok(b.y >= 71.5 && b.y + b.height <= scene.height + 0.5, `${verticalVariant} 双支线节点纵向越界`);
    });
  }
});
