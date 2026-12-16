import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const browser = { crypto: { randomUUID: (() => { let count = 0; return () => 'element-' + ++count; })() } };
for (const name of ['core', 'state', 'render', 'element-alignment']) {
  const source = new URL('../js/' + name + '.js', import.meta.url);
  runInNewContext(readFileSync(source, 'utf8'), browser, { filename: fileURLToPath(source) });
}

const { selectionBounds, alignMovement } = browser.ElementAlignment;
const { SignState, SignRender } = browser;
const canvasWidth = 400;
const moving = { x: 0, width: 40 };
const limits = { left: -Infinity, right: Infinity };

test('右侧箭头贴住原边缘，文字变长时在左侧腾出空间', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 400, rowHeight: 100 });
  const line = SignState.createElement('space', { widthRatio: 0.6 });
  const text = SignState.createElement('space', { widthRatio: 1.3, positionOffset: { x: 120 } });
  const arrow = SignState.createElement('space', { widthRatio: 0.5, positionOffset: { x: 160 } });
  for (const element of [line, text, arrow]) sign = SignState.addElement(sign, sign.rows[0].id, element);
  const measure = () => 0;
  const prepared = SignRender.anchorExistingPositions(sign, SignRender.layoutSign(sign, measure));
  const longer = SignState.updateElementProps(prepared, text.id, { widthRatio: 2.5 });
  const [first, name, last] = SignRender.layoutSign(longer, measure).rows[0].elements.map(element => element.box);
  assert.equal(first.x, 0);
  assert.equal(last.x + last.width, 400);
  assert.ok(first.x + first.width <= name.x && name.x + name.width <= last.x);
  const crowded = SignState.updateElementProps(prepared, text.id, { widthRatio: 4 });
  const crowdedRow = SignRender.layoutSign(crowded, measure).rows[0];
  assert.ok(crowdedRow.elements[0].scale < 1);
  assert.equal(crowdedRow.elements.at(-1).box.x + crowdedRow.elements.at(-1).box.width, 400);
  const beyondEdge = SignState.updateElementProps(sign, arrow.id, { positionOffset: { x: 240 } });
  const repaired = SignRender.anchorExistingPositions(beyondEdge, SignRender.layoutSign(beyondEdge, measure));
  assert.deepEqual({ ...repaired.rows[0].elements.at(-1).props.positionOffset }, { anchor: 'right', x: 0 });
});

test('居中和贴右的位置经保存恢复后，随画布宽度改变继续对齐', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 400, rowHeight: 100 });
  const centered = SignState.createElement('space', { widthRatio: 1, positionOffset: { anchor: 'center', x: 0 } });
  const right = SignState.createElement('space', { widthRatio: 0.5, positionOffset: { anchor: 'right', x: 0 } });
  for (const element of [centered, right]) sign = SignState.addElement(sign, sign.rows[0].id, element);
  const restored = SignState.deserializeSign(SignState.serializeSign(sign));
  const wider = SignState.updateSignSettings(restored, { width: 600 });
  const elements = SignRender.layoutSign(wider, () => 0).rows[0].elements;
  assert.equal(elements[0].box.x + elements[0].box.width / 2, 300);
  assert.equal(elements[1].box.x + elements[1].box.width, 600);
});

test('自由拖动吸附到目标行，为移动的元素让位，原状态保持不变', () => {
  let sign = SignState.addRow(SignState.updateSignSettings(SignState.createSign(), { width: 400, rowHeight: 100 }));
  const first = SignState.createElement('space', { widthRatio: 1 });
  const second = SignState.createElement('space', { widthRatio: 1 });
  sign = SignState.addElement(sign, sign.rows[0].id, first);
  sign = SignState.addElement(sign, sign.rows[1].id, second);
  const measure = () => 0;
  const layout = SignRender.layoutSign(sign, measure);
  assert.equal(SignRender.moveFreeElements(sign, layout, [first.id, second.id], 0, 1), sign);
  const moved = SignRender.moveFreeElements(sign, layout, [first.id], 0, 1);
  const rows = SignRender.layoutSign(moved, measure).rows;
  assert.equal(sign.rows[0].elements[0].id, first.id);
  assert.equal(rows[0].elements.length, 0);
  assert.deepEqual(Array.from(rows[1].elements, element => [element.box.x, element.box.y]), [[0, 100], [100, 100]]);
});

test('左右移动按钮交换视觉相邻的元素，其他元素的位置不变', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 400, rowHeight: 100 });
  const first = SignState.createElement('space', { widthRatio: 0.5 });
  const second = SignState.createElement('space', { widthRatio: 0.8, positionOffset: { x: 30 } });
  const last = SignState.createElement('space', { widthRatio: 0.5, positionOffset: { x: 220 } });
  for (const element of [first, second, last]) sign = SignState.addElement(sign, sign.rows[0].id, element);
  const measure = () => 0;
  const initial = SignRender.layoutSign(sign, measure);
  const moved = SignRender.moveVisualElementsBy(sign, initial, [first.id], 1);
  const elements = SignRender.layoutSign(moved, measure).rows[0].elements;
  assert.deepEqual(Array.from(elements, element => element.id), [second.id, first.id, last.id]);
  assert.deepEqual(Array.from(elements, element => element.box.x), [0, 110, 350]);
});

