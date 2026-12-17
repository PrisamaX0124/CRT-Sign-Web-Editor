import { createStationProject } from './station-data.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const load = (path) => (0, eval)(readFileSync(new URL(path, import.meta.url), 'utf8'));
for (const path of [
  '../js/core.js', '../js/platform/reference.js', '../js/platform/vertical-reference.js',
  '../js/platform/state.js', '../js/platform/route.js', '../js/platform/hanging.js',
  '../js/platform/vertical.js', '../js/platform/render.js', '../js/platform/presets.js',
]) load(path);

const S = globalThis.PlatformState;
const R = globalThis.PlatformRender;
const P = globalThis.PlatformPresets;

const measure = (text, family, weight, size) => String(text).length * size * 0.9;
measure.ascent = (text, family, weight, size) => size * 0.8;
measure.descent = (text, family, weight, size) => size * 0.1;
measure.ink = (text, family, weight, size) => ({
  abl: -size * 0.05,
  abr: measure(text, family, weight, size) - size * 0.05,
  adv: measure(text, family, weight, size),
});

test('暂未开通状态：默认关闭、不可变更新，项目/预设/剪贴板/批量文本往返保留', () => {
  const base = createStationProject(S);
  assert.ok(base.stations.every(s => s.unopened === false), '已有站点默认应为已开通');
  const target = base.stations[2];
  const before = S.serialize(base);
  const next = S.patchStation(base, target.id, { unopened: true });
  assert.equal(S.serialize(base), before, '修改暂未开通状态不得改动旧状态');
  assert.equal(next.stations[2].unopened, true);

  const restored = S.deserialize(S.serialize(next));
  assert.equal(restored.stations[2].unopened, true);
  assert.equal(restored.stations[0].unopened, false);

  const preset = P.create(next, '含暂未开通');
  const loadedPreset = P.deserialize(P.serialize([preset]))[0];
  assert.equal(loadedPreset.state.stations[2].unopened, true);

  const clip = S.deserializeStations(S.serializeStations(next, [target.id]));
  assert.equal(clip.stations[0].station.unopened, true);
  const pasted = S.pasteStations(next, clip, 0);
  assert.equal(pasted.stations[0].unopened, true);

  const parsed = S.parseStations('01|首站|First||暂未开通\n02|次站|Second|1\n03|三站|Third|2|未开通', 'chongqing');
  assert.deepEqual(parsed.map(s => s.unopened), [true, false, true]);
  assert.throws(() => S.parseStations('01|首站|First||未知状态', 'chongqing'));
});

test('删除本站时若存在已开通站点，自动优先切到已开通站点', () => {
  let state = createStationProject(S);
  state = S.settings(state, { currentId: state.stations[1].id });
  state = S.patchStation(state, state.stations[2].id, { unopened: true });
  const after = S.removeStation(state, state.stations[1].id);
  const nextCurrent = after.stations.find(s => s.id === after.currentId);
  assert.equal(nextCurrent.unopened, false, '删除本站后应优先落到已开通站点');
  assert.equal(nextCurrent.id, state.stations[3].id);
});

test('全线吊板：暂未开通站点在编号处绘灰色实心圆形贴纸盖掉数字，保留站名与换乘', () => {
  let state = createStationProject(S);
  const ahead = state.stations[1];
  const passed = state.stations[6];
  state = S.patchStation(state, ahead.id, { unopened: true });
  state = S.patchStation(state, passed.id, { unopened: true });
  const scene = R.metrics(S.settings(state, { mode: 'route', direction: -1 }), measure);

  for (const station of [ahead, passed]) {
    const key = 'route:' + station.id;
    const nodes = scene.nodes.filter(n => n.attrs['data-element-key'] === key);
    const sticker = nodes.find(n => n.attrs['data-role'] === 'station-unopened');
    assert.ok(sticker, station.zh + ' 应绘制灰色圆形贴纸');
    assert.equal(sticker.tag, 'circle');
    assert.equal(sticker.attrs.fill, '#858585');
    assert.ok(sticker.attrs.r > 0);
    assert.equal(nodes.some(n => n.attrs['data-role'] === 'station-number'), false, '暂未开通站不应再画空心编号环');
    assert.equal(nodes.some(n => n.attrs['data-role'] === 'station-code'), false, '暂未开通站不应露出站号数字');
    assert.ok(nodes.some(n => n.attrs['data-role'] === 'name-zh'), '暂未开通站应保留中文站名');
  }

  const normalKey = 'route:' + state.stations[0].id;
  const normalNodes = scene.nodes.filter(n => n.attrs['data-element-key'] === normalKey);
  assert.ok(normalNodes.some(n => n.attrs['data-role'] === 'station-number'));
  assert.ok(normalNodes.some(n => n.attrs['data-role'] === 'station-code'));
  assert.equal(normalNodes.some(n => n.attrs['data-role'] === 'station-unopened'), false);
});

