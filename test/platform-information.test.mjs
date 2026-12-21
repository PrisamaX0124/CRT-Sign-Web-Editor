import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../js/core.js';
import '../js/platform/state.js';
import '../js/platform/batch.js';
import '../assets/platform-patterns.js';
import '../js/platform/patterns.js';
import '../js/platform/information.js';
import '../js/platform/render.js';

const project = PlatformState.create();
function information(variant) {
  return PlatformState.settings(project, { mode: 'information', informationVariant: variant });
}

test('本站信息两款按原图尺寸保存，不改变吊板尺寸', () => {
  for (const [variant, width, height] of [['wall', 512, 640], ['narrow', 192, 1280]]) {
    const state = PlatformState.deserialize(PlatformState.serialize(information(variant)));
    assert.equal(state.mode, 'information');
    assert.deepEqual(state.sizes.information, { width, height });
    assert.deepEqual(state.sizes.station, project.sizes.station);
    assert.equal(state.informationVariant, variant);
  }
});

test('本站信息批量生成时每站只出一张，不区分方向', () => {
  const plan = PlatformBatch.createPlan(information('narrow'), [project.currentId], 'information', 'both');
  assert.equal(plan.results.length, 1);
  assert.match(plan.results[0].filename, /本站信息.*纵向/);
  assert.equal(PlatformBatch.oppositeResult(plan, plan.results[0]), undefined);
});

function measure(value, family, weight, size) {
  return Array.from(value).length * size * 0.8;
}
measure.ink = (...args) => ({ abl: 0, abr: measure(...args) });
measure.ascent = (value, family, weight, size) => size * 0.75;
measure.descent = (value, family, weight, size) => size * 0.15;
function find(scene, role) {
  return scene.nodes.filter(node => node.attrs['data-role'] === 'information-' + role);
}

test('旧项目默认使用横向，不带参考图底纹和示例内容', () => {
  const legacy = structuredClone(project);
  delete legacy.informationVariant;
  delete legacy.sizes.information;
  const state = PlatformState.deserialize(JSON.stringify(legacy));
  assert.equal(state.informationVariant, 'wall');
  assert.equal(state.linePattern.enabled, false);
  assert.equal(state.stations[0].zh, '新站点');
  assert.equal(state.stations[0].code, '01');
});

for (const variant of ['wall', 'narrow']) {
  const label = variant === 'wall' ? '横向' : '纵向';
  test(label + '读取本站双语名称、线路号、站号和配色', () => {
    const stations = PlatformState.parseStations('01|南门|South Gate\n09|滨江路|River Road');
    const state = PlatformState.settings(information(variant), { stations, currentId: stations[1].id, color: '#456789', line: '12号线' });
    const scene = PlatformRender.metrics(state, measure);
    assert.equal(find(scene, 'chinese').map(node => node.text).join(''), '滨江路');
    assert.equal(find(scene, 'english').map(node => node.text).join(' '), 'River Road');
    assert.equal(find(scene, 'line')[0].text, '12');
    assert.equal(find(scene, 'code')[0].text, '09');
    assert.equal(find(scene, 'band')[0].attrs.fill, '#456789');
    assert.equal(find(scene, 'band').length, variant === 'wall' ? 2 : 1);
    assert.equal(!!find(scene, 'english')[0].attrs.transform, variant === 'narrow');
    assert.equal(scene.patterns, undefined);
    assert.ok(scene.usedFonts.zh600 && scene.usedFonts.zh700 && scene.usedFonts.num400);
  });
  test(label + '仅对色带使用已有底纹，文字线路和字母站号均可显示', () => {
    const state = information(variant);
    const next = PlatformState.settings(PlatformState.patchStation(state, state.currentId, { code: 'A03' }),
      { line: '环线', linePattern: { enabled: true, source: 'line-1' } });
    const scene = PlatformRender.metrics(next, measure);
    assert.equal(find(scene, 'line')[0].text, '环线');
    assert.equal(find(scene, 'code')[0].text, 'A03');
    assert.equal(new Set(Object.values(scene.patterns.sizes)).size, 1);
    assert.equal(Object.keys(scene.patterns.sizes).length, find(scene, 'band').length);
  });
  test(label + '长站名、单语、空站名和极端字号均在牌面内', () => {
    for (const [zh, en] of [['站'.repeat(80), 'Central Station '.repeat(10)], ['', 'West'], ['车站', ''], ['', ''], ['甲', 'X'.repeat(160)]]) {
      for (const fontScale of [0.7, 1.4]) {
        const state = information(variant);
        const scene = PlatformRender.metrics(PlatformState.settings(PlatformState.patchStation(state, state.currentId, { zh, en }), { fontScale }), measure);
        for (const { box } of scene.elements) {
          assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= scene.width && box.y + box.height <= scene.height);
        }
        const lines = find(scene, 'english');
        assert.ok(lines.length <= (variant === 'wall' ? 2 : 1));
      }
    }
  });
}
test('两款微调和本站吊板互相独立，切换后保留', () => {
  const state = PlatformState.nudgeElement(information('wall'), 'information:wall:badge', 4, 8);
  const scene = PlatformRender.metrics(state, measure);
  assert.equal(find(scene, 'badge')[0].attrs.transform.trim(), 'translate(4 8)');
  assert.equal(find(PlatformRender.metrics(PlatformState.settings(state, { informationVariant: 'narrow' }), measure), 'badge')[0].attrs.transform, undefined);
  assert.equal(state.adjustments['station:badge'], undefined);
  assert.equal(PlatformState.setHangingLength(state, 8), state);
  assert.equal(PlatformState.setHangingHeight(state, 256), state);
});

function resize(state, height) {
  return PlatformState.settings(state, { sizes: { ...state.sizes, information: { width: 192, height } } });
}

test('纵向高度独立保存，切换到横向并重新打开后仍能恢复', () => {
  const vertical = resize(information('narrow'), 896);
  assert.deepEqual(vertical.sizes.information, { width: 192, height: 896 });
  const horizontal = PlatformState.settings(vertical, { informationVariant: 'wall' });
  assert.deepEqual(horizontal.sizes.information, { width: 512, height: 640 });
  const restored = PlatformState.deserialize(PlatformState.serialize(horizontal));
  assert.deepEqual(PlatformState.settings(restored, { informationVariant: 'narrow' }).sizes.information, vertical.sizes.information);
  assert.deepEqual(vertical.sizes.vertical, project.sizes.vertical);
});

test('纵向高度按像素取整并限制范围，短牌也能容纳站号和站名', () => {
  for (const [input, height] of [[80, 128], [320, 320], [768.6, 769], [9000, 8192]]) {
    const state = resize(information('narrow'), input);
    const scene = PlatformRender.metrics(state, measure);
    assert.equal(scene.output.height, height);
    const [title, badge] = scene.elements.map(item => item.box);
    assert.ok(badge.y + badge.height <= title.y && title.y + title.height <= height);
  }
});
