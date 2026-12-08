import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const filename = fileURLToPath(new URL('../js/editor-controls.js', import.meta.url));
const source = readFileSync(filename, 'utf8');

function createElement(selectorMatches = [], activeButton = null) {
  const classes = new Set();
  const styles = new Map();
  return {
    nodeType: 1,
    isConnected: true,
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name),
    },
    style: {
      setProperty: (name, value) => styles.set(name, value),
      getPropertyValue: name => styles.get(name) || '',
    },
    matches: selector => selectorMatches.some(item => selector.includes(item)),
    querySelector: () => activeButton,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 32 }),
  };
}

test('EditorControls 为导航标签页和互斥分段器启用滑动指示器，且不影响离散预设片与微调组', () => {
  const activeButton = { hidden: false, offsetLeft: 4, offsetTop: 3, offsetWidth: 52, offsetHeight: 28 };
  const propertyTabs = createElement(['.property-tabs'], activeButton);
  const segGroup = createElement(['.seg-group'], activeButton);
  const alignGroup = createElement(['.alignment-buttons[data-align]'], activeButton);
  const viewButtons = createElement(['.project-view-buttons'], activeButton);
  const presetChips = createElement(['.row-height-presets'], activeButton);
  const nudgeButtons = createElement(['.alignment-buttons-nudge'], null);

  const root = {
    querySelectorAll: selector => {
      const results = [];
      if (selector.includes('.property-tabs')) results.push(propertyTabs);
      if (selector.includes('.seg-group')) results.push(segGroup);
      if (selector.includes('.alignment-buttons[data-align]')) results.push(alignGroup);
      if (selector.includes('.project-view-buttons')) results.push(viewButtons);
      if (selector.includes('.row-height-presets')) results.push(presetChips);
      return results;
    },
  };

  const context = {
    MutationObserver: class { observe() {} },
    requestAnimationFrame: fn => fn(),
  };
  runInNewContext(source, context, { filename });
  context.EditorControls.scan(root);

  assert.ok(propertyTabs.classList.contains('has-seg-indicator'), '.property-tabs 应启用滑动指示条');
  assert.ok(segGroup.classList.contains('has-seg-indicator'), '.seg-group 应启用滑动指示器');
  assert.ok(alignGroup.classList.contains('has-seg-indicator'), '.alignment-buttons[data-align] 应启用滑动指示器');
  assert.ok(viewButtons.classList.contains('has-seg-indicator'), '.project-view-buttons 应启用滑动指示器');
  assert.ok(!presetChips.classList.contains('has-seg-indicator'), '快捷预设片不应使用滑块分段指示器');
  assert.ok(!nudgeButtons.classList.contains('has-seg-indicator'), '普通微调按钮组不应误启用滑动指示器');
  assert.equal(segGroup.style.getPropertyValue('--seg-width'), '52px');
  assert.equal(segGroup.style.getPropertyValue('--seg-opacity'), '1');
});