test('左右移动按钮把连续多选看作整组，保留组内空隙和远处元素的位置', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 400, rowHeight: 100 });
  const positions = [0, 70, 190, 350];
  const widths = [0.5, 0.8, 0.6, 0.5];
  const elements = widths.map((widthRatio, index) => SignState.createElement('space', {
    widthRatio, positionOffset: { anchor: 'left', x: positions[index] },
  }));
  for (const element of elements) sign = SignState.addElement(sign, sign.rows[0].id, element);
  const measure = () => 0;
  const before = SignRender.layoutSign(sign, measure);
  const moved = SignRender.moveVisualElementsBy(sign, before, [elements[0].id, elements[1].id], 1);
  const actual = SignRender.layoutSign(moved, measure).rows[0].elements;
  assert.deepEqual(Array.from(actual, element => element.box.x), [0, 100, 170, 350]);
  const reversed = SignRender.moveVisualElementsBy(sign, before, [elements[1].id, elements[2].id], -1);
  assert.deepEqual(Array.from(SignRender.layoutSign(reversed, measure).rows[0].elements, element => element.box.x), [0, 120, 200, 350]);
});

test('旧项目的跨行位置回到所属行，横向偏移保留在排版和存档中', () => {
  let sign = SignState.addRow(SignState.createSign());
  const upper = SignState.createElement('space', { positionOffset: { x: 31.5, y: sign.rowHeight / 2 } });
  const lower = SignState.createElement('space', { positionOffset: { y: -sign.rowHeight / 2 } });
  sign = SignState.addElement(sign, sign.rows[0].id, upper);
  sign = SignState.addElement(sign, sign.rows[1].id, lower);
  const restored = SignState.deserializeSign(SignState.serializeSign(sign));
  assert.deepEqual({ ...restored.rows[0].elements[0].props.positionOffset }, { x: 31.5 });
  assert.equal(restored.rows[1].elements[0].props.positionOffset, undefined);
  for (const project of [sign, restored]) {
    const { rows } = SignRender.layoutSign(project, () => 0);
    assert.equal(rows[0].elements[0].box.x, 31.5);
    for (const row of rows) assert.equal(row.elements[0].box.y, row.y);
  }
  const copied = SignState.deserializeElements(SignState.serializeElements(sign, [upper.id, lower.id]));
  assert.deepEqual({ ...copied.rows[0].elements[0].props.positionOffset }, { x: 31.5 });
  assert.equal(copied.rows[1].elements[0].props.positionOffset, undefined);
});

function checkMovement(box, others, distance, expected, settings = {}) {
  const result = alignMovement(box, others, canvasWidth, distance, settings.scale || 1,
    settings.limits || limits, settings.enabled ?? true);
  assert.deepEqual({ ...result }, expected);
}

test('标识牌中心和左右边缘可以吸附', () => {
  checkMovement(moving, [], 184, { distance: 180, guide: 200 });
  checkMovement(moving, [], 357, { distance: 360, guide: 400 });
  checkMovement(moving, [], 4, { distance: 0, guide: 0 });
});

test('相邻元素支持贴边、同侧边缘和中心对齐，选择最近的参考线', () => {
  const nearby = { x: 100, width: 30 };
  checkMovement(moving, [nearby], 62, { distance: 60, guide: 100 });
  checkMovement(moving, [nearby], 94, { distance: 95, guide: 115 });
  checkMovement(moving, [nearby], 103, { distance: 100, guide: 100 });
});

test('同一行或另一行相邻两元素之间空隙的中点可吸附中心，窄缝与跨行元素不误吸', () => {
  // 同行左右元素 [0, 80] 与 [340, 400]，空隙 [80, 340] 中点为 210（不同于牌面中点 200）
  const left = { x: 0, width: 80, rowIndex: 0, sameRow: true };
  const right = { x: 340, width: 60, rowIndex: 0, sameRow: true };
  checkMovement({ x: 120, width: 60 }, [left, right], 63, { distance: 60, guide: 210 });

  // 同行三个元素：只取相邻空隙 [60, 180](中点 120) 与 [220, 380](中点 300)，不跨过中间元素
  const a = { x: 0, width: 60, rowIndex: 0, sameRow: true };
  const b = { x: 180, width: 40, rowIndex: 0, sameRow: true };
  const c = { x: 380, width: 20, rowIndex: 0, sameRow: true };
  checkMovement({ x: 80, width: 40 }, [a, b, c], 23, { distance: 20, guide: 120 });
  checkMovement({ x: 80, width: 40 }, [a, b, c], 197, { distance: 200, guide: 300 });

  // 同行空隙宽度 40 小于拖动元素宽度 60 时不吸附，避免挤压顿挫；紧贴无空隙也不吸附
  const tightLeft = { x: 0, width: 100, rowIndex: 0, sameRow: true };
  const tightRight = { x: 140, width: 60, rowIndex: 0, sameRow: true };
  checkMovement({ x: 240, width: 60 }, [tightLeft, tightRight], -148, { distance: -148, guide: null });
  checkMovement({ x: 240, width: 40 }, [tightLeft, { x: 100, width: 60, rowIndex: 0, sameRow: true }], -157, { distance: -157, guide: null });

  // 另一行相邻元素空隙中点可跨行居中对齐，但不同行各自计算空隙、不互相配对
  const upperLeft = { x: 0, width: 80, rowIndex: 0, sameRow: false };
  const upperRight = { x: 340, width: 60, rowIndex: 0, sameRow: false };
  checkMovement({ x: 120, width: 60 }, [upperLeft, upperRight], 57, { distance: 60, guide: 210 });
  const row0Only = { x: 0, width: 80, rowIndex: 0, sameRow: false };
  const row1Only = { x: 340, width: 60, rowIndex: 1, sameRow: false };
  checkMovement({ x: 120, width: 60 }, [row0Only, row1Only], 63, { distance: 63, guide: null });
});

