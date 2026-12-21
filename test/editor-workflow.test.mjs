import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../js/core.js';
import '../js/icons.js';
import '../js/directions.js';
import '../assets/platform-patterns.js';
import '../js/platform/patterns.js';
import '../js/platform/state.js';
import '../js/transfer/state.js';
import '../js/editor-workflow.js';

test('表格可带标题和空白列，保留编号、颜色和开通状态', () => {
  const stations = PlatformState.parseStations('编号\t中文站名\t英文站名\t换乘线路\t状态\r\n01\t甲\t\t1 : #123456\t暂未开通\r\n02\t乙\tB\t\t');
  assert.equal(stations.length, 2);
  assert.equal(stations[0].code, '01');
  assert.equal(stations[0].unopened, true);
  assert.equal(stations[0].transfers[0].number, '1');
  assert.equal(stations[1].en, 'B');
});
test('过长的站点编号必须报错', () => assert.throws(() => PlatformState.parseStations('123456789|甲'), /编号/));
test('重复编号按原站名区分，保留本站和位置', () => {
  const stations = PlatformState.parseStations('01|甲\n01|乙');
  const currentId = stations[1].id;
  const project = PlatformState.settings(PlatformState.create(), { stations, currentId, adjustments: { ['route:' + currentId]: { x: 10, y: 0 } } });
  const next = PlatformState.applyStationTable(project, '01\t乙\tB\n01\t甲');
  assert.equal(next.currentId, currentId);
  assert.equal(next.stations[0].id, currentId);
  assert.equal(next.adjustments['route:' + currentId].x, 10);
});

test('复制样式保留内容、方向和位置，内边距单独保存', () => {
  const props = { textZh: '北门', bold: true, padding: { left: 1 }, direction: 'left', position: 42 };
  const values = EditorWorkflow.style('guidance', { props });
  props.padding.left = 2;
  assert.deepEqual(values, { bold: true, padding: { left: 1 } });
});
test('站台样式包含色值、字号比例和底纹，不包含车站、方向和尺寸', () => {
  const values = EditorWorkflow.style('platform', PlatformState.create());
  assert.deepEqual(Object.keys(values).sort(), ['background', 'color', 'fontScale', 'linePattern', 'muted']);
});
test('换乘线路样式不改中英文名称', () => {
  const values = EditorWorkflow.style('transfer', { name: '机场线', englishName: 'Airport', color: '#FFFFFF', largeName: true });
  assert.deepEqual(values, { color: '#FFFFFF', largeName: true });
});
test('站台检查重复编号、缺少英文及未开通本站', () => {
  const stations = PlatformState.parseStations('01|甲|||未开通\n01|乙|B');
  assert.equal(EditorWorkflow.inspect('platform', { stations, currentId: stations[0].id }).length, 3);
});
test('导向检查空行、漏填英文及缩小过多的元素', () => {
  const rows = [{ elements: [] }, { elements: [{ type: 'bilingual-text', props: { textZh: '甲', textEn: '' } }] }];
  assert.equal(EditorWorkflow.inspect('guidance', { rows }, { rows: [{ elements: [] }, { elements: [{ scale: 0.7 }] }] }).length, 3);
});
test('批量编辑保留竖线格式和唯一编号对应的站点', () => {
  const project = PlatformState.create();
  const next = PlatformState.applyStationTable(project, project.stations[0].code + '|新名称|New Name');
  assert.equal(next.currentId, project.currentId);
  assert.equal(next.stations[0].zh, '新名称');
});
test('批量编辑指出错误行，不允许缺列、超长站名或超过站点上限', () => {
  assert.throws(() => PlatformState.parseStations('编号\t站名\n01\t甲\n02\t'), /第 3 行/);
  assert.throws(() => PlatformState.parseStations('01|' + '甲'.repeat(81)), /站名/);
  assert.throws(() => PlatformState.parseStations('01|甲|' + 'A'.repeat(161)), /站名/);
  assert.throws(() => PlatformState.parseStations('01|甲\n'.repeat(121)), /120/);
});

