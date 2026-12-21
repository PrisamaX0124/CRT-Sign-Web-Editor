/**
 * context-menu.js — 三套编辑器共用的轻量上下文右键菜单引擎
 *
 * 特点：
 * - 单例 DOM + 原生 Popover Top Layer（兼容模态 <dialog>），随点击内容动态构建。
 * - 零延迟关闭、极简淡入（尊重减少动态效果设置），悬停即时高亮。
 * - 输入框、文本域、可编辑区域保留浏览器原生右键菜单。
 * - 支持普通菜单项、勾选状态、快捷键提示、紧凑快捷分段条（支持连续操作不关闭）。
 */
(function (global) {
  'use strict';

  const popoverSupported = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
  const providers = [];
  let menuNode = null;
  let activeSession = null;
  let wired = false;

  const INLINE_ICONS = {
    'add': { d: 'M12 5v14M5 12h14' },
    'open': { d: 'M14 5h5v5M10 14 19 5M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5' },
    'properties': { svg: '<path d="M4 7h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="9" cy="7" r="2.3" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.8"/><circle cx="15" cy="17" r="2.3" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.8"/>' },
    'lock': { svg: '<rect x="5" y="12" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 12V7a4 4 0 0 1 8 0v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="16" x2="12" y2="17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' },
    'unlock': { svg: '<rect x="5" y="12" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 12V7a4 4 0 0 1 8 0v1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="16" x2="12" y2="17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' },
    'bold': { svg: '<path fill-rule="evenodd" d="M4.5 3.5H13c3.5 0 5.4 1.5 5.4 4.1 0 2.1-1.3 3.3-3.5 3.8 2.8.5 4.5 2.1 4.5 4.6 0 3-2.4 4.5-6.2 4.5H4.5v-1.4c1.5-.1 2-.5 2-1.7V6.6c0-1.2-.5-1.6-2-1.7V3.5Zm5.7 1.7v5.5h2.1c1.6 0 2.5-.9 2.5-2.75S13.9 5.2 12.2 5.2h-2Zm0 7.1v6.5h2.4c1.9 0 3-1.1 3-3.25s-1.1-3.25-3.1-3.25h-2.3Z" fill="currentColor"/>' },
    'align-left': { svg: '<path d="M4 5h16M4 9.5h11M4 14h16M4 18.5h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    'align-center': { svg: '<path d="M4 5h16M6.5 9.5h11M4 14h16M6.5 18.5h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    'align-right': { svg: '<path d="M4 5h16M9 9.5h11M4 14h16M9 18.5h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    'element-align-left': { svg: '<rect x="3.6" y="3.5" width="1.8" height="17" rx="0.9" fill="currentColor"/><rect x="7.8" y="6.5" width="12.6" height="4" rx="1.25" fill="currentColor"/><rect x="7.8" y="13.5" width="8.2" height="4" rx="1.25" fill="currentColor"/>' },
    'element-align-center': { svg: '<rect x="11.1" y="3.5" width="1.8" height="17" rx="0.9" fill="currentColor"/><rect x="4.2" y="6.5" width="15.6" height="4" rx="1.25" fill="currentColor"/><rect x="7" y="13.5" width="10" height="4" rx="1.25" fill="currentColor"/>' },
    'element-align-right': { svg: '<rect x="18.6" y="3.5" width="1.8" height="17" rx="0.9" fill="currentColor"/><rect x="3.6" y="6.5" width="12.6" height="4" rx="1.25" fill="currentColor"/><rect x="8" y="13.5" width="8.2" height="4" rx="1.25" fill="currentColor"/>' },
    'arrow-left': { d: 'M19 12H5m6-6-6 6 6 6' },
    'arrow-right': { d: 'M5 12h14m-6-6 6 6-6 6' },
    'arrow-up': { d: 'M12 19V5m-6 6 6-6 6 6' },
    'arrow-down': { d: 'M12 5v14m-6-6 6 6 6-6' },
    'download': { d: 'M12 4v11m-4-4 4 4 4-4M5 19h14' },
    'copy-style': { svg: '<rect x="4" y="4" width="14" height="5.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M18 6.8h1.5a1.5 1.5 0 0 1 1.5 1.5v1.6a1.5 1.5 0 0 1-1.5 1.5H12a1 1 0 0 0-1 1V14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="9.3" y="14" width="3.4" height="6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/>' },
    'paste-style': { svg: '<path d="M18.6 4.4a2.2 2.2 0 0 1 0 3.1l-6.4 6.4-3.1-3.1 6.4-6.4a2.2 2.2 0 0 1 3.1 0Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.1 10.8C6.6 11.4 5.5 13.5 5.5 15.8c0 1.2-.8 2.1-1.9 2.4 1.4 1.1 3.5 1.6 5.4 1 1.8-.6 3.1-2.2 3.2-4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' },
  };
  let activeHighlight = null;

  function isNativeContextTarget(target, event) {
    if (!target || target.nodeType !== 1) return false;
    // 按住 Shift 右键允许用户直接调出浏览器原生菜单。
    if (event && event.shiftKey) return true;
    if (target.closest('[contenteditable]:not([contenteditable="false"])')) return true;
    const textarea = target.closest('textarea');
    if (textarea) return true;
    const input = target.closest('input');
    if (input) {
      const type = (input.type || 'text').toLowerCase();
      if (!['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset', 'file'].includes(type)) {
        return true;
      }
    }
    // 外部链接保留浏览器原生「复制链接 / 新标签打开」菜单。
    const externalLink = target.closest('a[href][target="_blank"]');
    if (externalLink) return true;
    return false;
  }

  function computePosition(x, y, menuWidth, menuHeight, viewportWidth, viewportHeight, margin) {
    const pad = typeof margin === 'number' ? margin : 8;
    const maxLeft = Math.max(pad, viewportWidth - menuWidth - pad);
    const maxTop = Math.max(pad, viewportHeight - menuHeight - pad);
    let left = x;
    let top = y;
    let flipX = false;
    let flipY = false;
    if (left + menuWidth > viewportWidth - pad && x - menuWidth >= pad) {
      left = x - menuWidth;
      flipX = true;
    }
    if (top + menuHeight > viewportHeight - pad && y - menuHeight >= pad) {
      top = y - menuHeight;
      flipY = true;
    }
    left = Math.max(pad, Math.min(left, maxLeft));
    top = Math.max(pad, Math.min(top, maxTop));
    return {
      left: Math.round(left),
      top: Math.round(top),
      origin: (flipY ? 'bottom' : 'top') + ' ' + (flipX ? 'right' : 'left'),
    };
  }

  function createSvgIcon(name) {
    const spec = INLINE_ICONS[name];
    if (!spec) return null;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (spec.svg) {
      svg.innerHTML = spec.svg;
    } else {
      svg.innerHTML = '<path d="' + spec.d + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return svg;
  }

  function createCheckIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path d="M3.5 8.5 6.5 11.5 12.5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
    return svg;
  }

  function ensureMenu() {
    if (menuNode && menuNode.isConnected) return menuNode;
    if (!menuNode) {
      menuNode = document.createElement('div');
      menuNode.className = 'context-menu';
      menuNode.setAttribute('role', 'menu');
      menuNode.tabIndex = -1;
      if (popoverSupported) menuNode.setAttribute('popover', 'manual');
      menuNode.hidden = true;
      menuNode.addEventListener('contextmenu', event => {
        event.preventDefault();
        event.stopPropagation();
      });
    }
    return menuNode;
  }

  function normalizeItems(items) {
    const result = [];
    for (const entry of items || []) {
      if (!entry || entry.hidden) continue;
      if (entry.type === 'separator') {
        if (!result.length || result[result.length - 1].type === 'separator') continue;
        result.push(entry);
        continue;
      }
      if (entry.type === 'strip') {
        const visibleButtons = (entry.items || []).filter(btn => btn && !btn.hidden);
        if (!visibleButtons.length) continue;
        result.push({ ...entry, items: visibleButtons });
        continue;
      }
      result.push(entry);
    }
    while (result.length && result[result.length - 1].type === 'separator') result.pop();
    return result;
  }

  function renderIconSlot(entry) {
    const slot = document.createElement('span');
    slot.className = 'context-menu-icon';
    slot.setAttribute('aria-hidden', 'true');
    if (entry.controlIcon) {
      slot.dataset.controlIcon = entry.controlIcon;
    } else if (entry.icon) {
      const svg = createSvgIcon(entry.icon);
      if (svg) slot.append(svg);
    } else if (entry.swatch) {
      const dot = document.createElement('span');
      dot.className = 'context-menu-swatch';
      dot.style.backgroundColor = entry.swatch;
      slot.append(dot);
    }
    return slot;
  }

  function renderMenuContent(menu, descriptor, session) {
    const items = normalizeItems(descriptor.items);
    if (!items.length) return false;
    menu.replaceChildren();
    const hasLeadingIcon = items.some(entry =>
      (!entry.type || entry.type === 'item') && Boolean(entry.controlIcon || entry.icon || entry.swatch),
    );
    menu.classList.toggle('has-icons', hasLeadingIcon);
    if (descriptor.label) menu.setAttribute('aria-label', descriptor.label);
    else if (descriptor.title) menu.setAttribute('aria-label', descriptor.title + '菜单');
    else menu.setAttribute('aria-label', '快捷操作菜单');

    if (descriptor.title) {
      const header = document.createElement('div');
      header.className = 'context-menu-header';
      if (descriptor.swatch) {
        const swatch = document.createElement('span');
        swatch.className = 'context-menu-swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.backgroundColor = descriptor.swatch;
        header.append(swatch);
      }
      const title = document.createElement('span');
      title.className = 'context-menu-title';
      title.textContent = descriptor.title;
      header.append(title);
      if (descriptor.subtitle) {
        const meta = document.createElement('span');
        meta.className = 'context-menu-meta';
        meta.textContent = descriptor.subtitle;
        header.append(meta);
      }
      menu.append(header);
    }

    items.forEach((entry, index) => {
      if (entry.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'context-menu-separator';
        sep.setAttribute('role', 'separator');
        menu.append(sep);
        return;
      }
      if (entry.type === 'label') {
        const caption = document.createElement('div');
        caption.className = 'context-menu-section-label';
        caption.textContent = entry.label;
        menu.append(caption);
        return;
      }
      if (entry.type === 'strip') {
        const wrap = document.createElement('div');
        wrap.className = 'context-menu-strip-wrap';
        if (entry.label) {
          const cap = document.createElement('div');
          cap.className = 'context-menu-strip-label';
          cap.textContent = entry.label;
          wrap.append(cap);
        }
        const strip = document.createElement('div');
        strip.className = 'context-menu-strip';
        strip.setAttribute('role', 'group');
        if (entry.label) strip.setAttribute('aria-label', entry.label);
        entry.items.forEach((btnSpec, btnIdx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'context-menu-strip-btn';
          btn.dataset.menuFocus = 'strip';
          btn.dataset.stripRow = String(index);
          btn.dataset.stripCol = String(btnIdx);
          if (btnSpec.id) btn.dataset.menuAction = btnSpec.id;
          if (btnSpec.title) btn.title = btnSpec.title;
          if (btnSpec.ariaLabel || btnSpec.title || btnSpec.label) {
            btn.setAttribute('aria-label', btnSpec.ariaLabel || btnSpec.title || btnSpec.label);
          }
          if (btnSpec.active !== undefined) btn.setAttribute('aria-pressed', String(Boolean(btnSpec.active)));
          btn.disabled = Boolean(btnSpec.disabled);
          if (btnSpec.controlIcon) {
            const icon = document.createElement('span');
            icon.className = 'context-menu-strip-icon';
            icon.dataset.controlIcon = btnSpec.controlIcon;
            icon.setAttribute('aria-hidden', 'true');
            btn.append(icon);
          } else if (btnSpec.icon) {
            const svg = createSvgIcon(btnSpec.icon);
            if (svg) btn.append(svg);
          }
          if (btnSpec.label) {
            const text = document.createElement('span');
            text.textContent = btnSpec.label;
            btn.append(text);
          }
          btn.addEventListener('click', ev => {
            ev.preventDefault();
            ev.stopPropagation();
            if (btn.disabled) return;
            const keepOpen = Boolean(btnSpec.keepOpen ?? entry.keepOpen);
            if (!keepOpen) close({ restoreFocus: false });
            try { btnSpec.action?.(); }
            finally {
              if (keepOpen && activeSession === session) refreshActive(btnSpec.id);
            }
          });
          strip.append(btn);
        });
        wrap.append(strip);
        menu.append(wrap);
        return;
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'context-menu-item' + (entry.danger ? ' is-danger' : '');
      button.dataset.menuFocus = 'item';
      if (entry.id) button.dataset.menuAction = entry.id;
      const hasCheck = entry.checked !== undefined;
      button.setAttribute('role', hasCheck ? 'menuitemcheckbox' : 'menuitem');
      if (hasCheck) button.setAttribute('aria-checked', String(Boolean(entry.checked)));
      button.disabled = Boolean(entry.disabled);
      if (entry.title) button.title = entry.title;

      if (hasLeadingIcon) button.append(renderIconSlot(entry));
      const label = document.createElement('span');
      label.className = 'context-menu-label';
      label.textContent = entry.label;
      button.append(label);

      if (entry.shortcut) {
        const kbd = document.createElement('span');
        kbd.className = 'context-menu-shortcut';
        kbd.setAttribute('aria-hidden', 'true');
        kbd.textContent = entry.shortcut;
        button.append(kbd);
      }
      if (hasCheck) {
        const check = document.createElement('span');
        check.className = 'context-menu-check';
        check.setAttribute('aria-hidden', 'true');
        if (entry.checked) check.append(createCheckIcon());
        button.append(check);
      }

      button.addEventListener('click', ev => {
        ev.preventDefault();
        ev.stopPropagation();
        if (button.disabled) return;
        const keepOpen = Boolean(entry.keepOpen);
        if (!keepOpen) close({ restoreFocus: false });
        try { entry.action?.(); }
        finally {
          if (keepOpen && activeSession === session) refreshActive(entry.id);
        }
      });
      menu.append(button);
    });
    return true;
  }

  function refreshActive(refocusActionId) {
    if (!activeSession || !menuNode || menuNode.hidden) return;
    if (typeof activeSession.rebuild !== 'function') return;
    const next = activeSession.rebuild();
    if (!next) { close({ restoreFocus: false }); return; }
    if (!renderMenuContent(menuNode, next, activeSession)) { close({ restoreFocus: false }); return; }
    positionMenu(menuNode, activeSession.x, activeSession.y);
    if (refocusActionId) {
      const same = menuNode.querySelector('[data-menu-action="' + CSS.escape(refocusActionId) + '"]:not(:disabled)');
      if (same) same.focus({ preventScroll: true });
    }
  }

  function positionMenu(menu, x, y) {
    const rect = menu.getBoundingClientRect();
    const pos = computePosition(
      x,
      y,
      rect.width || 220,
      rect.height || 180,
      document.documentElement.clientWidth,
      document.documentElement.clientHeight,
      8,
    );
    menu.style.left = pos.left + 'px';
    menu.style.top = pos.top + 'px';
    menu.style.transformOrigin = pos.origin;
  }

  function open(x, y, descriptor, options) {
    if (!descriptor) return false;
    const opts = options || {};
    const menu = ensureMenu();
    const previousFocus = opts.previousFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const parent = opts.host || (opts.target?.closest?.('dialog[open]')) || document.body;

    if (popoverSupported && menu.matches(':popover-open')) {
      try { menu.hidePopover(); } catch {}
    }
    if (menu.parentElement !== parent) parent.append(menu);

    const session = { x, y, previousFocus, rebuild: opts.rebuild };
    if (!renderMenuContent(menu, descriptor, session)) {
      close({ restoreFocus: false });
      return false;
    }

    // 打开其他自定义下拉菜单时先收起，避免双浮层叠压。
    global.EditorControls?.closeDropdown?.(false);

    activeSession = session;
    menu.hidden = false;
    if (popoverSupported) {
      try { menu.showPopover(); } catch {}
    }
    positionMenu(menu, x, y);
    // 重新触发极短淡入（无闪烁，减少动态效果下由 CSS 置为 0ms）。
    menu.classList.remove('is-open');
    void menu.offsetWidth;
    menu.classList.add('is-open');
    menu.focus({ preventScroll: true });
    return true;
  }

  function close(options) {
    const restoreFocus = options?.restoreFocus === true;
    const closing = activeSession;
    activeSession = null;
    if (menuNode) {
      menuNode.classList.remove('is-open');
      menuNode.hidden = true;
      if (popoverSupported && menuNode.matches(':popover-open')) {
        try { menuNode.hidePopover(); } catch {}
      }
    }
    if (restoreFocus && closing?.previousFocus?.isConnected) {
      closing.previousFocus.focus({ preventScroll: true });
    }
  }

  function isOpen() {
    return Boolean(activeSession && menuNode && !menuNode.hidden);
  }

  function register(resolver, priority) {
    const entry = { resolver, priority: typeof priority === 'number' ? priority : 0 };
    providers.push(entry);
    providers.sort((a, b) => b.priority - a.priority);
    return () => {
      const idx = providers.indexOf(entry);
      if (idx >= 0) providers.splice(idx, 1);
    };
  }

  function focusableControls() {
    if (!menuNode) return [];
    return Array.from(menuNode.querySelectorAll('button:not(:disabled)'));
  }

  function handleKeyDown(event) {
    if (!isOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
      return;
    }
    if (event.key === 'Tab') {
      close({ restoreFocus: false });
      return;
    }
    const items = focusableControls();
    if (!items.length) return;
    const active = document.activeElement;
    const currentIndex = items.indexOf(active);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (currentIndex < 0) {
        items[step > 0 ? 0 : items.length - 1].focus({ preventScroll: true });
        return;
      }
      // 如果当前在横向分段条内，上下键直接跳到下一行/上一行控件，而非在同条横向游走。
      const stripRow = active.dataset?.stripRow;
      if (stripRow !== undefined) {
        let nextIndex = (currentIndex + step + items.length) % items.length;
        let guard = 0;
        while (items[nextIndex].dataset?.stripRow === stripRow && guard++ < items.length) {
          nextIndex = (nextIndex + step + items.length) % items.length;
        }
        items[nextIndex].focus({ preventScroll: true });
        return;
      }
      items[(currentIndex + step + items.length) % items.length].focus({ preventScroll: true });
      return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && active?.dataset?.stripRow !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      const row = active.dataset.stripRow;
      const rowItems = items.filter(el => el.dataset?.stripRow === row);
      const pos = rowItems.indexOf(active);
      if (pos >= 0 && rowItems.length > 1) {
        const step = event.key === 'ArrowRight' ? 1 : -1;
        rowItems[(pos + step + rowItems.length) % rowItems.length].focus({ preventScroll: true });
      }
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      items[0].focus({ preventScroll: true });
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1].focus({ preventScroll: true });
    }
  }

  function resolveForEvent(event) {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return null;
    if (isNativeContextTarget(target, event)) return null;
    // 移动端长按触控不抢占原生菜单。
    if (document.documentElement.dataset.layout === 'mobile-lite' && event.pointerType === 'touch') return null;

    const openDialogs = [...document.querySelectorAll('dialog[open]')];
    const modalMask = document.querySelector('.modal-mask');
    if (modalMask) return null;
    if (openDialogs.length && !openDialogs.some(dialog => dialog.contains(target))) return null;
    const openDialog = target.closest('dialog[open]') || openDialogs[openDialogs.length - 1] || null;

    const context = {
      event,
      target,
      clientX: event.clientX,
      clientY: event.clientY,
      openDialog,
      editor: document.body?.dataset?.editor || 'guidance',
    };

    for (const entry of providers) {
      const result = entry.resolver(context);
      if (!result) continue;
      if (typeof result === 'function') {
        const built = result();
        if (built) return { descriptor: built, rebuild: result, target };
      } else {
        return { descriptor: result, rebuild: result.rebuild, target };
      }
    }
    return null;
  }

  function handleContextMenu(event) {
    if (event.defaultPrevented) return;
    if (menuNode && menuNode.contains(event.target)) {
      event.preventDefault();
      return;
    }
    const resolved = resolveForEvent(event);
    if (!resolved) {
      close({ restoreFocus: false });
      return;
    }
    event.preventDefault();
    open(event.clientX, event.clientY, resolved.descriptor, {
      target: resolved.target,
      rebuild: resolved.rebuild,
    });
  }

  function clearHighlight() {
    if (!activeHighlight) return;
    const { target, cleanup, armTimer } = activeHighlight;
    activeHighlight = null;
    if (armTimer) clearTimeout(armTimer);
    cleanup();
    if (target) target.classList.remove('context-target-flash');
  }

  /** 黄色常驻引导强调目标子面板，直到用户点击、输入或按键交互后才自然消退。 */
  function highlightTarget(target, options) {
    clearHighlight();
    if (!target || target.nodeType !== 1 || !target.isConnected) return;
    const opts = options || {};
    const reduced = document.documentElement?.dataset?.editorMotion === 'reduced'
      || Boolean(global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    if (opts.scroll !== false && typeof target.scrollIntoView === 'function') {
      try {
        target.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
      } catch {
        target.scrollIntoView({ block: 'nearest' });
      }
    }
    target.classList.remove('context-target-flash');
    void target.offsetWidth;
    target.classList.add('context-target-flash');

    const onInteract = () => clearHighlight();
    const cleanup = () => {
      document.removeEventListener('pointerdown', onInteract, true);
      document.removeEventListener('keydown', onInteract, true);
      document.removeEventListener('input', onInteract, true);
      document.removeEventListener('change', onInteract, true);
    };
    // 下一帧挂载消退监听，避免当前菜单点击事件本身立刻把高亮取消。
    const armTimer = setTimeout(() => {
      if (!activeHighlight || activeHighlight.target !== target) return;
      document.addEventListener('pointerdown', onInteract, true);
      document.addEventListener('keydown', onInteract, true);
      document.addEventListener('input', onInteract, true);
      document.addEventListener('change', onInteract, true);
    }, 0);
    activeHighlight = { target, cleanup, armTimer };
  }

  // ─── 公共快捷区块构造器（供三个编辑器复用） ────────────────────

  function buildThemeAndCanvasItems() {
    const prefs = global.EditorPreferences;
    if (!prefs) return [];
    const current = prefs.read();
    return [
      {
        type: 'strip',
        label: '界面主题',
        keepOpen: true,
        items: [
          { id: 'theme-light', label: '浅色', active: current.theme === 'light', action: () => prefs.save({ ...prefs.read(), theme: 'light' }) },
          { id: 'theme-dark', label: '深色', active: current.theme === 'dark', action: () => prefs.save({ ...prefs.read(), theme: 'dark' }) },
          { id: 'theme-system', label: '跟随系统', active: current.theme === 'system', action: () => prefs.save({ ...prefs.read(), theme: 'system' }) },
        ],
      },
      {
        type: 'strip',
        label: '画布背景',
        keepOpen: true,
        items: [
          { id: 'canvas-dots', label: '圆点', active: current.canvas === 'dots', action: () => prefs.save({ ...prefs.read(), canvas: 'dots' }) },
          { id: 'canvas-grid', label: '网格', active: current.canvas === 'grid', action: () => prefs.save({ ...prefs.read(), canvas: 'grid' }) },
          { id: 'canvas-plain', label: '纯色', active: current.canvas === 'plain', action: () => prefs.save({ ...prefs.read(), canvas: 'plain' }) },
        ],
      },
    ];
  }

  function buildZoomItems(previewZoom) {
    if (!previewZoom || typeof previewZoom.getState !== 'function') return [];
    const state = previewZoom.getState();
    const locked = Boolean(state.locked);
    return [
      {
        id: 'zoom-lock',
        label: '锁定画布位置',
        icon: locked ? 'lock' : 'unlock',
        checked: locked,
        keepOpen: true,
        action: () => previewZoom.toggleLock(),
      },
    ];
  }

  function wireGlobalEvents() {
    if (wired || typeof document === 'undefined') return;
    wired = true;
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('pointerdown', event => {
      if (!isOpen()) return;
      if (menuNode && menuNode.contains(event.target)) return;
      // 右键在别处按下时，由随后的 contextmenu 事件立即重开，不提前抢焦。
      if (event.button === 2) return;
      close({ restoreFocus: false });
    }, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('scroll', event => {
      if (isOpen() && menuNode && !menuNode.contains(event.target)) {
        close({ restoreFocus: false });
      }
    }, true);
    global.addEventListener('resize', () => { if (isOpen()) close({ restoreFocus: false }); });
    global.addEventListener('blur', () => { if (isOpen()) close({ restoreFocus: false }); });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireGlobalEvents);
    else wireGlobalEvents();
  }

  global.EditorContextMenu = {
    open,
    close,
    isOpen,
    register,
    highlightTarget,
    clearHighlight,
    computePosition,
    isNativeContextTarget,
    normalizeItems,
    buildThemeAndCanvasItems,
    buildZoomItems,
  };
})(typeof window !== 'undefined' ? window : globalThis);