test('纵向线路图：单列与双列均在暂未开通站点编号处绘灰色圆形贴纸盖掉数字，且不与已驶过灰条融为一体', () => {
  let state = createStationProject(S);
  const ahead = state.stations[1];
  const passed = state.stations[6];
  state = S.patchStation(state, ahead.id, { unopened: true });
  state = S.patchStation(state, passed.id, { unopened: true });

  for (const variant of ['left', 'right', 'double']) {
    const scene = R.metrics(S.settings(S.setVerticalVariant(state, variant), { mode: 'vertical' }), measure);
    const sides = variant === 'double' ? ['left', 'right'] : [variant];
    for (const side of sides) {
      for (const station of [ahead, passed]) {
        const key = 'vertical:' + side + ':' + station.id;
        const nodes = scene.nodes.filter(n => n.attrs['data-element-key'] === key);
        const sticker = nodes.find(n => n.attrs['data-role'] === 'vertical-station-unopened');
        assert.ok(sticker, variant + ' ' + side + ' ' + station.zh + ' 应绘制灰色圆形贴纸');
        assert.equal(sticker.tag, 'circle');
        assert.equal(sticker.attrs.fill, '#858585');
        assert.notEqual(sticker.attrs.fill, state.muted, '灰色贴纸应与已驶过灰条区分开');
        assert.equal(nodes.some(n => n.attrs['data-role'] === 'vertical-station-code'), false, '应盖掉站点编号数字');
        assert.equal(nodes.some(n => n.attrs['data-role'] === 'vertical-station-circle'), false);
        assert.ok(nodes.some(n => n.attrs['data-role'] === 'vertical-station-zh'), '应保留站名');
      }
    }
  }
});

test('本站吊板：邻站计算自动跳过暂未开通站点，前方全未开通时按终点灰条处理', () => {
  let state = createStationProject(S);
  // currentId 为 stations[4]（第 5 站）
  const dir = 1;
  state = S.settings(state, { mode: 'station', direction: dir });
  state = S.patchStation(state, state.stations[5].id, { unopened: true });
  const near = S.neighbors(state);
  assert.equal(near.next.id, state.stations[6].id, '下一站应跳过暂未开通的 stations[5]');
  assert.equal(near.previous.id, state.stations[3].id);

  const scene = R.metrics(state, measure);
  const rightTexts = scene.nodes.filter(n => n.attrs['data-element-key'] === 'station:right').map(n => n.text);
  assert.deepEqual(rightTexts, [state.stations[6].zh, state.stations[6].en]);

  // 将前方所有站点均设为暂未开通
  for (let i = 5; i < state.stations.length; i++) {
    state = S.patchStation(state, state.stations[i].id, { unopened: true });
  }
  assert.equal(S.neighbors(state).next, null, '前方无已开通站时 next 应为空');
  const terminalScene = R.metrics(state, measure);
  const active = terminalScene.nodes.find(n => n.attrs['data-role'] === 'active-line');
  assert.equal(active.tag, 'rect', '前方全未开通时应绘灰色直角矩形');
  assert.equal(active.attrs.fill, state.muted);
  assert.equal(terminalScene.nodes.some(n => n.attrs['data-element-key'] === 'station:right'), false);
});
