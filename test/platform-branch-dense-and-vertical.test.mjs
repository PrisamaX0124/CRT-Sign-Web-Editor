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

function nodeQuad(n) {
  const b = n.bounds;
  const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]];
  if (!n.matrix) return pts;
  const m = n.matrix;
  return pts.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
}

function polysOverlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
      const nx = -(p2[1] - p1[1]), ny = p2[0] - p1[0];
      if (!nx && !ny) continue;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of a) { const d = p[0] * nx + p[1] * ny; if (d < minA) minA = d; if (d > maxA) maxA = d; }
      for (const p of b) { const d = p[0] * nx + p[1] * ny; if (d < minB) minB = d; if (d > maxB) maxB = d; }
      if (maxA <= minB + 0.05 || maxB <= minA + 0.05) return false;
    }
  }
  return true;
}

test('支线回归斜臂延伸方向控制：末站引出可向左折返缩短总长并保持行车染色，双支线冲突联动或拒绝警告', () => {
  const base = createStationProject(S);
  const main = Array.from({ length: 32 }, (_, i) => ({
    id: 'm-' + i,
    code: String(i + 1).padStart(2, '0'),
    zh: '站点' + (i + 1),
    en: 'Station ' + (i + 1),
    unopened: false,
    transfers: [],
  }));
  let state = S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: 1, currentId: main[27].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '江跳线', nameEn: 'Jiangtiao Line', showBadge: true, color: '#0057B7',
    junctionId: main[31].id, side: 1,
    stations: Array.from({ length: 8 }, (_, i) => ({
      id: 'jt-' + i, code: String(i + 1).padStart(2, '0'), zh: '江跳' + (i + 1), en: 'Jiangtiao ' + (i + 1), unopened: false, transfers: [],
    })),
  });

  // 1. 允许将末站引出的支线手动切换为向左延伸（折返），状态不再强行覆写回 +1
  assert.equal(typeof S.tryPatchBranch, 'function', '应提供带冲突检测与联动的 tryPatchBranch');
  const foldedRes = S.tryPatchBranch(state, state.branches[0].id, { side: -1 });
  assert.equal(foldedRes.ok, true);
  assert.equal(foldedRes.state.branches[0].side, -1, '单支线末站折返方向应被保留');
  assert.equal(S.deserialize(S.serialize(foldedRes.state)).branches[0].side, -1, '序列化往返应保留用户选择的支线方向');

  // 折返后主线站距明显宽于向右展开，且终点直通折返支线在前进方向保持染色
  const expandedGeo = PlatformRoute.layout(state);
  const foldedGeo = PlatformRoute.layout(foldedRes.state);
  assert.ok(foldedGeo.pitch > expandedGeo.pitch * 1.12, `折返后站距应更宽：folded=${foldedGeo.pitch}, expanded=${expandedGeo.pitch}`);
  const foldedScene = R.metrics(foldedRes.state, measure);
  assert.ok(foldedScene.nodes.some(n => n.attrs['data-role'] === 'branch-active-line'), '末站终点引出的折返支线在行车前方应保持染色');

  // 2. 双支线冲突检测与联动：10 站短主线从 04 和 06 引出，不能设成相向打架，无法联动化解时应拒绝并给出明确原因
  const shortMain = main.slice(0, 10);
  let dual = S.settings(S.replaceStations(base, shortMain), {
    mode: 'route', direction: -1, currentId: shortMain[5].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  dual = S.addBranch(dual, {
    name: '支线A', junctionId: shortMain[3].id, side: -1,
    stations: [
      { id: 'da-1', code: '41', zh: '甲一站', en: 'A1', transfers: [] },
      { id: 'da-2', code: '42', zh: '甲二站', en: 'A2', transfers: [] },
      { id: 'da-3', code: '43', zh: '甲三站', en: 'A3', transfers: [] },
    ],
  });
  dual = S.addBranch(dual, {
    name: '支线B', junctionId: shortMain[5].id, side: 1,
    stations: [
      { id: 'db-1', code: '51', zh: '乙一站', en: 'B1', transfers: [] },
      { id: 'db-2', code: '52', zh: '乙二站', en: 'B2', transfers: [] },
      { id: 'db-3', code: '53', zh: '乙三站', en: 'B3', transfers: [] },
    ],
  });
  // 试图把靠左的支线 A 改成向右（会与 06 的支线 B 打架；即使把 B 翻成向左也会交叉），必须拒绝并给出警告文案
  const badFlip = S.tryPatchBranch(dual, dual.branches[0].id, { side: 1 });
  assert.equal(badFlip.ok, false, '相向交叉且无法联动的支线方向应被拒绝');
  assert.ok(badFlip.reason && badFlip.reason.length > 4, '应返回明确的中文警告提示');

  // 同站引出的两条支线，修改其中一条方向时应自动联动把另一条翻转到相反侧，避免打架
  let sameJ = S.settings(S.replaceStations(base, shortMain), { mode: 'route', direction: -1, currentId: shortMain[5].id });
  sameJ = S.addBranch(sameJ, { name: '左支', junctionId: shortMain[4].id, side: -1, stations: [{ id: 'sj-1', code: '41', zh: '左一', en: 'L1', transfers: [] }] });
  sameJ = S.addBranch(sameJ, { name: '右支', junctionId: shortMain[4].id, side: 1, stations: [{ id: 'sj-2', code: '51', zh: '右一', en: 'R1', transfers: [] }] });
  const linked = S.tryPatchBranch(sameJ, sameJ.branches[0].id, { side: 1 });
  assert.equal(linked.ok, true, '同站双支线翻转一条时应联动翻转另一条');
  assert.equal(linked.state.branches[0].side, 1);
  assert.equal(linked.state.branches[1].side, -1);
  assert.ok(linked.linkedBranchName === '右支', '应上报被联动调整的支线名称');
});