test('多选以整组选框为准，排除选中的元素作为参照', () => {
  const bounds = selectionBounds([moving, { x: 55, width: 25 }]);
  assert.deepEqual({ ...bounds }, { x: 0, width: 80 });
  checkMovement(bounds, [], 157, { distance: 160, guide: 200 });
});

test('吸附距离按屏幕像素计算，关闭吸附保留原移动量', () => {
  const nearby = { x: 100, width: 40 };
  checkMovement(moving, [nearby], 50, { distance: 60, guide: 100 }, { scale: 0.5 });
  checkMovement(moving, [nearby], 56, { distance: 56, guide: null }, { scale: 2 });
  checkMovement(moving, [nearby], 58.5, { distance: 58.5, guide: null }, { enabled: false });
});

test('不可达的位置不显示对齐线，拖回起点不吸附到附近的线', () => {
  checkMovement(moving, [], 185, { distance: 174, guide: null }, { limits: { ...limits, right: 174 } });
  checkMovement({ x: 4, width: 40 }, [], 0, { distance: 0, guide: null });
});

test('每个选框都留在画布内，多选两端共用可移动范围', () => {
  const boxes = [{ x: 10, width: 40 }, { x: 325, width: 50 }];
  const bounds = browser.ElementAlignment.limitsWithinCanvas(boxes, canvasWidth);
  assert.deepEqual({ ...bounds }, { left: -10, right: 25 });
  checkMovement(selectionBounds(boxes), [], 500, { distance: 25, guide: 400 }, { limits: bounds });
});

test('超宽的单个元素保持最大可见范围，放不下的多选不能继续整体横移', () => {
  assert.deepEqual({ ...browser.ElementAlignment.limitsWithinCanvas([{ x: -10, width: 420 }], canvasWidth) }, {
    left: -10, right: 10,
  });
  assert.deepEqual({ ...browser.ElementAlignment.limitsWithinCanvas([
    { x: 0, width: 20 }, { x: 390, width: 30 },
  ], canvasWidth) }, { left: 0, right: 0 });
});

class TestElement extends EventTarget {
  attributes = new Map();
  classList = new Set();
  children = [];
  dataset = {};
  style = {};

  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  append(...elements) { this.children.push(...elements); }
  replaceChildren() { this.children = []; }
  hasPointerCapture() { return false; }
}

function createMovement() {
  const document = new TestElement(), window = new EventTarget();
  const paper = new TestElement(), graphic = new TestElement(), toggle = new TestElement();
  const frames = new Map(), previews = [], commits = [];
  let frameNumber = 0;
  const bounds = { left: 6, top: 9, width: 400, height: 200 };
  graphic.getBoundingClientRect = () => ({ ...bounds });
  const createElement = () => new TestElement();
  document.createElement = document.createElementNS = createElement;
  Object.assign(browser, {
    document,
    EditorMotion: { play() {} },
    getComputedStyle: () => ({ opacity: '1' }),
    addEventListener: window.addEventListener.bind(window),
    requestAnimationFrame(callback) { frames.set(++frameNumber, callback); return frameNumber; },
    cancelAnimationFrame(number) { frames.delete(number); },
  });
  toggle.setAttribute('aria-pressed', 'true');
  let identifier = '选中元素';
  const controller = browser.ElementAlignment.create({
    paper, graphic, toggle,
    identifierAt: () => identifier,
    select: () => identifier && { canvasWidth, moving, others: [], limits },
    rowDistance: (selection, position) => position >= 120 ? 1 : 0,
    preview: (graphic, selection, movement) => previews.push(movement),
    commit: (selection, distance, rows) => commits.push({ distance, rows }),
  });
  const [preview, guideLayer] = paper.children;
  const [guide] = guideLayer.children;
  function pointer(type, clientX, clientY, options = {}) {
    const target = type === 'pointerdown' ? graphic : type === 'lostpointercapture' ? paper : document;
    const event = Object.assign(new Event(type, { cancelable: true }), {
      clientX, clientY, pointerType: 'mouse', pointerId: 1, button: 0, ...options,
    });
    target.dispatchEvent(event);
    return event;
  }
  return {
    pointer, preview, previews, commits, bounds, guide, toggle, controller, document, window,
    clearIdentifier() { identifier = null; },
    frame() {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(callback => callback());
    },
  };
}

