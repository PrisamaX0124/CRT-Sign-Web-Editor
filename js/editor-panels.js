(function (global) {
  'use strict';

  const buttons = [...document.querySelectorAll('[data-panel-toggle]')];
  const controllers = new Map();
  const narrow = global.matchMedia?.('(min-width: 768.02px) and (max-width: 1099px)');
  for (const collapse of buttons) {
    const identifier = collapse.getAttribute('aria-controls');
    const panel = document.getElementById(identifier);
    if (!panel.contains(collapse)) continue;
    const expand = buttons.find(button => button !== collapse && button.getAttribute('aria-controls') === identifier);

    function setCollapsed(collapsed, moveFocus = true) {
      panel.classList.toggle('collapsed', collapsed);
      panel.inert = collapsed;
      for (const button of [collapse, expand]) button.setAttribute('aria-expanded', String(!collapsed));
      if (collapsed) expand.hidden = false;
      if (moveFocus) (collapsed ? expand : collapse).focus({ preventScroll: true });
      if (!collapsed) expand.hidden = true;
    }

    if (narrow && panel.classList.contains('editor-left')) {
      let wasCollapsed = false;
      let instantFrame = 0;
      function resize() {
        if (narrow.matches) wasCollapsed = panel.classList.contains('collapsed');
        // 断点触发的自动收放即时到位，手动展开和收起保留原有过渡动效。
        if (instantFrame) global.cancelAnimationFrame?.(instantFrame);
        panel.classList.toggle('panel-instant', true);
        setCollapsed(narrow.matches || wasCollapsed, false);
        if (typeof global.requestAnimationFrame === 'function') {
          instantFrame = global.requestAnimationFrame(() => {
            instantFrame = global.requestAnimationFrame(() => {
              instantFrame = 0;
              panel.classList.toggle('panel-instant', false);
            });
          });
        } else {
          panel.classList.toggle('panel-instant', false);
        }
      }
      narrow.addEventListener('change', resize);
      if (narrow.matches) resize();
    }

    collapse.addEventListener('click', () => setCollapsed(true));
    expand.addEventListener('click', () => setCollapsed(false));
    controllers.set(identifier, {
      expand: () => { if (panel.inert) setCollapsed(false, false); },
      collapse: () => { if (!panel.inert) setCollapsed(true, false); },
      toggle: () => setCollapsed(!panel.inert, false),
      isCollapsed: () => Boolean(panel.inert),
    });
  }

  global.EditorPanels = {
    expand(identifier) {
      if (global.MobileLite?.isActive?.()) {
        global.MobileLite.openPanel?.(identifier);
        return;
      }
      controllers.get(identifier)?.expand();
    },
    collapse(identifier) {
      controllers.get(identifier)?.collapse();
    },
    toggle(identifier) {
      if (global.MobileLite?.isActive?.()) {
        global.MobileLite.openPanel?.(identifier);
        return;
      }
      controllers.get(identifier)?.toggle();
    },
    isCollapsed(identifier) {
      return Boolean(controllers.get(identifier)?.isCollapsed());
    },
  };
})(window);
