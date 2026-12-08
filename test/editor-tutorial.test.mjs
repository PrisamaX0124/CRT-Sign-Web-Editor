import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const source = new URL('../js/editor-tutorial.js', import.meta.url);

function loadTutorialModule() {
  const window = {
    document: {
      body: { dataset: {} },
      querySelector: () => null,
      addEventListener: () => {},
    },
    EditorPreferences: { read: () => ({ showTutorial: true }), tutorialSeen: () => true, markTutorialSeen: () => true },
    addEventListener: () => {},
  };
  runInNewContext(readFileSync(source, 'utf8'), { window, Math, Object, Array, Set, Number }, { filename: fileURLToPath(source) });
  return window.EditorTutorial;
}

test('三个编辑器均提供 5 步交互式引导，包含动手任务与明确反馈文案', () => {
  const tutorial = loadTutorialModule();
  assert(tutorial && typeof tutorial.getCurriculum === 'function', '应导出 EditorTutorial.getCurriculum');
  for (const editor of ['guidance', 'transfer', 'platform']) {
    const plan = tutorial.getCurriculum(editor);
    assert(plan, editor + ' 缺少教程配置');
    assert.equal(plan.steps.length, 5, editor + ' 应包含 5 个引导步骤');
    assert(typeof plan.subtitle === 'string' && plan.subtitle.length >= 8, editor + ' 应提供欢迎引导副标题');
    const interactiveSteps = plan.steps.filter(step => step.interactive);
    assert(interactiveSteps.length >= 4, editor + ' 至少应有 4 步可交互动手任务');
    for (const step of plan.steps) {
      assert(step.shortLabel && step.shortLabel.length <= 10, editor + ' 步骤路线标签应简短明确');
      assert(step.title && step.title.length <= 18, editor + ' 步骤标题应简短有行动感');
      assert(step.description && step.description.length <= 60, editor + ' 步骤说明应精炼而非长篇干讲');
      if (step.interactive) {
        assert(step.task && step.doneText, editor + ' 交互步骤应具备动手任务与完成反馈');
        assert.equal(typeof step.snapshot, 'function', editor + ' 交互步骤应提供初始快照函数');
        assert.equal(typeof step.check, 'function', editor + ' 交互步骤应提供完成检测函数');
      }
    }
    const finalStep = plan.steps.at(-1);
    assert(Array.isArray(finalStep.tips) && finalStep.tips.length >= 3, editor + ' 收尾步骤应提供快捷要点标签');
  }
});

test('聚光灯镂空路径与气泡避让定位始终保持在视口范围内', () => {
  const tutorial = loadTutorialModule();
  assert.equal(typeof tutorial.buildSpotlightPath, 'function', '应导出聚光灯路径计算函数');
  assert.equal(typeof tutorial.computeBubblePosition, 'function', '应导出气泡定位计算函数');

  const cutout = tutorial.clampTargetRect(
    { left: -20, top: 80, right: 240, bottom: 960, width: 260, height: 880 },
    1280,
    800,
    { left: 0, top: 56, right: 260, bottom: 800 },
  );
  assert(cutout.left >= 0 && cutout.top >= 56 && cutout.right <= 260 && cutout.bottom <= 800, '高亮框应裁切在可见容器内');

  const path = tutorial.buildSpotlightPath(1280, 800, cutout, 6, 10);
  assert(path.startsWith('M 0 0 H 1280 V 800 H 0 Z') && path.includes('a '), '聚光灯路径应为全屏遮罩加圆角镂空');

  const rightBubble = tutorial.computeBubblePosition({
    bounds: { left: 10, top: 100, right: 250, bottom: 520, width: 240, height: 420 },
    bubbleWidth: 336,
    bubbleHeight: 240,
    viewportWidth: 1280,
    viewportHeight: 800,
    preferredSide: 'right',
  });
  assert.equal(rightBubble.side, 'right');
  assert(rightBubble.left >= 250 && rightBubble.left + 336 <= 1280, '左栏目标的气泡应避开高亮区并停在右侧');

  const leftBubble = tutorial.computeBubblePosition({
    bounds: { left: 1020, top: 120, right: 1268, bottom: 600, width: 248, height: 480 },
    bubbleWidth: 336,
    bubbleHeight: 240,
    viewportWidth: 1280,
    viewportHeight: 800,
    preferredSide: 'left',
  });
  assert.equal(leftBubble.side, 'left');
  assert(leftBubble.left + 336 <= 1020 && leftBubble.left >= 12, '右栏目标的气泡应避开高亮区并停在左侧');

  const clampedBubble = tutorial.computeBubblePosition({
    bounds: { left: 20, top: 10, right: 300, bottom: 780, width: 280, height: 770 },
    bubbleWidth: 336,
    bubbleHeight: 260,
    viewportWidth: 640,
    viewportHeight: 800,
    preferredSide: 'right',
  });
  assert(clampedBubble.left >= 12 && clampedBubble.top >= 12 && clampedBubble.left + 336 <= 640 - 12 && clampedBubble.top + 260 <= 800 - 12, '窄窗口下气泡也必须完整留在视口内');

  const signRect = { left: 290, top: 380, right: 1120, bottom: 530, width: 830, height: 150 };
  const avoidingBubble = tutorial.computeBubblePosition({
    bounds: { left: 0, top: 96, right: 260, bottom: 900, width: 260, height: 804 },
    bubbleWidth: 344,
    bubbleHeight: 230,
    viewportWidth: 1440,
    viewportHeight: 900,
    preferredSide: 'right',
    avoidRect: signRect,
  });
  assert.equal(avoidingBubble.side, 'right');
  const overlapsSign = avoidingBubble.top < signRect.bottom && avoidingBubble.top + 230 > signRect.top;
  assert(!overlapsSign, '左栏全高高亮时气泡应避开画布中的标识牌，不能挡在牌面左侧');
  assert(avoidingBubble.top + avoidingBubble.pointer >= 96 && avoidingBubble.top + avoidingBubble.pointer <= 900, '避让后的气泡指针仍应指向左栏目标');
});