test('先达到拖动距离才显示预览，多次移动只绘制一帧，松手以最后位置提交', () => {
  const movement = createMovement();
  assert.equal(movement.pointer('pointerdown', 26, 39).defaultPrevented, true);
  movement.pointer('pointermove', 28, 39);
  movement.frame();
  assert.equal(movement.previews.length, 0);
  movement.pointer('pointermove', 150, 39);
  movement.pointer('pointermove', 209, 106);
  movement.frame();
  assert.equal(movement.previews.length, 1);
  assert.equal(movement.guide.style.left, '50%');
  movement.pointer('pointermove', 209, 106);
  movement.frame();
  assert.equal(movement.previews.length, 1);
  movement.pointer('pointerup', 206, 106, { pointerId: 2 });
  assert.equal(movement.commits.length, 0);
  movement.pointer('pointerup', 224, 106);
  assert.equal(movement.commits.length, 1);
  assert.deepEqual(movement.commits[0], { distance: 198, rows: 0 });
  assert.equal(movement.guide.hidden, true);
  assert.equal(movement.preview.getAttribute('hidden'), '');
});

test('只向下拖动可以吸附到另一行，无需横向移动', () => {
  const movement = createMovement();
  movement.pointer('pointerdown', 26, 39);
  movement.pointer('pointermove', 26, 180);
  movement.frame();
  movement.pointer('pointerup', 26, 180);
  assert.equal(movement.previews.length, 1);
  assert.deepEqual(movement.commits, [{ distance: 0, rows: 1 }]);
  assert.equal(movement.guide.hidden, true);
});

test('拖动时关闭吸附即更新参考线，缩放和滚动之后仍按当前画布换算位置', () => {
  const movement = createMovement();
  movement.pointer('pointerdown', 26, 39);
  movement.pointer('pointermove', 209, 39);
  movement.frame();
  assert.equal(movement.previews[0], 180);
  movement.toggle.dispatchEvent(new Event('click'));
  movement.frame();
  assert.equal(movement.guide.hidden, true);
  assert.equal(movement.toggle.getAttribute('aria-pressed'), 'false');
  Object.assign(movement.bounds, { left: 20, top: -12, width: 800, height: 400 });
  movement.pointer('pointermove', 380, 48);
  movement.frame();
  assert.equal(movement.previews.at(-1), 160);
  movement.controller.cancelActive();
  assert.equal(movement.preview.getAttribute('hidden'), '');
  assert.equal(movement.commits.length, 0);
});

test('空白和辅助按键不会拖动元素，取消指针或离开窗口时清理预览', () => {
  const movement = createMovement();
  for (const options of [{ button: 1 }, { shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { isPrimary: false }]) {
    assert.equal(movement.pointer('pointerdown', 26, 39, options).defaultPrevented, false);
    movement.pointer('pointermove', 209, 106);
    movement.frame();
  }
  for (const cancel of [
    () => movement.pointer('pointercancel', 209, 106),
    () => movement.pointer('lostpointercapture', 209, 106),
    () => movement.window.dispatchEvent(new Event('blur')),
    () => movement.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' })),
  ]) {
    movement.pointer('pointerdown', 26, 39);
    movement.pointer('pointermove', 209, 106);
    movement.frame();
    assert.equal(movement.guide.hidden, false);
    cancel();
    movement.pointer('pointerup', 209, 106);
    assert.equal(movement.guide.hidden, true);
    assert.equal(movement.commits.length, 0);
  }
  movement.pointer('pointerdown', 26, 39);
  movement.clearIdentifier();
  movement.pointer('pointermove', 209, 106);
  movement.frame();
  assert.equal(movement.preview.getAttribute('hidden'), '');
  assert.equal(movement.pointer('pointerdown', 26, 39).defaultPrevented, false);
});

test('单指移动元素时不滚动画布，加入第二根手指后交回浏览器处理', () => {
  const movement = createMovement();
  const touch = (type, count) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { touches: Array(count).fill({}) });
    movement.document.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(touch('touchmove', 1), false);
  movement.pointer('pointerdown', 26, 39, { pointerType: 'touch' });
  assert.equal(touch('touchmove', 1), true);
  movement.pointer('pointermove', 209, 106, { pointerType: 'touch' });
  movement.frame();
  assert.equal(movement.guide.hidden, false);
  assert.equal(touch('touchstart', 2), false);
  assert.equal(touch('touchmove', 2), false);
  assert.equal(movement.guide.hidden, true);
  assert.equal(movement.commits.length, 0);
});