test('粘贴样式只对同类型开放，带图标与提示反馈，每次粘贴互不影响', () => {
  const notices = [];
  globalThis.EditorNotifications = { show(message, kind) { notices.push([message, kind]); } };
  const source = { type: 'arrow', props: { padding: { left: 1 } } };
  const pasted = [];
  const actions = EditorWorkflow.styleItems('guidance', source, values => { pasted.push(values); return true; });
  assert.equal(actions[0].icon, 'copy-style');
  assert.equal(actions[1].icon, 'paste-style');
  actions[0].action();
  assert.equal(notices.at(-1)[1], 'success');
  const other = EditorWorkflow.styleItems('guidance', { type: 'icon' }, () => assert.fail('类型不同不可粘贴'));
  assert.equal(other[1].disabled, true);
  assert.match(other[1].title, /箭头/);
  other[1].action();
  actions[1].action();
  assert.equal(notices.at(-1)[0], '已粘贴样式');
  pasted[0].padding.left = 2;
  actions[1].action();
  assert.equal(pasted[1].padding.left, 1);
  const unchanged = EditorWorkflow.styleItems('guidance', source, () => false);
  unchanged[1].action();
  assert.equal(notices.at(-1)[1], 'information');
});
test('数字线路和纯英文线路无需补填英文', () => {
  globalThis.TransferState = { groups: lines => [{ lines }] };
  assert.deepEqual(EditorWorkflow.inspect('transfer', [{ number: '1', line: '1' }, { englishName: 'Express' }]), []);
  assert.equal(EditorWorkflow.inspect('transfer', [{ line: '环线' }, {}]).length, 2);
});
test('检查站台空编号和空中文名', () => {
  assert.equal(EditorWorkflow.inspect('platform', { stations: [{ code: ' ', zh: '', en: 'North' }] }).length, 2);
});
test('检查导向图中缺失的站名、文字、出口编号和线路号', () => {
  const elements = [{ props: { textZh: '', text: '', code: '' } }, { type: 'number-line', props: { lines: [{ number: '' }] } }];
  assert.equal(EditorWorkflow.inspect('guidance', { rows: [{ elements }] }).length, 4);
});

test('检查列表按最新牌面更新，支持空状态与关闭后移除弹窗', () => {
  function makeNode(tag) {
    return {
      tag,
      dataset: {},
      children: [],
      attributes: {},
      classList: {
        active: new Set(),
        toggle(name, on) { if (on) this.active.add(name); else this.active.delete(name); },
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = [...items]; },
      addEventListener() {},
      showModal() { this.open = true; },
      close() { this.open = false; this.onclose(); },
      remove() { delete body.dialog; },
    };
  }
  const button = makeNode('button');
  const body = { append(dialog) { this.dialog = dialog; } };
  globalThis.document = {
    body,
    getElementById: name => name === 'guidance-review' ? button : null,
    querySelector: () => null,
    createElement: tag => makeNode(tag),
  };
  try {
    EditorWorkflow.review('platform', {});
    for (const empty of [true, false]) {
      EditorWorkflow.review('guidance', { rows: [{ id: 'r1', elements: empty ? [] : [{ id: 'e1', type: 'icon', props: {} }] }] });
      assert.equal(button.classList.active.has('has-warnings'), empty);
      assert.equal(button.dataset.reviewState, empty ? 'warning' : 'ok');
      button.onclick();
      assert.equal(body.dialog.open, true);
      const dialogBody = body.dialog.children[1];
      if (empty) {
        assert.equal(dialogBody.children[0].className, 'export-review-list');
        assert.equal(dialogBody.children[0].children.length, 1);
      } else {
        assert.equal(dialogBody.children[0].className, 'export-review-empty');
      }
      const footerClose = body.dialog.children[2].children.at(-1);
      footerClose.onclick();
      assert.equal(body.dialog, undefined);
    }
  } finally { delete globalThis.document; }
});
test('站点列表匹配不修改原数据，删除的站点不再保留微调', () => {
  const original = PlatformState.create();
  const project = PlatformState.nudgeElement(original, 'route:' + original.currentId, 12, 0);
  const before = PlatformState.serialize(project);
  const next = PlatformState.applyStationTable(project, '98|新站|New|机场线~Airport:#445566');
  assert.deepEqual(next.adjustments, {});
  assert.equal(PlatformState.serialize(project), before);
  assert.equal(next.stations[0].transfers[0].nameEn, 'Airport');
  assert.throws(() => PlatformState.applyStationTable(project, '01|甲||1:#XXX'), /第 1 行/);
});

for (const [name, editor] of [['站台', PlatformState], ['换乘', TransferState]]) {
  test(name + '项目的预设随项目备份，连续保存不嵌套，载入后保留全部预设', () => {
    const original = editor.create();
    const first = SignCore.saveProjectPreset(original, '第一份');
    const second = SignCore.saveProjectPreset(first, '第二份');
    const restored = editor.deserialize(editor.serialize(second));
    assert.equal(restored.presets.length, 2);
    assert.equal(restored.presets[1].state.presets, undefined);
    assert.deepEqual(restored.presets[0].state, original);
    assert.equal(SignCore.applyProjectPreset(second, first.presets[0].state).presets, second.presets);
    assert.equal(original.presets, undefined);
    assert.equal(first.presets.length, 1);
    assert.throws(() => SignCore.saveProjectPreset(original, '  '), /预设/);
    assert.deepEqual(SignCore.removeProjectPreset(second, second.presets[1].id), first);
    assert.throws(() => editor.deserialize(editor.serialize({ ...first, presets: '错误' })), /预设/);
    assert.throws(() => editor.deserialize(editor.serialize({ ...first, presets: [{ ...first.presets[0], state: first }] })), /预设/);
    assert.deepEqual(SignCore.removeProjectPreset(first, first.presets[0].id), original);
    assert.deepEqual(editor.deserialize(editor.serialize(original)), original);
    assert.throws(() => editor.deserialize(editor.serialize({ ...first, presets: [...first.presets, ...first.presets] })), /预设/);
  });
}