test('密集线路（32站主线 + 8站支线含长英文与本站）任意相邻站点 45° 站名墨区互不重叠', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|悦港北路|Yuegangbeilu', '02|悦港大道|Yuegang Avenue', '03|椿萱大道|Chunxuan Avenue', '04|中央公园西|Central Park West|10',
    '05|鲁家沟|Lujiagou', '06|甘悦大道|Ganyue Avenue', '07|玉河沟|Yuhegou', '08|园博中心|The EXPO Garden Center',
    '09|丹鹤|Danhe', '10|湖霞街|Huxiajie', '11|重光|Chongguang|15', '12|和睦路|Hemulu',
    '13|人和|Renhe', '14|幸福广场|Xingfu Square', '15|冉家坝|Ranjiaba|6,环:#F2A900', '16|大龙山|Dalongshan|6',
    '17|大石坝|Dashiba|4', '18|忠恕沱|Zhongshutuo', '19|红岩村|Hongyancun|9', '20|歇台子|Xietaizi|1,18',
    '21|石桥铺|Shiqiaopu|1', '22|石新路|Shixinlu', '23|巴山|Bashan', '24|凤西路|Fengxilu',
    '25|重庆西站|Chongqing West Railway Station|环:#F2A900', '26|华岩寺|Huayan Temple', '27|华成路|Huachenglu', '28|半山|Banshan',
    '29|中梁山|Zhongliangshan', '30|金建路|Jinjianlu', '31|华岩中心|Huayan Center|18', '32|跳磴|Tiaodeng',
  ].join('\n'), 'chongqing');
  const branchStops = [
    { id: 'jt-1', code: '01', zh: '石林寺', en: 'Shilinsi', transfers: [] },
    { id: 'jt-2', code: '02', zh: '九龙园', en: 'Jiulongyuan', transfers: [] },
    { id: 'jt-3', code: '03', zh: '双福', en: 'Shuangfu', transfers: [] },
    { id: 'jt-4', code: '04', zh: '享堂', en: 'Xiangtang', transfers: [] },
    { id: 'jt-5', code: '05', zh: '江津高铁', en: 'Jiangjin High-Speed Railway', transfers: [] },
    { id: 'jt-6', code: '06', zh: '圣泉寺', en: 'Shengquansi', transfers: [] },
    { id: 'jt-7', code: '07', zh: '几江', en: 'Jijiang', unopened: true, transfers: [] },
    { id: 'jt-8', code: '08', zh: '鼎山', en: 'Dingshan', unopened: true, transfers: [] },
  ];
  for (const direction of [1, -1]) {
    for (const branchSide of [1, -1]) {
      let state = S.settings(S.replaceStations(base, main), {
        mode: 'route', line: '5', color: '#00A3E0', direction, currentId: main[27].id,
        sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
      });
      state = S.addBranch(state, {
        name: '江跳线', nameEn: 'Jiangtiao Line', showBadge: true, color: '#0057B7',
        junctionId: main[31].id, side: branchSide, stations: branchStops,
      });
      const scene = R.metrics(state, measure);
      const checkGroup = (list, label) => {
        for (let i = 0; i < list.length - 1; i++) {
          const aNodes = scene.nodes.filter(n => n.attrs['data-station-id'] === list[i].id && ['name-zh', 'name-en'].includes(n.attrs['data-role']));
          const bNodes = scene.nodes.filter(n => n.attrs['data-station-id'] === list[i + 1].id && ['name-zh', 'name-en'].includes(n.attrs['data-role']));
          for (const an of aNodes) {
            for (const bn of bNodes) {
              assert.equal(
                polysOverlap(nodeQuad(an), nodeQuad(bn)),
                false,
                `${label} (dir=${direction}, side=${branchSide}) ${list[i].zh}(${an.attrs['data-role']}) 与 ${list[i + 1].zh}(${bn.attrs['data-role']}) 文字重叠`
              );
            }
          }
        }
      };
      checkGroup(main, '主线');
      checkGroup(branchStops, '支线');
    }
  }
});