test('导向标识整体移动保留所属行和组内间距，位置随项目保存并可恢复', () => {
  const first = SignState.createElement('space', { widthRatio: 0.5 });
  const second = SignState.createElement('space', { widthRatio: 0.75 });
  let original = SignState.addRow(SignState.createSign());
  original = SignState.addElement(original, original.rows[0].id, first);
  original = SignState.addElement(original, original.rows[1].id, second);
  const emptyMeasurement = () => 0;
  const initialLayout = SignRender.layoutSign(original, emptyMeasurement);
  const identifiers = [first.id, second.id, '找不到的元素'];
  const shifted = SignRender.moveFreeElements(original, initialLayout, identifiers, 31.5, 0);
  const restored = SignState.deserializeSign(SignState.serializeSign(shifted));
  const layout = SignRender.layoutSign(restored, emptyMeasurement);
  for (const [index, row] of layout.rows.entries()) {
    const initial = initialLayout.rows[index].elements[0];
    const element = row.elements[0];
    assert.equal(element.id, initial.id);
    assert.equal(element.x, initial.x);
    assert.equal(element.box.x - initial.box.x, 31.5);
    assert.equal(element.box.y, initial.box.y);
    assert.equal(original.rows[index].elements[0].props.positionOffset, undefined);
  }
  const reset = SignState.resetElementPositions(shifted, identifiers);
  assert.equal(SignState.serializeSign(reset), SignState.serializeSign(original));
  assert.equal(SignState.resetElementPositions(original, identifiers), original);
  assert.equal(SignRender.moveFreeElements(original, initialLayout, [], 6, 0), original);
  assert.equal(SignRender.moveFreeElements(original, initialLayout, identifiers, 0, 0), original);
  assert.equal(SignRender.moveFreeElements(original, initialLayout, identifiers, NaN, 0), original);
});

test('导向标识旧项目照常打开，导入时忽略无效位置并保留有效坐标', () => {
  let sign = SignState.createSign();
  sign = SignState.addElement(sign, sign.rows[0].id, SignState.createElement('arrow'));
  sign = SignState.addElement(sign, sign.rows[0].id, SignState.createElement('arrow', { positionOffset: { x: '错误', y: Infinity } }));
  sign = SignState.addElement(sign, sign.rows[0].id, SignState.createElement('arrow', { positionOffset: { x: -1.25, y: null } }));
  const positions = SignState.deserializeSign(sign).rows[0].elements.map(element => element.props.positionOffset);
  assert.equal(positions[0], undefined);
  assert.equal(positions[1], undefined);
  assert.deepEqual({ ...positions[2] }, { x: -1.25 });
});

test('自由拖入新元素按指针横坐标落位，支持边缘和居中锚定且不改原状态', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 1000, rowHeight: 100 });
  const left = SignState.createElement('space', { widthRatio: 1, positionOffset: { anchor: 'left', x: 0 } });
  const right = SignState.createElement('space', { widthRatio: 1, positionOffset: { anchor: 'right', x: 0 } });
  sign = SignState.addElement(sign, sign.rows[0].id, left);
  sign = SignState.addElement(sign, sign.rows[0].id, right);
  const measure = () => 0;
  const layout = SignRender.layoutSign(sign, measure);

  const centered = SignState.createElement('space', { widthRatio: 1 });
  const atCenter = SignRender.placeFreeElement(sign, layout, sign.rows[0].id, centered, 450, 100);
  assert.equal(sign.rows[0].elements.length, 2);
  const centerLayout = SignRender.layoutSign(atCenter, measure).rows[0].elements;
  assert.deepEqual(Array.from(centerLayout, slot => slot.id), [left.id, centered.id, right.id]);
  assert.equal(centerLayout[1].box.x, 450);
  assert.equal(atCenter.rows[0].elements[1].props.positionOffset.anchor, 'center');

  const nearRight = SignState.createElement('space', { widthRatio: 1 });
  const beforeRight = SignRender.placeFreeElement(sign, layout, sign.rows[0].id, nearRight, 800, 100);
  const nearRightLayout = SignRender.layoutSign(beforeRight, measure).rows[0].elements;
  assert.deepEqual(Array.from(nearRightLayout, slot => slot.id), [left.id, nearRight.id, right.id]);
  assert.equal(nearRightLayout[1].box.x, 800);
  assert.equal(nearRightLayout[2].box.x, 900);

  const pastRight = SignState.createElement('space', { widthRatio: 1 });
  const atRightEdge = SignRender.placeFreeElement(sign, layout, sign.rows[0].id, pastRight, 900, 100);
  const rightEdgeLayout = SignRender.layoutSign(atRightEdge, measure).rows[0].elements;
  assert.deepEqual(Array.from(rightEdgeLayout, slot => slot.id), [left.id, right.id, pastRight.id]);
  assert.equal(rightEdgeLayout[1].box.x, 800);
  assert.equal(rightEdgeLayout[2].box.x, 900);
  assert.equal(atRightEdge.rows[0].elements[2].props.positionOffset.anchor, 'right');

  const farLeft = SignState.createElement('space', { widthRatio: 1 });
  const beforeLeft = SignRender.placeFreeElement(sign, layout, sign.rows[0].id, farLeft, 0, 100, 5);
  const farLeftLayout = SignRender.layoutSign(beforeLeft, measure).rows[0].elements;
  assert.deepEqual(Array.from(farLeftLayout, slot => slot.id), [farLeft.id, left.id, right.id]);
  assert.equal(farLeftLayout[0].box.x, 0);
  assert.equal(farLeftLayout[1].box.x, 100);

  assert.equal(SignRender.placeFreeElement(sign, layout, '不存在的行', centered, 200, 100), sign);
  assert.equal(SignRender.placeFreeElement(sign, layout, sign.rows[0].id, centered, NaN, 100), sign);
});

