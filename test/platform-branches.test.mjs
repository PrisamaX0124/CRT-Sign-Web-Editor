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
  'platform/information',
  'platform/render',
  'platform/presets',
  '../assets/platform-patterns',
  'platform/patterns',
]) {
  const path = file.startsWith('..') ? file + '.js' : '../js/' + file + '.js';
  (0, eval)(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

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

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || 'mismatch'}: ${a} != ${b}`);
const pts = (node) => node.attrs.points.split(' ').map(p => p.split(',').map(Number));

function buildLine6Sample() {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|茶园|Chayuan',
    '02|邱家湾|Qiujiawan',
    '03|长生桥|Changshengqiao',
    '04|刘家坪|Liujiaping',
    '05|上新街|Shangxinjie|环:#F2A900',
    '06|小什字|Xiaoshizi|1:#E4002B',
    '07|大剧院|Grand Theater|9:#862041',
    '08|江北城|Jiangbeicheng|9:#862041,环:#F2A900',
    '09|五里店|Wulidian|10:#5F249F',
    '10|红土地|Hongtudi',
  ].join('\n'), 'chongqing');
  let state = S.settings(S.replaceStations(base, main), {
    line: '6',
    lineName: '6号线',
    color: '#F67599',
    direction: -1,
    currentId: main[7].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '重庆东站支线',
    junctionId: main[3].id,
    side: -1,
    stations: [
      { id: 'b1-43', code: '43', zh: '百乐园', en: 'Baileyuan', transfers: [] },
      { id: 'b1-42', code: '42', zh: '桃花桥', en: 'Taohuaqiao', transfers: [] },
      { id: 'b1-41', code: '41', zh: '重庆东站', en: 'Chongqingdong Railway Station', transfers: [{ number: '24', color: '#808080' }, { number: '27', color: '#808080' }] },
    ],
  });
  return { state, main };
}

test('支线状态管理：每条线路最多两条支线，支持引出站、方向、增删站、倒序与序列化往返', () => {
  const base = createStationProject(S);
  const before = S.serialize(base);
  assert.deepEqual(base.branches, []);

  let state = S.addBranch(base, { junctionId: base.stations[2].id, side: -1, name: '支线A' });
  assert.equal(state.branches.length, 1);
  assert.equal(state.branches[0].junctionId, base.stations[2].id);
  assert.equal(state.branches[0].side, -1);
  assert.equal(S.serialize(base), before, 'addBranch 不得修改原状态');

  state = S.addBranch(state, { junctionId: base.stations[5].id, side: 1, name: '支线B' });
  assert.equal(state.branches.length, 2);

  // 超过两条支线应忽略
  const third = S.addBranch(state, { junctionId: base.stations[4].id, side: 1, name: '支线C' });
  assert.equal(third.branches.length, 2);

  // 往返序列化和预设保留支线
  assert.deepEqual(S.deserialize(S.serialize(state)), state);
  const preset = PlatformPresets.create(state, '双支线测试');
  assert.deepEqual(PlatformPresets.deserialize(PlatformPresets.serialize([preset]))[0].state, state);

  // 倒转主线站序时，支线延伸侧随之镜像翻转
  const reversed = S.reverseStations(state);
  assert.equal(reversed.branches[0].side, 1);
  assert.equal(reversed.branches[1].side, -1);
  assert.equal(reversed.branches[0].junctionId, base.stations[2].id);

  // 支线增站、改名、删除支线
  const branchId = state.branches[0].id;
  const added = S.addBranchStation(state, branchId);
  assert.equal(added.branches[0].stations.length, state.branches[0].stations.length + 1);
  const addedStation = added.branches[0].stations.at(-1);
  const patched = S.patchStation(added, addedStation.id, { zh: '支线新站', code: '49' });
  assert.equal(S.findStation(patched, addedStation.id).station.zh, '支线新站');

  // 删除支线若包含本站则切回引出站
  const onBranch = S.settings(patched, { currentId: addedStation.id });
  assert.equal(S.neighbors(onBranch).current.id, addedStation.id);
  const removed = S.removeBranch(onBranch, branchId);
  assert.equal(removed.branches.length, 1);
  assert.equal(removed.currentId, base.stations[2].id);
});

test('支线染色规则：仅当前行车方向可达的支线跟随主线染色，其余保持已驶过灰色', () => {
  const { state, main } = buildLine6Sample();

  // 1. 本站在 08 江北城，向左行驶(-1)，04 刘家坪支线向左(-1) -> 应染色
  const activeScene = R.metrics(state, measure);
  const activeBranchBar = activeScene.nodes.find(n => n.attrs['data-role'] === 'branch-active-line');
  assert.ok(activeBranchBar, '当前行车方向的支线应有活动染色带');
  assert.equal(activeBranchBar.attrs.fill, state.color);
  for (const id of ['b1-43', 'b1-42', 'b1-41']) {
    const circle = activeScene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'station-number');
    assert.equal(circle.attrs.stroke, state.color, `${id} 站号圆框应染色`);
  }

  // 2. 本站在 04 刘家坪（引出站本身），向左行驶(-1) -> 支线仍应染色
  const atJunction = R.metrics(S.settings(state, { currentId: main[3].id, direction: -1 }), measure);
  assert.ok(atJunction.nodes.some(n => n.attrs['data-role'] === 'branch-active-line'), '位于引出站且方向一致时支线应染色');

  // 3. 本站在 08 江北城，向右行驶(+1) -> 左侧支线不在行车方向，不染色
  const oppositeDir = R.metrics(S.settings(state, { currentId: main[7].id, direction: 1 }), measure);
  assert.equal(oppositeDir.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '反方向支线不应染色');
  for (const id of ['b1-43', 'b1-42', 'b1-41']) {
    const circle = oppositeDir.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === 'station-number');
    assert.notEqual(circle.attrs.stroke, state.color, `${id} 反方向时不应染色`);
  }

  // 4. 本站在 02 邱家湾（已驶过引出站 04），向左行驶(-1) -> 支线不可达，不染色
  const passedJunction = R.metrics(S.settings(state, { currentId: main[1].id, direction: -1 }), measure);
  assert.equal(passedJunction.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '已驶过引出站时支线不应染色');

  // 5. 本站在 02 邱家湾，向右行驶(+1) -> 支线延伸侧(-1)与行车方向(+1)相反，不染色
  const wrongSide = R.metrics(S.settings(state, { currentId: main[1].id, direction: 1 }), measure);
  assert.equal(wrongSide.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '支线朝向与行车方向相反时不应染色');

  // 6. 启用底纹时，活动支线也应用线路底纹
  const patterned = R.metrics(S.settings(state, { linePattern: { enabled: true, source: 'line-6' } }), measure);
  const activeBranchIndex = patterned.nodes.findIndex(n => n.attrs['data-role'] === 'branch-active-line');
  assert.ok(activeBranchIndex >= 0 && activeBranchIndex in patterned.patterns.sizes, '活动支线应铺设同款线路底纹');
});

test('有支线时全线吊板主线垫高，本站吊板保持原高度不随支线抬升', () => {
  const { state } = buildLine6Sample();
  const unbranched = S.removeBranch(state, state.branches[0].id);

  const unbranchedRoute = R.metrics(unbranched, measure);
  const branchedRoute = R.metrics(state, measure);
  const branchedStation = R.metrics(S.settings(state, { mode: 'station' }), measure);
  const unbranchedStation = R.metrics(S.settings(unbranched, { mode: 'station' }), measure);

  const unbranchedRouteBar = unbranchedRoute.nodes.find(n => n.attrs['data-role'] === 'passed-line');
  const branchedRouteBar = branchedRoute.nodes.find(n => n.attrs['data-role'] === 'passed-line');
  const branchedStationBar = branchedStation.nodes.find(n => n.attrs['data-role'] === 'passed-line');
  const unbranchedStationBar = unbranchedStation.nodes.find(n => n.attrs['data-role'] === 'passed-line');

  assert.ok(branchedRouteBar.attrs.y < unbranchedRouteBar.attrs.y - 10, '有支线时全线吊板主线应明显垫高');
  near(branchedStationBar.attrs.y, unbranchedStationBar.attrs.y, '本站吊板横线高度应保持稳定，不受支线垫高影响');
  assert.ok(branchedRouteBar.attrs.y / branchedRoute.height < branchedStationBar.attrs.y / branchedStation.height - 0.08, '有支线时全线吊板主线相对高度应高于本站吊板');
});

test('支线斜切角度与主线行车方向一致，支线球棍换乘柄更短且全部元素位于画布内', () => {
  const { state } = buildLine6Sample();
  const scene = R.metrics(state, measure);

  // 支线站点缺口与主线行车方向保持 45° 一致
  const branchNotch = scene.nodes.find(n => n.attrs['data-station-id'] === 'b1-42' && n.attrs['data-role'] === 'station-notch');
  assert.ok(branchNotch);
  const np = pts(branchNotch);
  near(np[3][0] - np[0][0], state.direction * (np[3][1] - np[0][1]), '支线站点缺口斜切角应与主线行车方向一致');

  // 支线换乘柄比主线更短，且圆标全部在画布内
  const mainBar = scene.nodes.find(n => n.attrs['data-role'] === 'passed-line').attrs;
  const branchBar = scene.nodes.find(n => n.attrs['data-role'] === 'branch-passed-line');
  assert.ok(branchBar);
  const mainTransferCircle = scene.nodes.find(n => n.attrs['data-station-id'] === state.stations[5].id && n.attrs['data-role'] === 'transfer-circle').attrs;
  const branchTransferCircles = scene.nodes.filter(n => n.attrs['data-station-id'] === 'b1-41' && n.attrs['data-role'] === 'transfer-circle');
  assert.equal(branchTransferCircles.length, 2);
  const mainDrop = mainTransferCircle.cy - (mainBar.y + mainBar.height);
  const branchBarBottom = branchBar.bounds.y + branchBar.bounds.height;
  const branchDrop = branchTransferCircles[0].attrs.cy - branchBarBottom;
  assert.ok(branchDrop < mainDrop, `支线球棍柄应更短：branchDrop=${branchDrop}, mainDrop=${mainDrop}`);

  // 全部站点与换乘圆标在画布内
  for (const el of scene.elements) {
    assert.ok(el.box.x >= -1 && el.box.x + el.box.width <= scene.width + 1, `${el.label} 横向越界: ${JSON.stringify(el.box)}`);
    assert.ok(el.box.y >= -1 && el.box.y + el.box.height <= scene.height + 1, `${el.label} 纵向越界: ${JSON.stringify(el.box)}`);
  }
});

test('支线单条换乘不绘制「换乘 / Transfer」字样，避免在下方狭小空间裁切', () => {
  const { state, main } = buildLine6Sample();
  const singleBranchTransfer = S.patchStation(state, 'b1-41', {
    transfers: [{ number: '1', color: '#E4002B' }],
  });
  const scene = R.metrics(singleBranchTransfer, measure);
  const branchTransferCircles = scene.nodes.filter(n => n.attrs['data-station-id'] === 'b1-41' && n.attrs['data-role'] === 'transfer-circle');
  const branchCaptions = scene.nodes.filter(n => n.attrs['data-station-id'] === 'b1-41' && n.attrs['data-role'] === 'transfer-caption');
  const mainCaptions = scene.nodes.filter(n => n.attrs['data-station-id'] === main[5].id && n.attrs['data-role'] === 'transfer-caption');
  assert.equal(branchTransferCircles.length, 1, '支线单条换乘仍应绘制圆标');
  assert.equal(branchCaptions.length, 0, '支线换乘不得绘制「换乘 / Transfer」字样');
  assert.equal(mainCaptions.length, 2, '主线单条换乘应保留「换乘 / Transfer」字样');
});

test('站台批量编辑适配支线：支持单独或联合编辑主线与支线，保留支线本站与引出站绑定', () => {
  const { state, main } = buildLine6Sample();
  const branchId = state.branches[0].id;
  // 1. 当本站位于支线时，批量编辑主线不应重置支线本站，且保留引出站关联
  const onBranch = S.settings(state, { currentId: 'b1-42' });
  const mainEdited = S.applyStationTable(onBranch, [
    '01|茶园|Chayuan',
    '02|邱家湾|Qiujiawan',
    '03|长生桥|Changshengqiao',
    '04|刘家坪|Liujiaping',
    '05|上新街|Shangxinjie|环:#F2A900',
  ].join('\n'));
  assert.equal(mainEdited.currentId, 'b1-42', '主线批量编辑不应覆盖位于支线的本站');
  assert.equal(mainEdited.branches[0].junctionId, main[3].id, '主线批量编辑应保留引出站绑定');

  // 2. 单独批量编辑支线站点：按编号和站名保留原 ID、更新换乘与开通状态，不影响主线与主线本站
  const branchEdited = S.applyStationTable(state, [
    '编号\t中文站名\t英文站名\t换乘线路\t状态',
    '43\t百乐园\tBaileyuan\t\t',
    '42\t桃花桥南\tTaohuaqiao South\t1\t暂未开通',
    '41\t重庆东站\tChongqingdong Railway Station\t24,27\t',
    '40\t东站延伸\tDongzhan Ext\t\t',
  ].join('\n'), branchId);
  assert.equal(branchEdited.stations.length, state.stations.length, '编辑支线不得改变主线站点');
  assert.equal(branchEdited.currentId, state.currentId, '编辑支线不得改变主线本站');
  assert.equal(branchEdited.branches[0].stations.length, 4);
  assert.equal(branchEdited.branches[0].stations[0].id, 'b1-43', '同号同名支线站应保留原 ID');
  assert.equal(branchEdited.branches[0].stations[1].id, 'b1-42', '同号改名支线站应保留原 ID');
  assert.equal(branchEdited.branches[0].stations[1].unopened, true);
  assert.equal(branchEdited.branches[0].stations[1].transfers[0].number, '1');

  // 3. 联合一次提交同时更新主线和支线（用于批量编辑弹窗内切换标签后一次应用）
  assert.equal(typeof S.applyStationTables, 'function', '应提供 applyStationTables 支持一次提交主线与支线');
  const combined = S.applyStationTables(onBranch, {
    main: '01|茶园|Chayuan\n04|刘家坪|Liujiaping\n08|江北城|Jiangbeicheng',
    branches: {
      [branchId]: '43|百乐园|Baileyuan\n42|桃花桥|Taohuaqiao\n41|重庆东站|Chongqingdong Railway Station',
    },
  });
  assert.equal(combined.stations.length, 3);
  assert.equal(combined.branches[0].stations.length, 3);
  assert.equal(combined.branches[0].junctionId, main[3].id);
  assert.equal(combined.currentId, 'b1-42');
});

test('双支线（左右两侧）与本站位于支线时均正常排版、染色且无越界', () => {
  const { state: oneBranch, main } = buildLine6Sample();
  const twoBranch = S.addBranch(oneBranch, {
    name: '国博支线',
    junctionId: main[7].id,
    side: 1,
    stations: [
      { id: 'b2-01', code: '51', zh: '欢乐谷', en: 'Happy Valley', transfers: [] },
      { id: 'b2-02', code: '52', zh: '国博中心', en: 'International Expo Center', transfers: [{ number: '10', color: '#5F249F' }] },
      { id: 'b2-03', code: '53', zh: '沙河坝', en: 'Shaheba', transfers: [] },
    ],
  });
  for (const currentId of [main[5].id, 'b1-42', 'b2-02']) {
    for (const direction of [-1, 1]) {
      const s = S.settings(twoBranch, { currentId, direction });
      for (const mode of ['route', 'station', 'information', 'vertical']) {
        const scene = R.metrics(S.settings(s, { mode }), measure);
        assert.ok(scene.nodes.length > 0);
        for (const el of scene.elements) {
          assert.ok(Number.isFinite(el.box.x) && Number.isFinite(el.box.y));
          if (mode === 'route') {
            assert.ok(el.box.x >= -2 && el.box.x + el.box.width <= scene.width + 2, `${mode}/${currentId}/${direction} ${el.label} x越界`);
            assert.ok(el.box.y >= -2 && el.box.y + el.box.height <= scene.height + 2, `${mode}/${currentId}/${direction} ${el.label} y越界`);
          }
        }
      }
    }
  }
});

test('文字线路换乘统一为球棍圆形标识，文字塞入圆内不溢出，全线吊板斜向45°与纵向线路图水平一致', () => {
  const base = createStationProject(S);
  const id = base.stations[2].id;
  for (const transferItem of [
    { type: 'text', nameZh: '环', color: '#F2A900' },
    { type: 'text', nameZh: '国博', color: '#F67599' },
    { type: 'text', nameZh: '环线', color: '#F2A900' },
  ]) {
    const state = S.patchStation(base, id, { transfers: [transferItem] });
    for (const mode of ['route', 'vertical']) {
      const scene = R.metrics(S.settings(state, { mode }), measure);
      const role = mode === 'route' ? 'transfer-text-badge' : 'vertical-transfer-text-badge';
      const badge = scene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === role);
      assert.ok(badge, `${mode} 应存在文字换乘标识`);
      assert.equal(badge.tag, 'circle', `${mode} 文字换乘应使用圆形而非方块`);

      // 与同位置数字换乘圆标同尺寸
      const numericScene = R.metrics(S.settings(S.patchStation(base, id, { transfers: [{ number: '1', color: '#E4002B' }] }), { mode }), measure);
      const numRole = mode === 'route' ? 'transfer-circle' : 'vertical-transfer-circle';
      const numCircle = numericScene.nodes.find(n => n.attrs['data-station-id'] === id && n.attrs['data-role'] === numRole);
      near(badge.attrs.r, numCircle.attrs.r, `${mode} 文字换乘圆半径应与数字换乘圆一致`);

      // 圆内文字四个角严格位于圆内
      const textNodes = scene.nodes.filter(n => n.attrs['data-station-id'] === id && /transfer-text-(zh|en)$/.test(n.attrs['data-role']));
      assert.equal(textNodes.length, 1);
      for (const t of textNodes) {
        assert.equal(t.attrs['font-family'], SignCore.FONT_ZH);
        const m = t.matrix || [1, 0, 0, 1, 0, 0];
        const b = t.bounds;
        const corners = [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x + b.width, b.y + b.height],
          [b.x, b.y + b.height],
        ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        for (const [px, py] of corners) {
          const dist = Math.hypot(px - badge.attrs.cx, py - badge.attrs.cy);
          assert.ok(dist <= badge.attrs.r + 1e-4, `${mode} ${t.text} 角点超出圆形边界: dist=${dist}, r=${badge.attrs.r}`);
        }
      }
    }
  }
});

test('终点或偏边引出长支线（如3号线+空港线）：压缩主线长度与间距、主支线等距，主线与支线分占两端对齐', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|鱼洞|Yudong',
    '02|金竹|Jinzhu',
    '03|鱼胡路|Yuhulu',
    '04|学堂湾|Xuetangwan',
    '05|大山村|Dashancun',
    '06|花溪|Huaxi',
    '07|岔路口|Chalukou',
    '08|九公里|Jiugongli',
    '09|麒龙|Qilong',
    '10|碧津|Bijin',
  ].join('\n'), 'chongqing');
  let state = S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '3',
    lineName: '3号线',
    color: '#003DA5',
    direction: 1,
    currentId: main[4].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '空港线',
    junctionId: main[9].id,
    side: 1,
    stations: [
      { id: 'kg-1', code: '41', zh: '双凤桥', en: 'Shuangfengqiao', transfers: [] },
      { id: 'kg-2', code: '42', zh: '空港广场', en: 'Konggang Square', transfers: [] },
      { id: 'kg-3', code: '43', zh: '高堡湖', en: 'Gaobaohu', transfers: [] },
      { id: 'kg-4', code: '44', zh: '观月路', en: 'Guanyuelu', transfers: [] },
      { id: 'kg-5', code: '45', zh: '莲花', en: 'Lianhua', transfers: [] },
      { id: 'kg-6', code: '46', zh: '举人坝', en: 'Jurenba', transfers: [] },
    ],
  });

  const geo = PlatformRoute.layout(state);
  const scene = R.metrics(state, measure);
  const bGeo = geo.branches[0];

  // 1. 主线应被压缩到左侧，末站碧津明显左移，不再硬拉到画布右端
  assert.ok(geo.positions[9] < geo.W * 0.68, `主线末站应左移压缩：${geo.positions[9]} / ${geo.W}`);
  // 2. 主线横带右端应随主线末站裁短，不得跨越右侧支线上方空区域
  const mainPassed = scene.nodes.find(n => n.attrs['data-role'] === 'passed-line').attrs;
  assert.ok(mainPassed.x + mainPassed.width < geo.W * 0.76, `主线横带应向右裁短：right=${mainPassed.x + mainPassed.width}, W=${geo.W}`);
  // 3. 主线与支线保持统一协调的站距
  near(bGeo.pitch, geo.pitch, '主线与长支线应共享统一站距');
  // 4. 主线首站对齐画布左缘，支线末端对齐画布右缘
  assert.ok(geo.positions[0] < geo.W * 0.16, `主线首站应靠近左缘：${geo.positions[0]}`);
  assert.ok(bGeo.positions[5] > geo.W * 0.84, `支线最末站应靠近右缘：${bGeo.positions[5]} / ${geo.W}`);
  // 5. 全部元素不越界，且当前方向支线染色
  assert.ok(scene.nodes.some(n => n.attrs['data-role'] === 'branch-active-line'));
  for (const el of scene.elements) {
    assert.ok(el.box.x >= -1 && el.box.x + el.box.width <= scene.width + 1, `${el.label} x越界`);
    assert.ok(el.box.y >= -1 && el.box.y + el.box.height <= scene.height + 1, `${el.label} y越界`);
  }

  // 6. 倒序并反转行车方向后（左端长支线），与右端长支线严格水平镜像对称
  const mirrored = S.settings(S.reverseStations(state), { direction: -1 });
  const mGeo = PlatformRoute.layout(mirrored);
  near(mGeo.pitch, geo.pitch, '左右长支线镜像后站距应一致');
  near(mGeo.positions[0] + geo.positions[9], geo.W, '镜像后主线首末站位置应严格对称');
  near(mGeo.branches[0].positions[5] + bGeo.positions[5], geo.W, '镜像后支线最末站位置应严格对称');
});

test('终点引出支线不产生主线突出多余段，折角外侧圆角内侧直角，且常规支线字号保持高可读比例', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|鱼洞|Yudong',
    '02|金竹|Jinzhu',
    '03|鱼胡路|Yuhulu',
    '04|学堂湾|Xuetangwan',
    '05|大山村|Dashancun',
    '06|花溪|Huaxi',
    '07|岔路口|Chalukou',
    '08|九公里|Jiugongli',
    '09|麒龙|Qilong',
    '10|碧津|Bijin',
  ].join('\n'), 'chongqing');
  let state = S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '3',
    lineName: '3号线',
    color: '#003DA5',
    direction: 1,
    currentId: main[4].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '空港线',
    nameEn: 'Konggang Line',
    showBadge: true,
    color: '#008C95',
    junctionId: main[9].id,
    side: 1,
    stations: [
      { id: 'kg2-1', code: '41', zh: '双凤桥', en: 'Shuangfengqiao', transfers: [] },
      { id: 'kg2-2', code: '42', zh: '空港广场', en: 'Konggang Square', transfers: [] },
      { id: 'kg2-3', code: '43', zh: '高堡湖', en: 'Gaobaohu', transfers: [] },
      { id: 'kg2-4', code: '44', zh: '观月路', en: 'Guanyuelu', transfers: [] },
      { id: 'kg2-5', code: '45', zh: '莲花', en: 'Lianhua', transfers: [] },
      { id: 'kg2-6', code: '46', zh: '举人坝', en: 'Jurenba', transfers: [] },
    ],
  });

  // 往返保留支线英文名、独立标牌开关和独立颜色
  assert.deepEqual(S.deserialize(S.serialize(state)), state);
  assert.equal(state.branches[0].nameEn, 'Konggang Line');
  assert.equal(state.branches[0].showBadge, true);
  assert.equal(state.branches[0].color, '#008C95');

  const scene = R.metrics(state, measure);
  const geo = PlatformRoute.layout(state);

  // 1. 支线折角应使用包含圆弧 (A) 的 path 绘制外侧圆角，且终点引出时主线无多余突出端头
  const branchActive = scene.nodes.find(n => n.attrs['data-role'] === 'branch-active-line');
  assert.ok(branchActive);
  assert.equal(branchActive.tag, 'path', '支线带应使用 path 以支持外侧圆角折角');
  assert.ok(branchActive.attrs.d.includes(' A '), '折角外侧应有圆弧圆角处理');
  const mainTipNodes = scene.nodes.filter(n => n.attrs['data-role'] === 'active-line');
  assert.equal(mainTipNodes.length, 0, '终点引出支线时主线末端不应再突出一块额外斜切端头');

  // 2. 支线独立颜色应作用于活动支线带、支线站号圆标和斜臂标牌；反方向时保持灰色
  assert.equal(branchActive.attrs.fill, '#008C95', '支线活动带应使用支线独立颜色');
  const branchCircle = scene.nodes.find(n => n.attrs['data-station-id'] === 'kg2-1' && n.attrs['data-role'] === 'station-number');
  assert.equal(branchCircle.attrs.stroke, '#008C95', '活动支线站号圆框应使用支线独立颜色');

  const oppositeScene = R.metrics(S.settings(state, { direction: -1 }), measure);
  assert.equal(oppositeScene.nodes.filter(n => n.attrs['data-role'] === 'branch-active-line').length, 0, '反方向时独立色支线仍不染色');

  // 3. 斜臂圆角矩形标牌：含中英文名称，沿 45° 支线斜臂旋转
  const badgeRect = scene.nodes.find(n => n.attrs['data-role'] === 'branch-badge');
  const badgeZh = scene.nodes.find(n => n.attrs['data-role'] === 'branch-badge-zh');
  const badgeEn = scene.nodes.find(n => n.attrs['data-role'] === 'branch-badge-en');
  assert.ok(badgeRect && badgeRect.tag === 'rect' && badgeRect.attrs.rx > 0, '独立文字支线应在斜臂上绘制圆角矩形标牌');
  assert.equal(badgeRect.attrs.fill, '#008C95');
  assert.ok(badgeZh && badgeZh.text === '空港线');
  assert.ok(badgeEn && badgeEn.text === 'Konggang Line');
  near(badgeRect.matrix[0], Q, '斜臂标牌应旋转 45°');
  near(badgeRect.matrix[1], Q, '右向支线斜臂标牌应为 +45°');

  // 4. 常规支线站名与站号圆标不应过度缩小（1280x256 下中文站名字号应 >= 15px，便于 Minecraft 辨识）
  const zhNames = scene.nodes.filter(n => n.attrs['data-role'] === 'name-zh' && n.attrs['font-weight'] === 400);
  assert.ok(zhNames.length >= 15);
  const minZhSize = Math.min(...zhNames.map(n => n.attrs['font-size']));
  assert.ok(minZhSize >= 14.5, `常规支线中文站名字号不应过小：minZhSize=${minZhSize}`);
  assert.ok(geo.textUnit / geo.u >= 0.82, `常规支线整体文字与站标比例应保持高可读性：${geo.textUnit / geo.u}`);
});

test('主线换乘与支线冲突时自动改为站名斜角外置圆标（无球棍、无换乘文字），不冲突站点保留球棍', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|起点|Start',
    '02|二站|Stop Two|1:#E4002B',
    '03|三站|Stop Three',
    '04|四站|Stop Four',
    '05|五站|Stop Five',
    '06|六站|Stop Six|1:#E4002B,6:#E5559B',
    '07|江磐|Jiangpan|2:#007A33',
    '08|世界树|World Tree|4:#008C95',
    '09|昭歌肠谷|Zhaoge Yanggu|9:#8B2635',
    '10|知云山|Zhiyun Mountain',
  ].join('\n'), 'chongqing');
  let state = S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '5',
    color: '#00A3E0',
    direction: 1,
    currentId: main[6].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  state = S.addBranch(state, {
    name: '支线一',
    junctionId: main[6].id,
    side: 1,
    stations: [
      { id: 'c1-1', code: '41', zh: '支线一站', en: 'Branch Stop 1', transfers: [] },
      { id: 'c1-2', code: '42', zh: '支线二站', en: 'Branch Stop 2', transfers: [] },
    ],
  });

  const scene = R.metrics(state, measure);
  const geo = PlatformRoute.layout(state);

  // 1. 冲突站点（07 江磐、08 世界树、09 昭歌肠谷）：改到站名左上角，无球棍、无「换乘 Transfer」
  for (const idx of [6, 7, 8]) {
    const sid = main[idx].id;
    const sticks = scene.nodes.filter(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'transfer-branch');
    const captions = scene.nodes.filter(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'transfer-caption');
    const circles = scene.nodes.filter(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'transfer-circle');
    assert.equal(sticks.length, 0, `${main[idx].zh} 冲突换乘不应再画球棍`);
    assert.equal(captions.length, 0, `${main[idx].zh} 外置换乘不应再画换乘 Transfer 字样`);
    assert.equal(circles.length, 1, `${main[idx].zh} 应绘制外置换乘圆标`);
    assert.equal(circles[0].attrs['data-transfer-placement'], 'inline');
    assert.ok(circles[0].attrs.cy < geo.y, `${main[idx].zh} 外置换乘圆标应位于主线上方`);
    assert.ok(circles[0].attrs.cx < geo.positions[idx], `${main[idx].zh} 右行时外置换乘圆标应位于站名左上角`);
    assert.ok(circles[0].attrs.cy - circles[0].attrs.r >= 0 && circles[0].attrs.cx - circles[0].attrs.r >= 0, `${main[idx].zh} 外置圆标不得越界`);
  }

  // 2. 远离支线的不冲突站点（02 二站）：保留标准球棍换乘
  const safeId = main[1].id;
  assert.equal(scene.nodes.filter(n => n.attrs['data-station-id'] === safeId && n.attrs['data-role'] === 'transfer-branch').length, 1, '未与支线冲突的主线站点应保留标准球棍换乘');

  // 3. 朝左支线（dir=-1, side=-1）：冲突主线站点的换乘圆标位于站名右上角
  let leftState = S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '5',
    color: '#00A3E0',
    direction: -1,
    currentId: main[6].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  leftState = S.addBranch(leftState, {
    name: '左支线',
    junctionId: main[3].id,
    side: -1,
    stations: [
      { id: 'c2-1', code: '41', zh: '左支一站', en: 'Left Stop 1', transfers: [] },
      { id: 'c2-2', code: '42', zh: '左支二站', en: 'Left Stop 2', transfers: [] },
    ],
  });
  const leftScene = R.metrics(leftState, measure);
  const leftGeo = PlatformRoute.layout(leftState);
  const leftCircle = leftScene.nodes.find(n => n.attrs['data-station-id'] === main[1].id && n.attrs['data-role'] === 'transfer-circle');
  assert.ok(leftCircle && leftCircle.attrs['data-transfer-placement'] === 'inline', '朝左支线上方冲突主线换乘应外置');
  assert.ok(leftCircle.attrs.cy < leftGeo.y && leftCircle.attrs.cx > leftGeo.positions[1], '朝左支线外置换乘圆标应位于站名右上角');
});

test('首站或末站引出支线时，主线尽头上端保持直折角无圆角，圆角仅保留在支线下端折角', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|起点|Start', '02|二站|Two', '03|三站|Three', '04|四站|Four', '05|五站|Five',
    '06|六站|Six', '07|七站|Seven', '08|八站|Eight', '09|九站|Nine', '10|知云山|Zhiyun Mountain',
  ].join('\n'), 'chongqing');
  const rightState = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: 1, currentId: main[4].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '末站支线', junctionId: main[9].id, side: 1,
    stations: [{ id: 't1', code: '41', zh: '支线一站', en: 'Branch 1', transfers: [] }],
  });
  const leftState = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: -1, currentId: main[4].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '首站支线', junctionId: main[0].id, side: -1,
    stations: [{ id: 't2', code: '41', zh: '支线一站', en: 'Branch 1', transfers: [] }],
  });

  for (const st of [rightState, leftState]) {
    const scene = R.metrics(st, measure);
    const mainBends = scene.nodes.filter(n => n.attrs['data-role'] === 'passed-line-bend' || (n.attrs['data-role'] === 'active-line-core' && n.tag === 'path'));
    assert.ok(mainBends.length > 0);
    for (const bend of mainBends) {
      assert.ok(!bend.attrs.d.includes(' A '), `主线尽头上端折角不应有圆角：${bend.attrs.d}`);
    }
    const branchActive = scene.nodes.find(n => n.attrs['data-role'] === 'branch-active-line');
    assert.ok(branchActive && branchActive.attrs.d.includes(' A '), '支线下端折角外侧仍应保留圆角');
  }
});

test('将引出支线的站点设为本站时，本站大圆已驶过侧下方不得露出多余线路色', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|起点|Start', '02|二站|Two', '03|三站|Three', '04|四站|Four', '05|五站|Five',
    '06|六站|Six', '07|江磐|Jiangpan', '08|世界树|World Tree', '09|昭歌肠谷|Zhaoge', '10|知云山|Zhiyun Mountain',
  ].join('\n'), 'chongqing');
  const termState = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: 1, currentId: main[9].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '末站支线', junctionId: main[9].id, side: 1,
    stations: [{ id: 'tb1', code: '41', zh: '支线一站', en: 'Branch 1', transfers: [] }],
  });

  const scene = R.metrics(termState, measure);
  const geo = PlatformRoute.layout(termState);
  const bGeo = geo.branches[0];
  const barBottom = geo.y + geo.barH;

  // 提取所有主线 active-line-core 节点在底边 (y + barH) 上的最左 x，不得侵入本站圆心左侧（已驶过侧）或暴露在 topInnerX 左侧
  const activeCores = scene.nodes.filter(n => n.attrs['data-role'] === 'active-line-core');
  for (const n of activeCores) {
    let coords = [];
    if (n.tag === 'polygon') {
      coords = pts(n);
    } else if (n.tag === 'path') {
      const nums = n.attrs.d.match(/-?[\d.]+/g).map(Number);
      for (let i = 0; i + 1 < nums.length; i += 2) coords.push([nums[i], nums[i + 1]]);
    } else if (n.tag === 'rect') {
      coords = [[n.attrs.x, n.attrs.y + n.attrs.height], [n.attrs.x + n.attrs.width, n.attrs.y + n.attrs.height]];
    }
    const bottomXs = coords.filter(([, cy]) => Math.abs(cy - barBottom) < 1e-3).map(([cx]) => cx);
    for (const bx of bottomXs) {
      assert.ok(bx >= bGeo.topInnerX - 0.5, `末站引出本站的底边染色不应伸出到本站圆下方左侧：bx=${bx}, topInnerX=${bGeo.topInnerX}, badgeX=${geo.badgeX}`);
    }
  }

  // 中间站引出支线设为本站（无换乘）时，底边染色同样不得侵入已驶过侧（badgeX 左侧）
  const midState = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: 1, currentId: main[6].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '中站支线', junctionId: main[6].id, side: 1,
    stations: [{ id: 'mb1', code: '41', zh: '支线一站', en: 'Branch 1', transfers: [] }],
  });
  const midScene = R.metrics(midState, measure);
  const midGeo = PlatformRoute.layout(midState);
  const midBarBottom = midGeo.y + midGeo.barH;
  const midCore = midScene.nodes.find(n => n.attrs['data-role'] === 'active-line-core');
  assert.ok(midCore);
  const midBottomXs = (midCore.tag === 'polygon' ? pts(midCore) : [[midCore.attrs.x, midBarBottom]])
    .filter(([, cy]) => Math.abs(cy - midBarBottom) < 1e-3).map(([cx]) => cx);
  for (const bx of midBottomXs) {
    assert.ok(bx >= midGeo.badgeX - 0.5, `有支线时本站大圆已驶过侧下方不应露出线路色：bx=${bx}, badgeX=${midGeo.badgeX}`);
  }
});

test('支线斜臂始终与列车行驶方向一致：右行左支线与左行右支线沿行车方向斜下再折返', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|一叶洲保护区|Yiyezhou Nature Reserve',
    '02|鎏沙|Liusha',
    '03|袭山|Xishan',
    '04|洲韵佳园|Zhouyun Community|6:#E5559B',
    '05|滚线洲|Rolling Line Park|10:#5F249F',
    '06|开先广场|Kaixian Plaza|1:#E4002B',
    '07|江磐|Jiangpan|5:#00A3E0',
    '08|祺轩山|Qixuan Mountain|3:#003DA5',
    '09|北陵|Beiling|6:#E5559B',
    '10|上岩|Shangyan|9:#8B2635',
  ].join('\n'), 'chongqing');
  const rightDirLeftBranch = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '2',
    color: '#007A33',
    direction: 1,
    currentId: main[3].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '支线一',
    nameEn: 'Branch 1',
    showBadge: true,
    junctionId: main[3].id,
    side: -1,
    stations: [
      { id: 'fb-41', code: '41', zh: '支线一站', en: 'Branch Stop 1', transfers: [] },
      { id: 'fb-42', code: '42', zh: '支线二站', en: 'Branch Stop 2', transfers: [] },
      { id: 'fb-43', code: '43', zh: '新支线站', en: 'New Branch Stop', transfers: [] },
    ],
  });

  const geo = PlatformRoute.layout(rightDirLeftBranch);
  const bGeo = geo.branches[0];
  const scene = R.metrics(rightDirLeftBranch, measure);

  // 1. 右行(dir=1)左支线(side=-1)：斜臂必须向右下方(\)延伸再折返向左，而非向左上斜切
  assert.equal(bGeo.isFoldBack, true, '行车方向与支线侧相反时应启用折返几何');
  assert.ok(bGeo.elbowBotX > bGeo.topOuterX, `右行左支线斜臂外沿应向右下延伸：topOuterX=${bGeo.topOuterX}, elbowBotX=${bGeo.elbowBotX}`);
  assert.ok(bGeo.elbowX > bGeo.topInnerX, `右行左支线斜臂内沿应向右下延伸：topInnerX=${bGeo.topInnerX}, elbowX=${bGeo.elbowX}`);
  near(bGeo.elbowBotX - bGeo.topOuterX, bGeo.y - geo.y, '斜臂外沿应保持严格 45° 向右下倾斜');
  assert.ok(bGeo.outerTipX < bGeo.elbowX, '支线水平段应从折返点向左延伸');

  // 2. 折返外角保持圆角，且斜臂标牌角度与行车方向一致(+45°)
  const branchPassed = scene.nodes.find(n => n.attrs['data-role'] === 'branch-passed-line');
  assert.ok(branchPassed && branchPassed.attrs.d.includes(' A '), '折返支线外侧折角应保留平滑圆角');
  const badge = scene.nodes.find(n => n.attrs['data-role'] === 'branch-badge');
  assert.ok(badge, '折返支线应正常绘制斜臂线路牌');
  near(badge.matrix[0], Q, '右行折返斜臂标牌 m[0]');
  near(badge.matrix[1], Q, '右行折返斜臂标牌应为 +45°');

  // 3. 04 洲韵佳园的 6 号线换乘不再压盖右下斜臂，自动外置到站名左上角
  const jTransferSticks = scene.nodes.filter(n => n.attrs['data-station-id'] === main[3].id && n.attrs['data-role'] === 'transfer-branch');
  const jTransferCircle = scene.nodes.find(n => n.attrs['data-station-id'] === main[3].id && n.attrs['data-role'] === 'transfer-circle');
  assert.equal(jTransferSticks.length, 0, '引出站换乘与折返斜臂冲突时不应再画球棍压盖');
  assert.ok(jTransferCircle && jTransferCircle.attrs['data-transfer-placement'] === 'inline', '冲突换乘应外置至站名左上角');

  // 4. 本站位于折返支线上且朝主线行驶（42 -> 41 -> 04 -> 10）时，局部入主线染色与圆角正常且无越界
  const inwardScene = R.metrics(S.settings(rightDirLeftBranch, { currentId: 'fb-42' }), measure);
  const inwardActive = inwardScene.nodes.find(n => n.attrs['data-role'] === 'branch-active-line');
  assert.ok(inwardActive && inwardActive.attrs.d.includes(' A '), '折返支线驶入主线的活动段应含平滑圆角');
  for (const el of inwardScene.elements) {
    assert.ok(el.box.x >= -1 && el.box.x + el.box.width <= inwardScene.width + 1, `折返入主线 ${el.label} x越界`);
    assert.ok(el.box.y >= -1 && el.box.y + el.box.height <= inwardScene.height + 1, `折返入主线 ${el.label} y越界`);
  }

  // 5. 镜像场景：左行(dir=-1)右支线(side=1)，斜臂应向左下方(/)延伸再折返向右，斜臂标牌为 -45°
  const leftDirRightBranch = S.addBranch(S.settings(S.replaceStations(base, main), {
    mode: 'route',
    line: '2',
    color: '#007A33',
    direction: -1,
    currentId: main[6].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  }), {
    name: '右折支线',
    nameEn: 'Right Fold Branch',
    showBadge: true,
    junctionId: main[6].id,
    side: 1,
    stations: [
      { id: 'fbr-41', code: '41', zh: '支线一站', en: 'Branch Stop 1', transfers: [] },
      { id: 'fbr-42', code: '42', zh: '支线二站', en: 'Branch Stop 2', transfers: [] },
    ],
  });
  const lGeo = PlatformRoute.layout(leftDirRightBranch);
  const lbGeo = lGeo.branches[0];
  const lScene = R.metrics(leftDirRightBranch, measure);
  assert.equal(lbGeo.isFoldBack, true);
  assert.ok(lbGeo.elbowBotX < lbGeo.topOuterX, '左行右支线斜臂外沿应向左下延伸');
  assert.ok(lbGeo.outerTipX > lbGeo.elbowX, '左行右支线水平段应从折返点向右延伸');
  const lBadge = lScene.nodes.find(n => n.attrs['data-role'] === 'branch-badge');
  near(lBadge.matrix[1], -Q, '左行折返斜臂标牌应为 -45°');
  for (const idx of [6, 7]) {
    const sid = main[idx].id;
    assert.equal(lScene.nodes.filter(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'transfer-branch').length, 0, `${main[idx].zh} 位于左行右折支线上方，换乘不应再画球棍穿插支线站名`);
    const c = lScene.nodes.find(n => n.attrs['data-station-id'] === sid && n.attrs['data-role'] === 'transfer-circle');
    assert.ok(c && c.attrs['data-transfer-placement'] === 'inline' && c.attrs.cx > lGeo.positions[idx], `${main[idx].zh} 换乘圆标应外置到站名右上角`);
  }
  const fbr42Box = lScene.elements.find(e => e.stationId === 'fbr-42').box;
  const main8Box = lScene.elements.find(e => e.stationId === main[8].id).box;
  assert.ok(main8Box.x >= fbr42Box.x + fbr42Box.width - 0.5 || lScene.nodes.filter(n => n.attrs['data-station-id'] === main[8].id && n.attrs['data-role'] === 'transfer-branch').length === 0,
    `${main[8].zh} 换乘不得与支线二站重叠`);
  assert.equal(lScene.nodes.filter(n => n.attrs['data-station-id'] === main[5].id && n.attrs['data-role'] === 'transfer-branch').length, 1, '折返斜臂外侧不受影响的主线站点应保留球棍换乘');
});

test('双支线始终自动分居左右且共用同一支线层（最多两层横线、避免三层或交叉），并支持支线站拖拽重排', () => {
  const base = createStationProject(S);
  const main = S.parseStations([
    '01|松林|Songlin', '02|二站|Two', '03|三站|Three', '04|阿罗|Aluo', '05|五站|Five',
    '06|音杉|Yinshan', '07|江磐|Jiangpan', '08|八站|Eight', '09|九站|Nine', '10|知云山|Zhiyun',
  ].join('\n'), 'chongqing');
  let st = S.settings(S.replaceStations(base, main), {
    mode: 'route', line: '5', color: '#00A3E0', direction: -1, currentId: main[5].id,
    sizes: { ...base.sizes, route: { width: 1280, height: 256 } },
  });
  // 即使试图给两个支线指定相反或冲突的 side（如 04 往右、06 往左），状态层也应自动收敛为 04 往左、06 往右
  st = S.addBranch(st, {
    name: '支线一', junctionId: main[3].id, side: 1,
    stations: [
      { id: 's1-1', code: '41', zh: '支线一站', en: 'Branch 1', transfers: [] },
      { id: 's1-2', code: '42', zh: '支线二站', en: 'Branch 2', transfers: [] },
      { id: 's1-3', code: '43', zh: '支线三站', en: 'Branch 3', transfers: [] },
    ],
  });
  st = S.addBranch(st, {
    name: '支线二', junctionId: main[5].id, side: -1,
    stations: [
      { id: 's2-1', code: '51', zh: '二支一站', en: 'Branch B1', transfers: [] },
      { id: 's2-2', code: '52', zh: '二支二站', en: 'Branch B2', transfers: [] },
    ],
  });

  assert.equal(st.branches[0].side, -1, '靠左引出站的双支线应自动向左延伸');
  assert.equal(st.branches[1].side, 1, '靠右引出站的双支线应自动向右延伸');

  const geo = PlatformRoute.layout(st);
  assert.equal(geo.branches[0].tier, 0);
  assert.equal(geo.branches[1].tier, 0, '双支线必须共用同一层横线，全图最多两层横线');
  near(geo.branches[0].y, geo.branches[1].y, '双支线纵坐标应处于同一横线层');

  // 支线站点拖拽重排（不可变）
  assert.equal(typeof S.reorderBranchStation, 'function');
  const reordered = S.reorderBranchStation(st, st.branches[0].id, 's1-1', 3);
  assert.deepEqual(reordered.branches[0].stations.map(s => s.id), ['s1-2', 's1-3', 's1-1']);
  assert.deepEqual(st.branches[0].stations.map(s => s.id), ['s1-1', 's1-2', 's1-3'], '原状态应保持不可变');
});