test('纵向线路图换乘后缀按最右边一条线判定：编号线路显示「号线 / Line」，文字线路显示「线 / Line」', () => {
  const base = createStationProject(S);
  const cases = [
    { id: base.stations[0].id, transfers: [{ type: 'text', nameZh: '环', color: '#F2A900' }], expected: ['线', 'Line'] },
    { id: base.stations[1].id, transfers: [{ type: 'text', nameZh: '国博', color: '#F67599' }], expected: ['线', 'Line'] },
    { id: base.stations[2].id, transfers: [{ number: '9', color: '#862041' }, { type: 'text', nameZh: '环', color: '#F2A900' }], expected: ['线', 'Line'] },
    { id: base.stations[3].id, transfers: [{ type: 'text', nameZh: '环', color: '#F2A900' }, { number: '9', color: '#862041' }], expected: ['号线', 'Line'] },
    { id: base.stations[4].id, transfers: [{ number: 'S1', color: '#A45A2A' }], expected: ['号线', 'Line'] },
    { id: base.stations[5].id, transfers: [{ number: 'S1', color: '#A45A2A' }, { number: '10', color: '#5F249F' }, { type: 'text', nameZh: '国博', color: '#F67599' }, { type: 'text', nameZh: '环', color: '#F2A900' }], expected: ['线', 'Line'] },
    { id: base.stations[6].id, transfers: [{ type: 'text', nameZh: '环线', color: '#F2A900' }], expected: [] },
  ];
  let state = base;
  for (const c of cases) state = S.patchStation(state, c.id, { transfers: c.transfers });

  for (const verticalVariant of ['left', 'right', 'double']) {
    const scene = R.metrics(S.settings(state, { mode: 'vertical', verticalVariant }), measure);
    for (const c of cases) {
      const labels = scene.nodes.filter(n => n.attrs['data-station-id'] === c.id && n.attrs['data-role'] === 'vertical-transfer-label');
      const actual = labels.map(n => n.label || n.text);
      assert.deepEqual(actual, c.expected, `${verticalVariant} 站 ${c.id} 换乘后缀不符`);
      if (labels.length) {
        const badges = scene.nodes.filter(n => n.attrs['data-station-id'] === c.id && ['vertical-transfer-circle', 'vertical-transfer-text-badge'].includes(n.attrs['data-role']));
        const lastBadge = badges.at(-1).attrs;
        const labelLeft = Math.min(...labels.map(n => (n.matrix ? n.bounds.x * n.matrix[0] + n.matrix[4] : n.bounds.x)));
        assert.ok(labelLeft > lastBadge.cx + lastBadge.r, `${verticalVariant} 后缀应位于最右侧换乘圆标右侧`);
      }
    }
  }
});