test('对齐控制器公开参考线显示和吸附开关状态供左栏拖入复用', () => {
  const movement = createMovement();
  assert.equal(movement.controller.isAlignmentEnabled(), true);
  movement.controller.showGuide(200, 400);
  assert.equal(movement.guide.hidden, false);
  assert.equal(movement.guide.style.left, '50%');
  movement.controller.showGuide(null, 400);
  assert.equal(movement.guide.hidden, true);
  movement.toggle.dispatchEvent(new Event('click'));
  assert.equal(movement.controller.isAlignmentEnabled(), false);
});

test('自由拖动向左贴近或向右跨过同行元素时，同行元素对称避让，被拖元素不卡住也不跳走', () => {
  let sign = SignState.updateSignSettings(SignState.createSign(), { width: 1000, rowHeight: 100 });
  const obstacle = SignState.createElement('space', { widthRatio: 2, positionOffset: { anchor: 'left', x: 300 } });
  const dragged = SignState.createElement('space', { widthRatio: 1, positionOffset: { anchor: 'left', x: 700 } });
  sign = SignState.addElement(sign, sign.rows[0].id, obstacle);
  sign = SignState.addElement(sign, sign.rows[0].id, dragged);
  const measure = () => 0;
  const initialLayout = SignRender.layoutSign(sign, measure);

  // 向左拖入 obstacle（300..500）的右侧区域，dragged 期望停在 450（中心 500 > obstacle 中心 400）
  const pushedLeft = SignRender.moveFreeElements(sign, initialLayout, [dragged.id], -250, 0);
  const leftBoxes = SignRender.layoutSign(pushedLeft, measure).rows[0].elements;
  assert.deepEqual(Array.from(leftBoxes, slot => slot.id), [obstacle.id, dragged.id]);
  assert.equal(leftBoxes[1].box.x, 450);
  assert.equal(leftBoxes[0].box.x, 250);

  // 从左侧向右刚跨过 obstacle 中心：dragged 从 0 拖到 360（中心 410 > 400），不应被弹到 500
  let sign2 = SignState.updateSignSettings(SignState.createSign(), { width: 1000, rowHeight: 100 });
  const mover = SignState.createElement('space', { widthRatio: 1, positionOffset: { anchor: 'left', x: 0 } });
  const middle = SignState.createElement('space', { widthRatio: 2, positionOffset: { anchor: 'left', x: 300 } });
  sign2 = SignState.addElement(sign2, sign2.rows[0].id, mover);
  sign2 = SignState.addElement(sign2, sign2.rows[0].id, middle);
  const layout2 = SignRender.layoutSign(sign2, measure);
  const crossed = SignRender.moveFreeElements(sign2, layout2, [mover.id], 360, 0);
  const crossedBoxes = SignRender.layoutSign(crossed, measure).rows[0].elements;
  assert.deepEqual(Array.from(crossedBoxes, slot => slot.id), [middle.id, mover.id]);
  assert.equal(crossedBoxes[1].box.x, 360);
  assert.equal(crossedBoxes[0].box.x, 160);
});

test('同行元素只吸附贴边避免穿过时卡顿，跨行元素继续支持同侧和中心对齐', () => {
  const sameRowBox = { x: 100, width: 30, sameRow: true };
  // 同行中心（115）和左沿（100）不吸附，避免拖过邻居时在半途顿挫
  checkMovement(moving, [sameRowBox], 94, { distance: 94, guide: null });
  checkMovement(moving, [sameRowBox], 103, { distance: 103, guide: null });
  // 同行贴边（右沿贴左沿 100、左沿贴右沿 130）仍然吸附
  checkMovement(moving, [sameRowBox], 62, { distance: 60, guide: 100 });
  checkMovement(moving, [sameRowBox], 128, { distance: 130, guide: 130 });
  // 跨行元素仍保留中心与同侧对齐
  const otherRowBox = { x: 100, width: 30, sameRow: false };
  checkMovement(moving, [otherRowBox], 94, { distance: 95, guide: 115 });
  checkMovement(moving, [otherRowBox], 103, { distance: 100, guide: 100 });
});

test('类 Sketch 等距分布与对称边距吸附，同时返回匹配间距标注', () => {
  const { computeSmartAlignment } = browser.ElementAlignment;
  assert.equal(typeof computeSmartAlignment, 'function', '应导出 computeSmartAlignment');

  // 同行已有 A[0..60] 与 B[84..144]（间距 24px），拖动 C(宽 50) 靠近 144 + 24 = 168 应吸附等距 24
  const a = { x: 0, width: 60, y: 0, height: 100, rowIndex: 0, sameRow: true };
  const b = { x: 84, width: 60, y: 0, height: 100, rowIndex: 0, sameRow: true };
  const c = { x: 240, width: 50, y: 0, height: 100 };
  const equalResult = computeSmartAlignment(c, [a, b], 400, -70, 1, limits, true, {
    activeBox: { x: 168, y: 0, width: 50, height: 100 },
    canvasHeight: 100,
  });
  assert.equal(equalResult.distance, -72);
  const equalBadges = equalResult.measurements.filter(item => item.equal && Math.abs(item.value - 24) < 0.1);
  assert.ok(equalBadges.length >= 2, '等距吸附应同时标出两段 24px 间距');

  // 对称边距：左侧 A[24..84] 距左缘 24px，拖动 B(宽 60) 靠近右缘 400 - 24 - 60 = 316 应吸附对称边距 24
  const leftInset = { x: 24, width: 60, y: 0, height: 100, rowIndex: 0, sameRow: true };
  const rightMover = { x: 200, width: 60, y: 0, height: 100 };
  const symmetric = computeSmartAlignment(rightMover, [leftInset], 400, 118, 1, limits, true, {
    activeBox: { x: 316, y: 0, width: 60, height: 100 },
    canvasHeight: 100,
  });
  assert.equal(symmetric.distance, 116);
  const marginBadges = symmetric.measurements.filter(item => item.equal && Math.abs(item.value - 24) < 0.1);
  assert.ok(marginBadges.length >= 2, '对称边距吸附应同时标出左右 24px 边距');
});

test('类 Sketch 多重对齐线与交叉锚点标记收集所有同时命中的对齐边', () => {
  const { computeSmartAlignment } = browser.ElementAlignment;
  const upper = { x: 100, width: 80, y: 0, height: 100, rowIndex: 0, sameRow: false };
  const lowerMoving = { x: 0, width: 80, y: 100, height: 100 };
  const result = computeSmartAlignment(lowerMoving, [upper], 400, 102, 1, limits, true, {
    activeBox: { x: 100, y: 100, width: 80, height: 100 },
    canvasHeight: 200,
  });
  assert.equal(result.distance, 100);
  const xs = new Set(result.guides.map(item => Math.round(item.x)));
  assert.ok(xs.has(100) && xs.has(140) && xs.has(180), '等宽跨行对齐应同时收集左缘、中心和右缘三条参考线');
  assert.ok(result.anchors.length >= 6, '应生成元素边缘与目标交点的交叉锚点');
});

test('类 Sketch Alt 查距计算同行与跨行间距并生成虚线延长线', () => {
  const { measureInspection } = browser.ElementAlignment;
  assert.equal(typeof measureInspection, 'function', '应导出 measureInspection');

  // 同行相邻查距
  const selected = { x: 120, y: 0, width: 80, height: 100 };
  const sameRowTarget = { x: 240, y: 0, width: 60, height: 100 };
  const sameRow = measureInspection(selected, sameRowTarget, [], 400, 100);
  assert.equal(sameRow.measurements.length, 1);
  assert.equal(sameRow.measurements[0].orientation, 'horizontal');
  assert.equal(sameRow.measurements[0].value, 40);

  // 跨行查距（第 0 行与第 2 行之间）
  const crossTarget = { x: 260, y: 200, width: 60, height: 100 };
  const crossRow = measureInspection(selected, crossTarget, [], 400, 300);
  const horizontal = crossRow.measurements.find(item => item.orientation === 'horizontal');
  const vertical = crossRow.measurements.find(item => item.orientation === 'vertical');
  assert.ok(horizontal && horizontal.value === 60 && horizontal.extensions.length > 0, '跨行水平间距应附带虚线延长线');
  assert.ok(vertical && vertical.value === 100 && vertical.extensions.length > 0, '跨行竖直间距应附带虚线延长线');
});

test('拖动过程中按住 Alt 临时关闭吸附，松开 Alt 后立即恢复吸附', () => {
  const movement = createMovement();
  movement.pointer('pointerdown', 26, 39);
  movement.pointer('pointermove', 209, 39);
  movement.frame();
  assert.equal(movement.previews.at(-1), 180);
  assert.equal(movement.guide.hidden, false);
  movement.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Alt', altKey: true }));
  movement.frame();
  assert.equal(movement.previews.at(-1), 183);
  assert.equal(movement.guide.hidden, true);
  movement.document.dispatchEvent(Object.assign(new Event('keyup', { cancelable: true }), { key: 'Alt', altKey: false }));
  movement.frame();
  assert.equal(movement.previews.at(-1), 180);
  assert.equal(movement.guide.hidden, false);
  movement.controller.cancelActive();
});

test('吸附锚点随实际对齐边和中心动态转移，不再静态堆砌在未对齐的边上', () => {
  const { computeSmartAlignment } = browser.ElementAlignment;
  const target = { x: 200, width: 80, y: 0, height: 100, rowIndex: 0, sameRow: false };
  const movingBox = { x: 0, width: 60, y: 100, height: 100 };

  // 1. 左缘对齐 target 左缘(200)：锚点集中在 x=200，不应在未对齐的右缘(260)的顶/底角出现静态锚点
  const leftSnap = computeSmartAlignment(movingBox, [target], 500, 198, 1, limits, true, {
    activeBox: { x: 200, y: 100, width: 60, height: 100 },
    canvasHeight: 200,
  });
  assert.equal(leftSnap.distance, 200);
  assert.ok(leftSnap.anchors.some(pt => Math.abs(pt.x - 200) < 0.1 && Math.abs(pt.y - 100) < 0.1), '左缘对齐应在 x=200 顶角出现锚点');
  assert.ok(!leftSnap.anchors.some(pt => Math.abs(pt.x - 260) < 0.1 && Math.abs(pt.y - 100) < 0.1), '未对齐的右缘顶角不应出现静态锚点');

  // 2. 中心对齐 target 中心(240)：锚点动态转移到中心轴 x=240（含菱形中心锚点），左缘(210)顶角无锚点
  const centerSnap = computeSmartAlignment(movingBox, [target], 500, 212, 1, limits, true, {
    activeBox: { x: 210, y: 100, width: 60, height: 100 },
    canvasHeight: 200,
  });
  assert.equal(centerSnap.distance, 210);
  assert.ok(centerSnap.anchors.some(pt => Math.abs(pt.x - 240) < 0.1 && pt.kind === 'center'), '中心对齐应动态生成中心轴锚点');
  assert.ok(!centerSnap.anchors.some(pt => Math.abs(pt.x - 210) < 0.1 && Math.abs(pt.y - 100) < 0.1), '中心对齐时左缘顶角不应残留锚点');
});

test('支持跨行视觉内容边界、灰框内缘和水平内容导轨等多样化参考线', () => {
  const { computeSmartAlignment } = browser.ElementAlignment;
  // 跨行元素外框在 [100..220]，实际内容区在 [120..200]；拖动元素宽 100，内容左内边距 10px
  const upper = {
    x: 100, width: 120, y: 0, height: 100, rowIndex: 0, sameRow: false,
    contentBox: { x: 120, y: 16, width: 80, height: 68 },
  };
  const movingBox = { x: 0, width: 100, y: 100, height: 100 };
  // 拖动到 x=112（内容左缘 122，靠近 upper 内容左缘 120）应吸附到 x=110，产出 content-edge 类型参考线与动态内容锚点
  const contentSnap = computeSmartAlignment(movingBox, [upper], 500, 112, 1, limits, true, {
    canvasHeight: 200,
    contentInsets: { left: 10, right: 10, top: 16, bottom: 16 },
    activeBox: { x: 110, y: 100, width: 100, height: 100 },
    activeContentBox: { x: 120, y: 116, width: 80, height: 68 },
  });
  assert.equal(contentSnap.distance, 110);
  assert.ok(contentSnap.guides.some(g => g.type === 'content-edge' && Math.abs(g.x - 120) < 0.1), '应产出内容区视觉齐平参考线');
  assert.ok(contentSnap.anchors.some(pt => Math.abs(pt.x - 120) < 0.1 && Math.abs(pt.y - 116) < 0.1), '锚点应动态落在内容区边界上');

  // 灰框内缘吸附（frameWidth = 12）
  const frameSnap = computeSmartAlignment(movingBox, [], 500, 14, 1, limits, true, {
    frameWidth: 12,
    canvasHeight: 200,
    activeBox: { x: 12, y: 100, width: 100, height: 100 },
  });
  assert.equal(frameSnap.distance, 12);
  assert.ok(frameSnap.guides.some(g => g.type === 'frame-edge' && Math.abs(g.x - 12) < 0.1), '应产出灰框内缘参考线');

  // 同行邻居内容顶底齐平时产出水平参考导轨
  const sameRowPeer = {
    x: 260, width: 100, y: 100, height: 100, rowIndex: 1, sameRow: true,
    contentBox: { x: 270, y: 116, width: 80, height: 68 },
  };
  const withHorizontal = computeSmartAlignment(movingBox, [sameRowPeer], 500, 80, 1, limits, true, {
    canvasHeight: 200,
    contentInsets: { left: 10, right: 10, top: 16, bottom: 16 },
    activeBox: { x: 80, y: 100, width: 100, height: 100 },
    activeContentBox: { x: 90, y: 116, width: 80, height: 68 },
  });
  assert.ok(Array.isArray(withHorizontal.horizontalGuides) && withHorizontal.horizontalGuides.length >= 2,
    '同行内容区顶底齐平时应产出水平参考导轨');
});
