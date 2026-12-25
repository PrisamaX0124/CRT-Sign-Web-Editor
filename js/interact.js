/* Modified by PrisamaX0124, 2026-10-05: guidance sign and platform editor enhancements; see docs/fork-changes.md. */
/**
 * interact.js — 编辑区交互层
 *
 * 覆盖层（HTML）承载行手柄/行按钮/拖放指示器，SVG 保持纯净可导出。
 * - 点击元素选中 / 点击空白取消选中
 * - 元素指针拖拽：行内排序 + 跨行移动（插入指示器 + 幽灵副本）
 * - 行手柄"≡"拖拽：整行排序（仅行数 > 1）
 * - 左栏卡片/预设 HTML5 拖放：新元素入行 / 预设替换空行
 * - 行管理：添加行 / 删除行（确认）/ 存为预设
 */
(function (global) {
  'use strict';

  var Core = global.SignCore;
  var State = global.SignState;
  var Directions = global.SignDirections;
  var Render = global.SignRender;
  var UI = global.SignUI;
  var App = global.App;
  var h = UI.h;

  var overlay, svg, elIndicator, rowIndicator, canvasScroll, elementToolbar, palettePreview, canvasWrap;
  var selectionLayer, hoverBox, selectedBoxesLayer, groupSelectionBox;
  var hoveredElementId = null;
  var lastSelectionSignature = '';
  var altInspectActive = false;
  var nudgeOverlayTimer = null;
  var positionMode, positionMovement, resetPositionButton, toolbarElementAlign, toolbarTextAlign, toolbarContentAlign, toolbarMoveGroup, toolbarBoldButton;
  var toolbarPaddingControls = [];
  var toolbarTurnControls;
  var suppressClick = false;
  var suppressPaletteClick = false;
  var pagePointer = null;
  var selectionControls = 'button, input, select, textarea, label, a, summary, [contenteditable], [role="button"], [role="tab"], .palette-card, .preset-card, .row-handle, .field, .panel-section, .padding-editor, .panel-header, #element-toolbar, .context-menu, .modal-mask, .toast, .ml-topbar, .ml-track, .ml-bottom-bar, .ml-rows-sheet, .ml-export-sheet, .ml-more-sheet, .ml-switcher-menu, .ml-zoom-pill, .ml-sheet-bar';

  var MIME_NEW = 'application/x-sign-new';
  var MIME_PRESET = 'application/x-sign-preset';

  function init() {
    overlay = document.getElementById('sign-overlay');
    svg = document.getElementById('sign-svg');
    canvasScroll = document.getElementById('canvas-scroll');
    elementToolbar = document.getElementById('element-toolbar');
    buildElementToolbar();
    var toolbarScrollFrame = 0;
    function scheduleElementToolbar() {
      if (canvasScroll.dataset.zoomTransition === 'true' || canvasScroll.dataset.dragging === 'true') return;
      if (!toolbarScrollFrame) {
        toolbarScrollFrame = window.requestAnimationFrame(function () {
          toolbarScrollFrame = 0;
          positionElementToolbar();
        });
      }
    }
    canvasScroll.addEventListener('scroll', scheduleElementToolbar, { passive: true });
    window.addEventListener('resize', positionElementToolbar);
    if (window.ResizeObserver) new ResizeObserver(positionElementToolbar).observe(canvasScroll);

    elIndicator = h('div', { id: 'element-drop-indicator' });
    rowIndicator = h('div', { id: 'row-drop-indicator' });
    overlay.appendChild(elIndicator);
    overlay.appendChild(rowIndicator);

    // Pointer Events 一套代码服务鼠标 + 触屏 + 笔（会话按 pointerId 锁定）
    svg.addEventListener('pointerdown', onElementPointerDown);
    svg.addEventListener('dblclick', function (ev) {
      var hitId = elementIdAtPoint(ev);
      if (!hitId) return;
      var found = State.findElement(App.state, hitId);
      if (!found || !['bilingual-text', 'small-bilingual-text', 'big-number', 'number-line', 'text-line', 'entrance', 'exit'].includes(found.element.type)) return;
      ev.stopPropagation();
      App.select(hitId);
      global.SignPanel?.focusPrimaryControl?.('edit', '[data-section="content"]');
      var focused = document.activeElement;
      if (focused && typeof focused.select === 'function') focused.select();
    });
    svg.addEventListener('pointermove', onCanvasPointerMove);
    svg.addEventListener('pointerleave', onCanvasPointerLeave);
    document.addEventListener('pointerdown', onPagePointerDown, true);
    document.addEventListener('pointermove', onPagePointerMove, true);
    document.addEventListener('pointerup', onPagePointerUp, true);
    document.addEventListener('pointercancel', onPagePointerCancel, true);
    document.addEventListener('click', function (ev) {
      if (!suppressPaletteClick) return;
      suppressPaletteClick = false;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
    window.addEventListener('blur', function () {
      pagePointer = null;
      stopAltInspect();
      clearNudgeOverlay();
      finishRowDrag(false, false);
      cancelPalettePointerDrag();
    });
    document.addEventListener('click', onPageClick);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.getElementById('add-row-btn').addEventListener('click', function () {
      App.update(State.addRow);
    });

    var wrap = canvasWrap = document.getElementById('canvas-wrap');
    buildSelectionLayer(wrap);
    palettePreview = document.createElementNS(Core.SVG_NS, 'svg');
    palettePreview.classList.add('palette-drop-preview');
    palettePreview.setAttribute('aria-hidden', 'true');
    palettePreview.setAttribute('hidden', '');
    wrap.appendChild(palettePreview);
    positionMode = document.getElementById('guidance-position-mode');
    positionMovement = global.ElementAlignment.create({
      paper: wrap,
      graphic: svg,
      toggle: document.getElementById('guidance-alignment'),
      identifierAt: function (target) {
        if (!freeMovementEnabled()) return null;
        return target.closest('g.element')?.getAttribute('data-element-id');
      },
      select: selectPositionElements,
      rowDistance: function (selection, position) {
        var target = Math.floor(position / selection.rowHeight);
        return Core.clamp(target - selection.sourceRow, selection.firstRowDistance, selection.lastRowDistance);
      },
      preview: previewFreeMovement,
      commit: function (selection, distance, rowDistance) {
        if (!App.selectedIds().includes(selection.identifier)) App.select(selection.identifier);
        var sign = Render.moveFreeElements(App.state, App.layout, selection.identifiers, distance, rowDistance);
        App.update(function () { return sign; });
      },
    });
    positionMode.addEventListener('click', function () {
      cancelElementDrag();
      cancelPalettePointerDrag();
      positionMovement.cancel();
      positionMode.setAttribute('aria-pressed', String(!freeMovementEnabled()));
      syncElementToolbar();
      if (global.SignPanel) global.SignPanel.syncRightPanel();
    });
    wrap.addEventListener('dragover', onPaletteDragOver);
    wrap.addEventListener('drop', onPaletteDrop);
    wrap.addEventListener('dragleave', onPaletteDragLeave);
    document.addEventListener('dragstart', function (event) {
      var kind = readDragKind(event);
      paletteDragActive = Boolean(kind);
      paletteDragCancelled = false;
      palettePayload = kind ? readDragPayload(event, kind) : null;
    });
    document.addEventListener('dragend', function () {
      resetPaletteDrop();
      palettePayload = null;
      paletteDragActive = paletteDragCancelled = false;
    });
    registerContextMenus();
  }

  // ─── 覆盖层渲染 ────────────────────────────────────────────

  var lastOverlaySignature = '';

  function renderOverlay(layout, state) {
    positionMovement?.cancelActive();
    finishRowDrag(false, false);
    if (palettePointerDrag?.active) cancelPalettePointerDrag();
    resetPaletteDrop();
    hideIndicators();

    var isLite = Boolean(global.MobileLite?.isActive?.());
    var overlaySig = isLite
      ? 'lite'
      : state.rows.map(function (row, i) {
          var rl = layout.rows[i];
          return row.id + ':' + rl.y + ':' + rl.height;
        }).join('|') + '|' + (layout.height || 1);

    if (overlaySig !== lastOverlaySignature) {
      lastOverlaySignature = overlaySig;
      // 保留两个指示器（挂在 overlay 底部），清掉其余
      Array.prototype.slice.call(overlay.children).forEach(function (child) {
        if (child !== elIndicator && child !== rowIndicator) child.remove();
      });

      if (!isLite) {
        var totalH = layout.height || 1;
        state.rows.forEach(function (row, i) {
          var rl = layout.rows[i];
          var band = h('div', {
            class: 'row-band',
            'data-row-index': i,
            style: {
              top: (rl.y / totalH * 100) + '%',
              height: (rl.height / totalH * 100) + '%',
            },
          });

          if (state.rows.length > 1) {
            var handle = h('div', { class: 'row-handle', title: '拖动调整行顺序', text: '≡' });
            handle.addEventListener('pointerdown', function (ev) {
              // 触控拖动由样式限制，取消默认行为会导致部分浏览器无法正常点击。
              if (ev.pointerType === 'mouse') ev.preventDefault();
              ev.stopPropagation();
              startRowDrag(ev, i);
            });
            band.appendChild(handle);
          }

          var actions = h('div', { class: 'row-actions' });
          var saveBtn = SignUI.presetSaveButton(function (ev) {
            ev.stopPropagation();
            SignPresets.promptSave(rl.id);
          }, { title: '将此行保存到当前项目的预设' });
          var delBtn = h('button', {
            class: 'row-del', text: '删除行', 'data-control-icon': 'delete',
            title: state.rows.length > 1 ? '删除此行' : '至少保留一行',
          });
          if (state.rows.length <= 1) delBtn.disabled = true;
          delBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            confirmDeleteRow(i);
          });
          actions.appendChild(saveBtn);
          actions.appendChild(delBtn);
          band.appendChild(actions);

          overlay.appendChild(band);
        });
      }
    }

    var empty = state.rows.every(function (r) { return r.elements.length === 0; });
    document.getElementById('empty-hint').hidden = !empty;
    syncSelectionOverlay(true);
    if (altInspectActive) syncAltInspect();
    syncElementToolbar();
  }

  function createSelectionHandles() {
    return ['nw', 'ne', 'sw', 'se'].map(function (corner) {
      return h('span', { class: 'canvas-selection-handle', 'data-handle': corner, 'aria-hidden': 'true' });
    });
  }

  function buildSelectionLayer(wrap) {
    selectionLayer = h('div', { id: 'guidance-selection-layer', class: 'canvas-selection-layer', 'aria-hidden': 'true' });
    hoverBox = h('div', { class: 'canvas-selection-box is-hover', hidden: '' });
    selectedBoxesLayer = h('div', { class: 'canvas-selection-items' });
    groupSelectionBox = h('div', { class: 'canvas-selection-group', hidden: '' }, createSelectionHandles());
    selectionLayer.appendChild(hoverBox);
    selectionLayer.appendChild(selectedBoxesLayer);
    selectionLayer.appendChild(groupSelectionBox);
    wrap.insertBefore(selectionLayer, overlay);
  }

  function findSlotById(elementId) {
    if (!App.layout || !elementId) return null;
    for (var ri = 0; ri < App.layout.rows.length; ri++) {
      var slots = App.layout.rows[ri].elements;
      for (var ei = 0; ei < slots.length; ei++) {
        if (slots[ei].id === elementId) return { rowIndex: ri, slot: slots[ei] };
      }
    }
    return null;
  }

  function elementIdAtPoint(ev) {
    var g = ev.target && ev.target.closest ? ev.target.closest('g.element') : null;
    if (g && svg.contains(g)) return g.getAttribute('data-element-id');
    var pt = toSignPoint(ev);
    if (!pt || !App.layout) return null;
    for (var ri = 0; ri < App.layout.rows.length; ri++) {
      var slots = App.layout.rows[ri].elements;
      for (var ei = slots.length - 1; ei >= 0; ei--) {
        var box = slots[ei].box;
        if (pt.x >= box.x && pt.x <= box.x + box.width && pt.y >= box.y && pt.y <= box.y + box.height) {
          return slots[ei].id;
        }
      }
    }
    return null;
  }

  function placePercentBox(node, box, layout, scale) {
    node.style.left = (box.x / layout.width * 100) + '%';
    node.style.top = (box.y / layout.height * 100) + '%';
    node.style.width = (box.width / layout.width * 100) + '%';
    node.style.height = (box.height / layout.height * 100) + '%';
    node.dataset.compact = String(box.width * scale < 28 || box.height * scale < 24);
  }

  function syncSelectionOverlay(allowReveal) {
    if (!selectionLayer || !App.layout) return;
    var layout = App.layout;
    var rect = svg.getBoundingClientRect();
    var scale = layout.width ? (rect.width / layout.width) : 1;
    var ids = App.selectedIds();
    var selectedSet = new Set(ids);
    var signature = ids.join(',');
    var shouldReveal = Boolean(allowReveal && signature && signature !== lastSelectionSignature);
    lastSelectionSignature = signature;

    // 悬停框（Alt 查距期间隐藏蓝色悬停框，突出 Sketch 红色目标框）
    var hoverFound = !altInspectActive && hoveredElementId && !selectedSet.has(hoveredElementId)
      ? findSlotById(hoveredElementId) : null;
    if (hoverFound) {
      placePercentBox(hoverBox, hoverFound.slot.box, layout, scale);
      hoverBox.hidden = false;
    } else {
      hoverBox.hidden = true;
    }

    var slots = [];
    for (var ri = 0; ri < layout.rows.length; ri++) {
      var rowSlots = layout.rows[ri].elements;
      for (var ei = 0; ei < rowSlots.length; ei++) {
        if (selectedSet.has(rowSlots[ei].id)) slots.push(rowSlots[ei]);
      }
    }

    var multi = slots.length > 1;
    while (selectedBoxesLayer.children.length > slots.length) selectedBoxesLayer.lastChild.remove();
    while (selectedBoxesLayer.children.length < slots.length) {
      selectedBoxesLayer.appendChild(h('div', { class: 'canvas-selection-box is-selected' }));
    }

    slots.forEach(function (slot, index) {
      var node = selectedBoxesLayer.children[index];
      placePercentBox(node, slot.box, layout, scale);
      var needsHandles = !multi;
      var hasHandles = node.children.length === 4;
      if (needsHandles && !hasHandles) {
        node.replaceChildren();
        createSelectionHandles().forEach(function (handle) { node.appendChild(handle); });
      } else if (!needsHandles && hasHandles) {
        node.replaceChildren();
      }
      if (shouldReveal) {
        delete node.dataset.selectionReveal;
        void node.offsetWidth;
        node.dataset.selectionReveal = 'true';
      }
    });

    if (multi) {
      var union = global.ElementAlignment.selectionRect(slots.map(function (s) { return s.box; }));
      placePercentBox(groupSelectionBox, union, layout, scale);
      groupSelectionBox.hidden = false;
    } else {
      groupSelectionBox.hidden = true;
    }
  }

  function syncHoverOverlay() {
    if (!selectionLayer || !App.layout) return;
    var layout = App.layout;
    var ids = App.selectedIds();
    var hoverFound = !altInspectActive && hoveredElementId && ids.indexOf(hoveredElementId) < 0
      ? findSlotById(hoveredElementId) : null;
    if (hoverFound) {
      var w = parseFloat(svg.style.width) || svg.getBoundingClientRect().width;
      var scale = layout.width ? (w / layout.width) : 1;
      placePercentBox(hoverBox, hoverFound.slot.box, layout, scale);
      hoverBox.hidden = false;
    } else {
      hoverBox.hidden = true;
    }
  }

  function onCanvasPointerMove(ev) {
    var g = ev.target && ev.target.closest ? ev.target.closest('g.element') : null;
    var nextId = g && svg.contains(g) ? g.getAttribute('data-element-id') : null;
    if (nextId !== hoveredElementId) {
      hoveredElementId = nextId;
      syncHoverOverlay();
      if (altInspectActive) syncAltInspect();
    }
  }

  function onCanvasPointerLeave() {
    if (hoveredElementId !== null) {
      hoveredElementId = null;
      syncHoverOverlay();
      if (altInspectActive) syncAltInspect();
    }
  }

  function clearNudgeOverlay() {
    if (nudgeOverlayTimer !== null) {
      clearTimeout(nudgeOverlayTimer);
      nudgeOverlayTimer = null;
    }
    if (!altInspectActive && !positionMovement?.isDragging?.()) {
      positionMovement?.showOverlay(null);
    }
  }

  function stopAltInspect() {
    if (!altInspectActive) return;
    altInspectActive = false;
    if (canvasWrap) delete canvasWrap.dataset.inspectingDistances;
    syncSelectionOverlay(false);
    if (!positionMovement?.isDragging?.()) positionMovement?.showOverlay(null);
  }

  function syncAltInspect() {
    if (!altInspectActive || !positionMovement || positionMovement.isDragging() || !App.layout) return;
    var ids = App.selectedIds();
    if (!ids.length) { stopAltInspect(); return; }
    if (canvasWrap) canvasWrap.dataset.inspectingDistances = 'true';
    var selectedSet = new Set(ids);
    var selectedBoxes = [];
    var selectedContentBoxes = [];
    var selectedRows = new Set();
    App.layout.rows.forEach(function (row, ri) {
      row.elements.forEach(function (slot) {
        if (selectedSet.has(slot.id)) {
          selectedBoxes.push(slot.box);
          if (slot.contentBox) selectedContentBoxes.push(slot.contentBox);
          selectedRows.add(ri);
        }
      });
    });
    if (!selectedBoxes.length) { stopAltInspect(); return; }
    var selectedBox = global.ElementAlignment.selectionRect(selectedBoxes);
    var selectedContent = selectedContentBoxes.length ? global.ElementAlignment.selectionRect(selectedContentBoxes) : null;
    var targetFound = hoveredElementId && !selectedSet.has(hoveredElementId) ? findSlotById(hoveredElementId) : null;
    var sameRowOthers = [];
    App.layout.rows.forEach(function (row, ri) {
      if (!selectedRows.has(ri)) return;
      row.elements.forEach(function (slot) {
        if (!selectedSet.has(slot.id)) {
          sameRowOthers.push(Object.assign({ rowIndex: ri, sameRow: true, contentBox: slot.contentBox }, slot.box));
        }
      });
    });
    var data = global.ElementAlignment.measureInspection(
      selectedBox,
      targetFound ? targetFound.slot.box : null,
      sameRowOthers,
      App.layout.width,
      App.layout.height,
      {
        selectedContent: selectedContent,
        targetContent: targetFound ? targetFound.slot.contentBox : null,
      }
    );
    positionMovement.showOverlay(data, App.layout.width, App.layout.height);
  }

  function showTransientNudgeMeasurements() {
    if (!positionMovement || !App.layout) return;
    clearNudgeOverlay();
    var ids = App.selectedIds();
    if (!ids.length) return;
    var selectedSet = new Set(ids);
    var selectedBoxes = [];
    var selectedRows = new Set();
    App.layout.rows.forEach(function (row, ri) {
      row.elements.forEach(function (slot) {
        if (selectedSet.has(slot.id)) {
          selectedBoxes.push(slot.box);
          selectedRows.add(ri);
        }
      });
    });
    if (!selectedBoxes.length) return;
    var selectedBox = global.ElementAlignment.selectionRect(selectedBoxes);
    var sameRowOthers = [];
    App.layout.rows.forEach(function (row, ri) {
      if (!selectedRows.has(ri)) return;
      row.elements.forEach(function (slot) {
        if (!selectedSet.has(slot.id)) sameRowOthers.push(Object.assign({ rowIndex: ri, sameRow: true }, slot.box));
      });
    });
    var data = global.ElementAlignment.measureInspection(selectedBox, null, sameRowOthers, App.layout.width, App.layout.height);
    // 方向键只微调水平位置，保留水平间距标注减少干扰。
    data.measurements = data.measurements.filter(function (item) { return item.orientation === 'horizontal'; });
    positionMovement.showOverlay(data, App.layout.width, App.layout.height);
    nudgeOverlayTimer = setTimeout(function () {
      nudgeOverlayTimer = null;
      if (!altInspectActive && !positionMovement.isDragging()) positionMovement.showOverlay(null);
    }, 900);
  }

  function selectPositionElements(identifier) {
    stopAltInspect();
    clearNudgeOverlay();
    var identifiers = App.selectedIds();
    // 触摸期间重绘原图会移除指针按下的位置，浏览器可能就此停止发送拖动事件。
    if (!identifiers.includes(identifier)) identifiers = [identifier];
    var selected = new Set(identifiers);
    var elements = App.layout.rows.flatMap(function (row) { return row.elements; });
    var selectedSlots = elements.filter(function (element) { return selected.has(element.id); });
    var boxes = selectedSlots.map(function (element) { return element.box; });
    if (!boxes.length) return null;
    var moving = global.ElementAlignment.selectionRect(boxes);
    var contentBoxes = selectedSlots.map(function (element) { return element.contentBox || element.box; });
    var movingContent = global.ElementAlignment.selectionRect(contentBoxes);
    var contentInsets = {
      left: Math.max(0, movingContent.x - moving.x),
      right: Math.max(0, (moving.x + moving.width) - (movingContent.x + movingContent.width)),
      top: Math.max(0, movingContent.y - moving.y),
      bottom: Math.max(0, (moving.y + moving.height) - (movingContent.y + movingContent.height)),
    };
    var canvasWidth = App.layout.width;
    var selectedRows = App.layout.rows.map(function (row, index) {
      return row.elements.some(function (element) { return selected.has(element.id); }) ? index : -1;
    }).filter(function (index) { return index >= 0; });
    return {
      identifier: identifier,
      identifiers: identifiers,
      moving: moving,
      contentInsets: contentInsets,
      frameWidth: App.state.frameWidth || 0,
      others: App.layout.rows.flatMap(function (row, rowIndex) {
        return row.elements.filter(function (element) { return !selected.has(element.id); })
          .map(function (element) { return Object.assign({ rowIndex: rowIndex, contentBox: element.contentBox }, element.box); });
      }),
      canvasWidth: canvasWidth,
      canvasHeight: App.layout.height,
      limits: global.ElementAlignment.limitsWithinCanvas(boxes, canvasWidth),
      rowHeight: App.state.rowHeight,
      sourceRow: State.findElement(App.state, identifier).rowIndex,
      selectedRows: selectedRows,
      firstRowDistance: -selectedRows[0],
      lastRowDistance: App.layout.rows.length - 1 - selectedRows[selectedRows.length - 1],
    };
  }

  function freeMovementEnabled() {
    if (global.MobileLite?.isActive?.()) return false;
    return positionMode.getAttribute('aria-pressed') === 'true';
  }

  var previewCaches = new WeakMap();

  function samePadding(first, second) {
    if (first === second) return true;
    if (!first || !second) return false;
    return first.top === second.top && first.right === second.right &&
      first.bottom === second.bottom && first.left === second.left;
  }

  function readAnimatedTranslate(node) {
    var raw = getComputedStyle(node).translate;
    if (!raw || raw === 'none') return { x: 0, y: 0 };
    var parts = raw.trim().split(/\s+/);
    return { x: parseFloat(parts[0]) || 0, y: parseFloat(parts[1]) || 0 };
  }

  function elementTransform(box, scale) {
    var value = 'translate(' + box.x + ',' + box.y + ')';
    if (scale !== 1) value += ' scale(' + scale + ')';
    return value;
  }

  function canReusePreviewCache(preview, cache, state, layout) {
    if (!cache || !preview.firstElementChild) return false;
    if (cache.width !== layout.width || cache.height !== layout.height ||
        cache.rowCount !== state.rows.length || cache.rowHeight !== state.rowHeight ||
        cache.backgroundColor !== state.backgroundColor || cache.frameWidth !== state.frameWidth ||
        cache.frameColor !== state.frameColor) return false;
    var count = 0;
    for (var ri = 0; ri < state.rows.length; ri++) {
      var row = state.rows[ri];
      var cachedRow = cache.rows[ri];
      if (!cachedRow || cachedRow.id !== row.id || cachedRow.bg !== (row.backgroundColor || null)) return false;
      for (var ei = 0; ei < row.elements.length; ei++) {
        if (!cache.elements.has(row.elements[ei].id)) return false;
        count++;
      }
    }
    return count === cache.elements.size;
  }

  function animatePreviewSlide(entry, dx, dy, duration, easing) {
    if (typeof entry.node.animate !== 'function') return;
    var animation = entry.node.animate([
      { translate: dx + 'px ' + dy + 'px' },
      { translate: '0px 0px' },
    ], { duration: duration, easing: easing });
    entry.animation = animation;
    animation.finished.then(function () {
      if (entry.animation === animation) entry.animation = null;
    }, function () {});
  }

  function syncRowDomOrder(rowNode, firstFrame, elements, cacheElements, excluded) {
    var currentNodes = [];
    for (var child = rowNode.firstElementChild; child; child = child.nextElementSibling) {
      if (child.classList.contains('element')) currentNodes.push(child);
    }
    var matches = currentNodes.length === elements.length && elements.every(function (el, index) {
      return currentNodes[index] === cacheElements.get(el.id).node;
    });
    if (matches) return;
    // 优先只移动正在拖动的元素节点，避免让位动画中的静止节点因重排 DOM 而中断过渡。
    for (var i = elements.length - 1; i >= 0; i--) {
      if (!excluded.has(elements[i].id)) continue;
      var node = cacheElements.get(elements[i].id).node;
      var nextEl = elements[i + 1];
      var reference = nextEl ? cacheElements.get(nextEl.id).node : firstFrame;
      if (node.nextElementSibling !== reference) rowNode.insertBefore(node, reference);
    }
    var stillMismatch = false;
    var cursor = 0;
    for (var check = rowNode.firstElementChild; check; check = check.nextElementSibling) {
      if (!check.classList.contains('element')) continue;
      if (check !== cacheElements.get(elements[cursor++]?.id)?.node) { stillMismatch = true; break; }
    }
    if (!stillMismatch && cursor === elements.length) return;
    for (var j = 0; j < elements.length; j++) {
      rowNode.insertBefore(cacheElements.get(elements[j].id).node, firstFrame);
    }
  }

  function syncPreviewSign(preview, nextState, options) {
    var selected = new Set(options.selectedIds || []);
    var excluded = new Set(options.animateExcludeIds || options.selectedIds || []);
    var timing = global.EditorMotion.timing(svg);
    var duration = timing.duration;
    var easing = timing.easing || 'cubic-bezier(0.22, 1, 0.36, 1)';
    var cache = previewCaches.get(preview);
    var layout = Render.layoutSign(nextState, App.measure);

    if (canReusePreviewCache(preview, cache, nextState, layout)) {
      for (var ri = 0; ri < nextState.rows.length; ri++) {
        var row = nextState.rows[ri];
        var cachedRow = cache.rows[ri];
        var rowSlots = layout.rows[ri].elements;
        for (var ei = 0; ei < row.elements.length; ei++) {
          var el = row.elements[ei];
          var slot = rowSlots[ei], box = slot.box;
          var entry = cache.elements.get(el.id);
          var isSelected = selected.has(el.id);
          var prevX = entry.x, prevY = entry.y;
          var running = Boolean(entry.animation && entry.animation.playState === 'running');
          var visualX = prevX, visualY = prevY;
          var positionChanged = Math.abs(box.x - prevX) > 0.01 || Math.abs(box.y - prevY) > 0.01;
          var scaleChanged = Math.abs(slot.scale - entry.scale) > 0.0001;
          var paddingChanged = !samePadding(entry.padding, el.props.padding);

          if ((positionChanged || paddingChanged) && running && duration > 0 && !excluded.has(el.id)) {
            var live = readAnimatedTranslate(entry.node);
            visualX = prevX + live.x;
            visualY = prevY + live.y;
          }
          if (paddingChanged) {
            var remainingOnRebuild = running ? Math.max(45, duration - (Number(entry.animation.currentTime) || 0)) : duration;
            if (entry.animation) { entry.animation.cancel(); entry.animation = null; }
            var fresh = Render.renderElement(el, nextState.rowHeight, App.measure, {}).node;
            fresh.setAttribute('data-row-id', row.id);
            fresh.setAttribute('class', isSelected ? 'element selected' : 'element');
            fresh.setAttribute('transform', elementTransform(box, slot.scale));
            entry.node.replaceWith(fresh);
            entry.node = fresh;
            entry.padding = Object.assign({}, el.props.padding);
            entry.rowId = row.id;
            entry.x = box.x;
            entry.y = box.y;
            entry.scale = slot.scale;
            if (duration > 0 && !excluded.has(el.id)) {
              var rebuildDx = visualX - box.x, rebuildDy = visualY - box.y;
              if (running && Math.hypot(rebuildDx, rebuildDy) > 1) {
                animatePreviewSlide(entry, rebuildDx, rebuildDy, remainingOnRebuild, 'cubic-bezier(0, 0, 0.2, 1)');
              } else if (Math.hypot(box.x - prevX, box.y - prevY) > 24 || Math.abs(box.y - prevY) > 0.5) {
                animatePreviewSlide(entry, rebuildDx, rebuildDy, duration, easing);
              }
            }
            continue;
          }
          if (entry.rowId !== row.id) {
            cachedRow.node.insertBefore(entry.node, cachedRow.firstFrame);
            entry.rowId = row.id;
            entry.node.setAttribute('data-row-id', row.id);
          }
          var nextClass = isSelected ? 'element selected' : 'element';
          if (entry.node.getAttribute('class') !== nextClass) entry.node.setAttribute('class', nextClass);
          if (!positionChanged && !scaleChanged) continue;

          var remaining = running ? Math.max(45, duration - (Number(entry.animation.currentTime) || 0)) : duration;
          if (entry.animation && (positionChanged || excluded.has(el.id))) {
            entry.animation.cancel();
            entry.animation = null;
          }
          entry.node.setAttribute('transform', elementTransform(box, slot.scale));
          entry.x = box.x;
          entry.y = box.y;
          entry.scale = slot.scale;

          if (positionChanged && duration > 0 && !excluded.has(el.id)) {
            var dx = visualX - box.x, dy = visualY - box.y;
            var step = Math.hypot(box.x - prevX, box.y - prevY);
            if (running && Math.hypot(dx, dy) > 1) {
              animatePreviewSlide(entry, dx, dy, remaining, 'cubic-bezier(0, 0, 0.2, 1)');
            } else if (step > 24 || Math.abs(box.y - prevY) > 0.5) {
              animatePreviewSlide(entry, dx, dy, duration, easing);
            }
          }
        }
        syncRowDomOrder(cachedRow.node, cachedRow.firstFrame, row.elements, cache.elements, excluded);
      }
      return layout;
    }

    var previousPositions = new Map();
    if (duration > 0) {
      if (cache && preview.firstElementChild) {
        cache.elements.forEach(function (entry, id) {
          if (excluded.has(id)) return;
          var running = entry.animation && entry.animation.playState === 'running';
          var live = running ? readAnimatedTranslate(entry.node) : { x: 0, y: 0 };
          previousPositions.set(id, { x: entry.x + live.x, y: entry.y + live.y });
        });
      } else if (App.layout) {
        App.layout.rows.forEach(function (row) {
          row.elements.forEach(function (slot) {
            if (!excluded.has(slot.id)) previousPositions.set(slot.id, { x: slot.box.x, y: slot.box.y });
          });
        });
      }
    }

    layout = Render.renderSignInto(preview, nextState, App.measure, { selectedElementIds: options.selectedIds });
    var nextCache = {
      width: layout.width,
      height: layout.height,
      rowCount: nextState.rows.length,
      rowHeight: nextState.rowHeight,
      backgroundColor: nextState.backgroundColor,
      frameWidth: nextState.frameWidth,
      frameColor: nextState.frameColor,
      rows: [],
      elements: new Map(),
    };
    var rowNodes = preview.querySelectorAll('g.sign-row');
    for (var rIndex = 0; rIndex < nextState.rows.length; rIndex++) {
      var rData = nextState.rows[rIndex];
      var rNode = rowNodes[rIndex];
      var firstFrame = rNode ? rNode.querySelector('.sign-frame') : null;
      nextCache.rows.push({ id: rData.id, bg: rData.backgroundColor || null, node: rNode, firstFrame: firstFrame });
      var elementNodes = rNode ? rNode.querySelectorAll('g.element') : [];
      for (var eIndex = 0; eIndex < rData.elements.length; eIndex++) {
        var item = rData.elements[eIndex];
        var itemSlot = layout.rows[rIndex].elements[eIndex];
        var itemNode = elementNodes[eIndex];
        if (!itemNode) continue;
        var itemEntry = {
          node: itemNode,
          rowId: rData.id,
          padding: Object.assign({}, item.props.padding),
          x: itemSlot.box.x,
          y: itemSlot.box.y,
          scale: itemSlot.scale,
          animation: null,
        };
        nextCache.elements.set(item.id, itemEntry);
        var from = previousPositions.get(item.id);
        if (from && !excluded.has(item.id) && duration > 0) {
          var shiftX = from.x - itemSlot.box.x, shiftY = from.y - itemSlot.box.y;
          if (Math.hypot(shiftX, shiftY) > 0.5) animatePreviewSlide(itemEntry, shiftX, shiftY, duration, easing);
        }
      }
    }
    previewCaches.set(preview, nextCache);
    return layout;
  }

  function previewFreeMovement(preview, selection, distance, rowDistance) {
    var moved = Render.moveFreeElements(App.state, App.layout, selection.identifiers, distance, rowDistance);
    var next = State.applyPaddingAuto(moved);
    var layout = syncPreviewSign(preview, next, {
      selectedIds: selection.identifiers,
      animateExcludeIds: selection.identifiers,
    });
    var selected = new Set(selection.identifiers);
    var boxes = [];
    var contentBoxes = [];
    var selectedRowIndices = new Set();
    layout.rows.forEach(function (row, ri) {
      row.elements.forEach(function (element) {
        if (selected.has(element.id)) {
          boxes.push(element.box);
          if (element.contentBox) contentBoxes.push(element.contentBox);
          selectedRowIndices.add(ri);
        }
      });
    });
    var actual = global.ElementAlignment.selectionRect(boxes);
    var actualContent = contentBoxes.length ? global.ElementAlignment.selectionRect(contentBoxes) : null;
    var others = layout.rows.flatMap(function (row, ri) {
      return row.elements.filter(function (element) { return !selected.has(element.id); }).map(function (element) {
        return Object.assign({ rowIndex: ri, sameRow: selectedRowIndices.has(ri), contentBox: element.contentBox }, element.box);
      });
    });
    return {
      fits: Math.abs(actual.x - selection.moving.x - distance) < 0.01 && Math.abs(actual.width - selection.moving.width) < 0.01,
      activeBox: actual,
      activeContentBox: actualContent,
      others: others,
      canvasHeight: layout.height,
    };
  }

  // ─── 选中元素的浮动操作栏（HTML，不参与SVG导出）──────────────

  function actionIcon(path) {
    var icon = document.createElementNS(Core.SVG_NS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<path d="' + path + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
    return icon;
  }

  function buildToolbarPadding(side) {
    var label = side === 'left' ? '左内边距' : '右内边距';
    var trigger = h('button', { type: 'button', class: 'padding-trigger', 'aria-label': '自定义' + label }, [UI.paddingIcon(side)]);
    var display = h('span', { class: 'padding-current', 'aria-live': 'polite' });
    trigger.appendChild(display);
    var input = h('input', {
      type: 'number', min: '0', max: '8', step: 'any', tabindex: '-1',
      'aria-label': '自定义' + label + '（行高比例）', title: label + '（行高比例，0–8）',
    });
    var valueBox = h('div', { class: 'padding-value' }, [trigger, input]);
    var stepper = h('div', { class: 'padding-stepper' });
    var group = h('div', { class: 'toolbar-group toolbar-padding', 'data-padding': side, role: 'group', 'aria-label': label }, [valueBox, stepper]);
    var boundId = null;
    function current() { return State.findElement(App.state, App.selection.elementId); }
    function reset() {
      var value = App.paddingValue(side);
      input.value = value === null ? '' : value;
      input.placeholder = value === null ? '不同' : '';
      display.textContent = value === null ? '不同' : String(value);
    }
    function commit() {
      var found = current(), raw = input.value.trim(), value = Number(raw);
      if (!found || !App.paddingIds().length || !raw || !isFinite(value)) { reset(); return; }
      App.setPadding(side, Core.clamp(value, 0, 8));
      reset();
    }
    UI.bindPaddingScrub(trigger, side, function () { return App.selection.elementId; });
    trigger.addEventListener('click', function () {
      reset();
      valueBox.classList.add('editing');
      input.focus();
      input.select();
    });
    input.addEventListener('change', commit);
    input.addEventListener('focus', function () { valueBox.classList.add('editing'); });
    input.addEventListener('blur', function () {
      reset();
      valueBox.classList.remove('editing');
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === 'Enter') commit();
        else reset();
        input.blur();
      }
    });
    [true, false].forEach(function (increase) {
      var btn = h('button', {
        type: 'button', 'data-action': side + (increase ? '-plus' : '-minus'),
        'aria-label': (increase ? '增加' : '减少') + label,
        title: (increase ? '增加' : '减少') + label + '（每次 0.05 行高）',
      }, [actionIcon(increase ? 'm7 14 5-5 5 5' : 'm7 10 5 5 5-5')]);
      btn.addEventListener('click', function () {
        App.adjustPadding(side, increase ? 0.05 : -0.05);
      });
      stepper.appendChild(btn);
    });
    toolbarPaddingControls.push(function (found) {
      var disabled = !App.paddingIds().length;
      input.disabled = trigger.disabled = disabled;
      var signature = App.selectedIds().join(',');
      if (boundId !== signature || document.activeElement !== input) reset();
      boundId = signature;
      trigger.title = label + '：' + input.value + ' × 行高（左右拖动，每档0.05；点击输入）';
    });
    return group;
  }

  function arrowDirection(element) {
    if (element.type === 'arrow') return element.props.direction;
    if (element.type === 'icon') {
      return Directions.items.find(function (item) { return item.icon === element.props.icon; })?.direction;
    }
  }

  function buildToolbarTurnControls() {
    var group = h('div', { class: 'toolbar-group', role: 'group', 'aria-label': '箭头转向', hidden: '' });
    [
      { step: -1, icon: 'turn-counterclockwise', label: '逆时针转向 45°' },
      { step: 1, icon: 'turn-clockwise', label: '顺时针转向 45°' },
    ].forEach(function (control) {
      var button = h('button', { type: 'button', 'data-control-icon': control.icon, title: control.label, 'aria-label': control.label });
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        var identifier = App.selection.elementId;
        if (!identifier || App.selectedIds().length !== 1) return;
        App.update(function (state) {
          var found = State.findElement(state, identifier);
          if (!found) return state;
          var direction = Directions.turn(arrowDirection(found.element), control.step);
          if (!direction) return state;
          var patch = found.element.type === 'arrow' ? { direction: direction } : { icon: Directions.identifier(direction) };
          return State.updateElementProps(state, identifier, patch);
        });
      });
      group.appendChild(button);
    });
    return group;
  }

  function buildElementToolbar() {
    var actions = [
      { key: 'move-left', group: '移动元素', label: '向左移动元素', path: 'M19 12H5m6-6-6 6 6 6' },
      { key: 'move-right', group: '移动元素', label: '向右移动元素', path: 'M5 12h14m-6-6 6 6-6 6' },
      { key: 'delete', group: '管理元素', label: '删除元素', icon: 'delete' },
    ];
    var actionRow = h('div', { class: 'toolbar-actions' });
    var groups = {};
    elementToolbar.appendChild(actionRow);
    actions.forEach(function (action) {
      if (action.key === 'delete') {
        actionRow.appendChild(buildToolbarPadding('left'));
        actionRow.appendChild(buildToolbarPadding('right'));
        toolbarTurnControls = buildToolbarTurnControls();
        actionRow.appendChild(toolbarTurnControls);
      }
      if (!groups[action.group]) {
        groups[action.group] = h('div', { class: 'toolbar-group', role: 'group', 'aria-label': action.group });
        actionRow.appendChild(groups[action.group]);
      }
      var btn = h('button', {
        type: 'button', 'data-action': action.key, 'aria-label': action.label,
        title: action.label,
        'data-control-icon': action.icon,
      }, action.path ? [actionIcon(action.path)] : []);
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var id = App.selection.elementId;
        if (!id || !State.findElement(App.state, id)) return;
        if (action.key === 'delete') {
          App.deleteSelection();
          UI.toast('选中元素已删除', 'success');
          return;
        }
        if (action.key === 'move-left' || action.key === 'move-right') {
          if (freeMovementEnabled()) return;
          var direction = action.key === 'move-left' ? -1 : 1;
          var moved = Render.moveVisualElementsBy(App.state, App.layout, App.selectedIds(), direction);
          App.update(function () { return moved; });
        }
      });
      groups[action.group].appendChild(btn);
    });
    toolbarMoveGroup = groups['移动元素'];
    resetPositionButton = h('button', { type: 'button', 'data-action': 'reset-position', text: '恢复排版', hidden: '' });
    resetPositionButton.addEventListener('click', function () {
      var identifiers = App.selectedIds();
      App.update(function (state) { return State.resetElementPositions(state, identifiers); });
    });
    actionRow.appendChild(resetPositionButton);
    toolbarElementAlign = h('div', { class: 'toolbar-group toolbar-element-align', 'data-element-align': '', role: 'group', 'aria-label': '元素对齐', hidden: '' });
    [
      { value: 'left', label: '元素贴左', icon: 'element-align-left' },
      { value: 'center', label: '元素居中', icon: 'element-align-center' },
      { value: 'right', label: '元素贴右', icon: 'element-align-right' },
    ].forEach(function (opt) {
      var btn = h('button', { type: 'button', 'data-value': opt.value, title: opt.label, 'aria-label': opt.label, 'aria-pressed': 'false' }, [
        UI.toolIcon(opt.icon),
      ]);
      btn.addEventListener('click', function () {
        if (toolbarElementAlign.hidden) return;
        App.setAlignment('elementAlign', opt.value);
      });
      toolbarElementAlign.appendChild(btn);
    });
    actionRow.appendChild(toolbarElementAlign);
    var alignRow = h('div', { class: 'toolbar-alignments' });
    elementToolbar.appendChild(alignRow);
    toolbarBoldButton = h('button', {
      type: 'button', 'data-action': 'bold', title: '加粗', 'aria-label': '文字加粗', 'aria-pressed': 'false', hidden: '',
    }, [UI.toolIcon('bold')]);
    toolbarBoldButton.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var targets = App.alignmentTargets('align');
      if (!targets.length) return;
      var allBold = targets.every(function (targetId) {
        return Boolean(State.findElement(App.state, targetId)?.element.props.bold);
      });
      App.update(function (st) {
        return State.updateElementsProps(st, targets, { bold: !allBold });
      });
    });
    alignRow.appendChild(toolbarBoldButton);
    function buildToolbarAlignGroup(key, className, label, options) {
      var group = h('div', { class: 'toolbar-group ' + className, 'data-align': key, role: 'group', 'aria-label': label, hidden: '' });
      options.forEach(function (opt) {
        var btn = h('button', { type: 'button', 'data-value': opt.value, title: opt.label, 'aria-label': opt.label, 'aria-pressed': 'false' }, [
          UI.toolIcon(opt.icon),
        ]);
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var id = App.selection.elementId;
          if (!id || !State.findElement(App.state, id) || group.hidden) return;
          App.setAlignment(key, opt.value);
        });
        group.appendChild(btn);
      });
      return group;
    }

    toolbarTextAlign = buildToolbarAlignGroup('align', 'toolbar-text-align', '文字对齐', [
      { value: 'left', label: '文字左对齐', icon: 'align-left' },
      { value: 'center', label: '文字居中', icon: 'align-center' },
      { value: 'right', label: '文字右对齐', icon: 'align-right' },
    ]);
    alignRow.appendChild(toolbarTextAlign);
    toolbarContentAlign = buildToolbarAlignGroup('contentAlign', 'toolbar-content-align', '内容对齐', [
      { value: 'left', label: '内容左对齐', icon: 'align-left' },
      { value: 'right', label: '内容右对齐', icon: 'align-right' },
    ]);
    alignRow.appendChild(toolbarContentAlign);
  }

  function syncElementToolbar() {
    if (!elementToolbar) return;
    var id = App.selection.elementId;
    var found = id && State.findElement(App.state, id);
    document.getElementById('center-panel').classList.toggle('has-element-selection', !!found);
    global.EditorMotion.setToolbarVisible(elementToolbar, !!found);
    if (!found) return;
    var free = freeMovementEnabled();
    if (toolbarMoveGroup) toolbarMoveGroup.hidden = free;
    resetPositionButton.hidden = !App.selectedIds().some(function (identifier) {
      return State.findElement(App.state, identifier).element.props.positionOffset;
    });
    var showElementAlign = !free && App.state.widthMode === 'fixed' && App.selectedIds().length > 0;
    toolbarElementAlign.hidden = !showElementAlign;
    if (showElementAlign) {
      var currentElementAlign = App.alignmentValue('elementAlign');
      toolbarElementAlign.querySelectorAll('button').forEach(function (btn) {
        var active = btn.dataset.value === currentElementAlign;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    toolbarTurnControls.hidden = App.selectedIds().length !== 1 || !Directions.canTurn(arrowDirection(found.element));
    toolbarPaddingControls.forEach(function (sync) { sync(found); });
    var textTargets = App.alignmentTargets('align');
    if (toolbarBoldButton) {
      toolbarBoldButton.hidden = !textTargets.length;
      if (textTargets.length) {
        var allBold = textTargets.every(function (targetId) {
          return Boolean(State.findElement(App.state, targetId)?.element.props.bold);
        });
        toolbarBoldButton.setAttribute('aria-pressed', String(allBold));
      }
    }
    function syncToolbarAlignGroup(group, key) {
      if (!group) return;
      var targets = App.alignmentTargets(key);
      group.hidden = !targets.length;
      if (!targets.length) return;
      var currentValue = App.alignmentValue(key);
      group.querySelectorAll('button').forEach(function (btn) {
        var active = btn.dataset.value === currentValue;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    syncToolbarAlignGroup(toolbarTextAlign, 'align');
    syncToolbarAlignGroup(toolbarContentAlign, 'contentAlign');
    elementToolbar.querySelector('.toolbar-alignments').hidden =
      (!toolbarBoldButton || toolbarBoldButton.hidden) &&
      (!toolbarTextAlign || toolbarTextAlign.hidden) &&
      (!toolbarContentAlign || toolbarContentAlign.hidden);
    elementToolbar.querySelector('[data-action="move-left"]').disabled = free || Render.moveVisualElementsBy(App.state, App.layout, App.selectedIds(), -1) === App.state;
    elementToolbar.querySelector('[data-action="move-right"]').disabled = free || Render.moveVisualElementsBy(App.state, App.layout, App.selectedIds(), 1) === App.state;
    ['left', 'right'].forEach(function (side) {
      var values = App.paddingIds().map(function (paddingId) { return State.findElement(App.state, paddingId).element.props.padding[side]; });
      elementToolbar.querySelector('[data-action="' + side + '-minus"]').disabled = !values.some(function (v) { return v > 0; });
      elementToolbar.querySelector('[data-action="' + side + '-plus"]').disabled = !values.some(function (v) { return v < 8; });
    });
    positionElementToolbar();
  }

  function positionElementToolbar() {
    syncSelectionOverlay(false);
    if (altInspectActive) syncAltInspect();
    if (global.MobileLite?.isActive?.()) return;
    if (!elementToolbar || elementToolbar.hidden || !svg) return;
    // 不插入DOM，也不重建按钮：移动/调边距后焦点仍留在当前按钮。
    var selected = Array.prototype.slice.call(svg.querySelectorAll('g.element.selected'));
    if (!selected.length) {
      global.EditorMotion.setToolbarVisible(elementToolbar, false);
      return;
    }
    var area = canvasScroll.getBoundingClientRect();
    var right = area.left + canvasScroll.clientWidth;
    var bottom = area.top + canvasScroll.clientHeight - parseFloat(getComputedStyle(canvasScroll).paddingBottom);
    var centerPanel = document.getElementById('center-panel');
    var center = centerPanel.getBoundingClientRect();
    var rects = selected.map(function (node) { return node.getBoundingClientRect(); });
    var el = { left: Math.min.apply(null, rects.map(function (r) { return r.left; })),
      right: Math.max.apply(null, rects.map(function (r) { return r.right; })),
      top: Math.min.apply(null, rects.map(function (r) { return r.top; })),
      bottom: Math.max.apply(null, rects.map(function (r) { return r.bottom; })) };
    elementToolbar.style.maxWidth = Math.max(80, canvasScroll.clientWidth - 16) + 'px';
    var size = { width: elementToolbar.offsetWidth, height: elementToolbar.offsetHeight };
    // 工具栏换行后可能盖住加行按钮。
    centerPanel.style.setProperty('--element-toolbar-gap', Math.ceil(size.height + 12) + 'px');
    var left = Core.clamp((el.left + el.right - size.width) / 2, area.left + 8, right - size.width - 8);
    var top = el.bottom + 8;
    if (top + size.height > bottom - 8) top = el.top - size.height - 8;
    top = Core.clamp(top, area.top + 8, Math.max(area.top + 8, bottom - size.height - 8));
    global.EditorMotion.placeToolbar(elementToolbar, Math.round(left - center.left), Math.round(top - center.top), App.selection.elementId);
  }

  function hideIndicators() {
    elIndicator.style.display = 'none';
    rowIndicator.style.display = 'none';
    clearRowHighlights();
  }

  function rowBandByIndex(i) {
    return overlay.querySelector('.row-band[data-row-index="' + i + '"]');
  }

  function clearRowHighlights() {
    UI.$$('.row-band', overlay).forEach(function (b) {
      b.classList.remove('drop-ok', 'drop-invalid');
    });
  }

  // ─── 坐标换算 ──────────────────────────────────────────────

  /** 屏幕坐标 → 标识牌坐标 */
  function toSignPoint(ev) {
    var rect = svg.getBoundingClientRect();
    var layout = App.layout;
    if (!layout || rect.width === 0) return null;
    return {
      x: (ev.clientX - rect.left) * layout.width / rect.width,
      y: (ev.clientY - rect.top) * layout.height / rect.height,
    };
  }

  function rowIndexAt(y) {
    var layout = App.layout;
    if (!layout) return -1;
    for (var i = 0; i < layout.rows.length; i++) {
      var r = layout.rows[i];
      if (y >= r.y && (y < r.y + r.height || (i === layout.rows.length - 1 && y <= r.y + r.height))) return i;
    }
    return -1;
  }

  /**
   * 指针 x 处的落点：{ gap, indicatorX }。gap 为数组间隙序号（moveElement 语义，含被拖元素）。
   * 固定宽度下元素按「元素对齐」分三条通道：左/中通道的数组序 = 视觉序（自左向右），
   * 贴右通道的数组序与视觉序相反（数组靠前者贴右缘）。
   * 因此按被拖元素自身通道计算通道内间隙，再映射回数组间隙与指示线位置：
   * - 左/中：通道内间隙 = 中点在指针左侧的元素数，指示线在该元素左缘
   * - 贴右：通道内间隙 = 中点在指针右侧的元素数，指示线在该元素右缘
   * draggedWidth（可选）：拖入空通道时用于给出指示线的实际落点（居中通道需按宽度居中）。
   */
  function dropTargetAt(rowIndex, x, align, draggedWidth) {
    var rowLayout = App.layout.rows[rowIndex];
    var slots = rowLayout.elements;
    var row = App.state.rows[rowIndex];
    if (row.elements.some(element => element.props.positionOffset?.anchor)) {
      var next = slots.findIndex(slot => x <= slot.box.x + slot.box.width / 2);
      var last = slots[slots.length - 1].box;
      return next < 0 ? { gap: slots.length, indicatorX: last.x + last.width }
        : { gap: next, indicatorX: slots[next].box.x };
    }
    var fixed = App.state.widthMode === 'fixed';
    var lane = fixed && align === 'right' ? 'right'
      : (fixed && align === 'center' ? 'center' : 'left');
    var laneIdx = [];
    for (var i = 0; i < slots.length; i++) {
      var el = row && row.elements[i];
      var a = fixed && el && el.props ? el.props.elementAlign : 'left';
      if (a !== 'right' && a !== 'center') a = 'left';
      if (a === lane) laneIdx.push(i);
    }
    if (laneIdx.length === 0) {
      // 通道内暂无元素：左/中落在内容起点（居中按元素宽度落在牌面中央），
      // 贴右落在牌面右缘
      if (lane === 'center') {
        return {
          gap: slots.length,
          indicatorX: Math.max(0, (App.layout.width - (draggedWidth || 0)) / 2),
        };
      }
      return { gap: slots.length, indicatorX: lane === 'right' ? App.layout.width : 0 };
    }
    var j = 0, gap, indicatorX;
    if (lane === 'right') {
      while (j < laneIdx.length && slots[laneIdx[j]].x + slots[laneIdx[j]].width / 2 > x) j++;
      // 数组靠前者贴右缘：指针右侧的通道元素数 = 落点之前的数组位置
      gap = j === 0 ? laneIdx[0] : laneIdx[j - 1] + 1;
      indicatorX = j === 0
        ? slots[laneIdx[0]].x + slots[laneIdx[0]].width
        : (j < laneIdx.length ? slots[laneIdx[j]].x + slots[laneIdx[j]].width
                              : slots[laneIdx[laneIdx.length - 1]].x);
    } else {
      while (j < laneIdx.length && slots[laneIdx[j]].x + slots[laneIdx[j]].width / 2 < x) j++;
      gap = j < laneIdx.length ? laneIdx[j] : laneIdx[laneIdx.length - 1] + 1;
      indicatorX = j < laneIdx.length ? slots[laneIdx[j]].x
        : slots[laneIdx[laneIdx.length - 1]].x + slots[laneIdx[laneIdx.length - 1]].width;
    }
    return { gap: gap, indicatorX: indicatorX };
  }

  /** 指针 x 处的落点数组间隙序号（align 缺省按左通道；兼容旧调用） */
  function gapIndexAt(rowIndex, x, align) {
    return dropTargetAt(rowIndex, x, align).gap;
  }

  // ─── 点击选中 ──────────────────────────────────────────────

  function onPagePointerDown(ev) {
    if (ev.button !== 0 || ev.isPrimary === false) return;
    var target = ev.target;
    pagePointer = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false,
      control: !!(target && target.closest && target.closest(selectionControls)) };
  }

  function onPagePointerMove(ev) {
    if (!pagePointer || pagePointer.id !== ev.pointerId) return;
    pagePointer.moved = pagePointer.moved || Math.hypot(ev.clientX - pagePointer.x, ev.clientY - pagePointer.y) > 5;
  }

  function onPagePointerUp(ev) {
    if (!pagePointer || pagePointer.id !== ev.pointerId) return;
    onPagePointerMove(ev);
    // 拖选跨出输入框时，click落在共同祖先；必须保留按下位置的语义。
    if (pagePointer.control || pagePointer.moved) suppressNextClick();
    pagePointer = null;
  }

  function onPagePointerCancel(ev) {
    if (pagePointer && pagePointer.id === ev.pointerId) pagePointer = null;
  }

  function onPageClick(ev) {
    if (suppressClick) { suppressClick = false; return; }
    var target = ev.target;
    if (!target || !target.closest || ev.defaultPrevented) return;
    if (document.querySelector('.modal-mask, dialog:modal')) return;
    var g = target.closest('g.element');
    if (g && svg.contains(g)) {
      App.select(g.getAttribute('data-element-id'), { toggle: ev.ctrlKey || ev.metaKey, range: ev.shiftKey });
      return;
    }
    if (!App.selection.elementId) return;
    // 页面空白取消选择，编辑控件及其标签/分组仍用于当前元素。
    if (target.closest(selectionControls)) return;
    App.select(null);
  }

  function suppressNextClick() {
    suppressClick = true;
    // pointerup 后紧跟的 click 属于刚结束的拖动；未产生 click 时立即过期。
    setTimeout(function () { suppressClick = false; }, 0);
  }

  // ─── 键盘：撤销/重做与删除（输入控件保留原生文本编辑）──────

  function onKeyDown(ev) {
    if (ev.defaultPrevented || ev.isComposing) return;
    if (App.projects?.busy || document.querySelector('dialog:modal')) return;
    if (ev.key === 'Escape' && rowDrag) { ev.preventDefault(); finishRowDrag(false); return; }
    if (ev.key === 'Escape' && palettePointerDrag?.active) { ev.preventDefault(); cancelPalettePointerDrag(); return; }
    // 焦点在输入控件内时不拦截（文本编辑优先）
    var t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    // 模态对话框打开时不响应
    if (document.querySelector('.modal-mask')) return;
    if (ev.key === 'Alt' && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      if (App.selectedIds().length > 0 && !positionMovement?.isDragging?.()) {
        ev.preventDefault();
        if (!altInspectActive) {
          altInspectActive = true;
          syncSelectionOverlay(false);
          syncAltInspect();
        }
      }
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'a') {
      ev.preventDefault(); App.selectAll(); return;
    }
    if (ev.key === 'Escape' && App.selection.elementId) {
      ev.preventDefault(); stopAltInspect(); clearNudgeOverlay(); cancelElementDrag(); App.select(null); return;
    }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) App.redo();
      else App.undo();
      return;
    }
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (t && t.closest && t.closest('select, button, summary, [role="tab"], [role="tablist"], [role="menu"]')) return;
      var nudgeIds = App.selectedIds();
      if (!freeMovementEnabled() || !nudgeIds.length || !App.layout) return;
      ev.preventDefault();
      var selectedBoxes = App.layout.rows.flatMap(function (row) { return row.elements; })
        .filter(function (slot) { return nudgeIds.indexOf(slot.id) >= 0; })
        .map(function (slot) { return slot.box; });
      if (!selectedBoxes.length) return;
      var nudgeLimits = global.ElementAlignment.limitsWithinCanvas(selectedBoxes, App.layout.width);
      var rawStep = (ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 10 : 1);
      var step = Core.clamp(rawStep, nudgeLimits.left, nudgeLimits.right);
      if (!step) return;
      var nudged = Render.moveFreeElements(App.state, App.layout, nudgeIds, step, 0);
      if (nudged !== App.state) {
        App.update(function () { return nudged; }, 'nudge');
        showTransientNudgeMeasurements();
      }
      return;
    }
    if (ev.key !== 'Delete' && ev.key !== 'Backspace') return;
    if (!App.selection.elementId) return;
    ev.preventDefault();
    App.deleteSelection();
  }

  function onKeyUp(ev) {
    if (ev.key === 'Alt' && altInspectActive) {
      ev.preventDefault();
      stopAltInspect();
    }
  }

  // ─── 元素指针拖拽（行内排序 / 跨行移动）────────────────────

  var elemDrag = null; // {elementId, rowId, pointerId, active, ghost, dx, dy, startX, startY, target}

  function onElementPointerDown(ev) {
    if (freeMovementEnabled()) return;
    if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    var g = ev.target.closest ? ev.target.closest('g.element') : null;
    if (!g) return; // 空白处按下 → 冒泡为取消选中（click 处理）

    var elementId = g.getAttribute('data-element-id');
    var rowId = g.getAttribute('data-row-id');
    elemDrag = {
      elementId: elementId,
      ids: App.selectedIds().indexOf(elementId) >= 0 ? App.selectedIds() : [elementId],
      rowId: rowId,
      pointerId: ev.pointerId, // 会话锁定该指针：其他指针（如捏合第二指）的事件一律忽略
      active: false,
      ghost: null,
      startX: ev.clientX,
      startY: ev.clientY,
      dx: 0, dy: 0,
    };
    document.addEventListener('pointermove', onElementDragMove);
    document.addEventListener('pointerup', onElementDragEnd);
    document.addEventListener('pointercancel', onElementDragEnd);
    if (ev.pointerType === 'mouse') ev.preventDefault();
  }

  function activateElementDrag(ev) {
    if (App.selectedIds().indexOf(elemDrag.elementId) < 0) App.select(elemDrag.elementId);
    var g = svg.querySelector('g.element[data-element-id="' + elemDrag.elementId + '"]');
    if (!g) { elemDrag = null; return; }
    var rect = g.getBoundingClientRect();
    // 元素在标识牌坐标系中的尺寸
    var found = State.findElement(App.state, elemDrag.elementId);
    if (!found) { elemDrag = null; return; }
    var layoutRow = App.layout.rows.find(function (r) { return r.id === elemDrag.rowId; });
    var slot = layoutRow && layoutRow.elements.find(function (s) { return s.id === elemDrag.elementId; });
    if (!slot) { elemDrag = null; return; }

    var slots = [];
    App.layout.rows.forEach(function (row) { row.elements.forEach(function (s) {
      if (elemDrag.ids.indexOf(s.id) >= 0) slots.push({ id: s.id, ...s.box });
    }); });
    var left = Math.min.apply(null, slots.map(function (s) { return s.x; }));
    var top = Math.min.apply(null, slots.map(function (s) { return s.y; }));
    var viewBoxW = Math.max.apply(null, slots.map(function (s) { return s.x + s.width; })) - left;
    var viewBoxH = Math.max.apply(null, slots.map(function (s) { return s.y + s.height; })) - top;
    var svgRect = svg.getBoundingClientRect(), scale = svgRect.width / App.layout.width;
    rect = { left: svgRect.left + left * scale, top: svgRect.top + top * scale, width: viewBoxW * scale, height: viewBoxH * scale };

    var ghostSvg = document.createElementNS(Core.SVG_NS, 'svg');
    ghostSvg.setAttribute('viewBox', left + ' ' + top + ' ' + Math.max(1, viewBoxW) + ' ' + viewBoxH);
    ghostSvg.style.width = rect.width + 'px';
    ghostSvg.style.height = rect.height + 'px';
    slots.forEach(function (s) {
      var node = svg.querySelector('g.element[data-element-id="' + s.id + '"]');
      if (!node) return;
      var clone = node.cloneNode(true);
      clone.removeAttribute('class');
      var hit = clone.querySelector('.hitbox'); if (hit) hit.remove();
      ghostSvg.appendChild(clone);
      node.classList.add('dragging');
    });

    var ghost = h('div', { class: 'drag-ghost' });
    ghost.appendChild(ghostSvg);
    document.body.appendChild(ghost);

    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';

    g.classList.add('dragging');
    elemDrag.ghost = ghost;
    elemDrag.dx = ev.clientX - rect.left;
    elemDrag.dy = ev.clientY - rect.top;
    elemDrag.active = true;
    document.body.classList.add('drag-in-progress');
  }

  function onElementDragMove(ev) {
    if (!elemDrag || ev.pointerId !== elemDrag.pointerId) return;
    if (!elemDrag.active) {
      if (Math.abs(ev.clientX - elemDrag.startX) + Math.abs(ev.clientY - elemDrag.startY) < 5) return;
      activateElementDrag(ev);
      if (!elemDrag) return;
    }
    elemDrag.ghost.style.left = (ev.clientX - elemDrag.dx) + 'px';
    elemDrag.ghost.style.top = (ev.clientY - elemDrag.dy) + 'px';

    elemDrag.target = null;
    var pt = toSignPoint(ev);
    clearRowHighlights();
    if (!pt) return;
    var ri = rowIndexAt(pt.y);
    if (ri === -1) { elIndicator.style.display = 'none'; return; }
    var rowId = App.state.rows[ri].id;
    // 不能把元素放进…（任何行都可以，包括源行）
    var dragFound = State.findElement(App.state, elemDrag.elementId);
    var dragAlign = dragFound ? dragFound.element.props.elementAlign : null;
    // 拖入空通道时指示线需按被拖元素宽度定位（居中通道）
    var dragWidth = 0;
    App.layout.rows.forEach(function (r) {
      r.elements.forEach(function (s) {
        if (elemDrag.ids.indexOf(s.id) >= 0) {
          var candidate = State.findElement(App.state, s.id);
          if (App.state.widthMode !== 'fixed' || (candidate && candidate.element.props.elementAlign === dragAlign)) dragWidth += s.width;
        }
      });
    });
    var target = dropTargetAt(ri, pt.x, dragAlign, dragWidth);
    showElementIndicator(ri, target.indicatorX);
    rowBandByIndex(ri).classList.add('drop-ok');
    elemDrag.target = { rowId: rowId, gap: target.gap };
  }

  function showElementIndicator(rowIndex, xUnits) {
    var layout = App.layout;
    var rl = layout.rows[rowIndex];
    elIndicator.style.display = 'block';
    elIndicator.style.left = (xUnits / layout.width * 100) + '%';
    elIndicator.style.top = (rl.y / layout.height * 100) + '%';
    elIndicator.style.height = (rl.height / layout.height * 100) + '%';
  }

  function onElementDragEnd(ev) {
    if (!elemDrag || ev.pointerId !== elemDrag.pointerId) return;
    detachElementDragListeners();
    var session = elemDrag;
    elemDrag = null;
    document.body.classList.remove('drag-in-progress');

    if (session.ghost) session.ghost.remove();
    session.ids.forEach(function (id) {
      var g = svg.querySelector('g.element[data-element-id="' + id + '"]');
      if (g) g.classList.remove('dragging');
    });
    hideIndicators();

    if (!session.active) return; // 未构成拖拽 → 交给 click 处理选中
    suppressNextClick();

    if (session.target && ev.type !== 'pointercancel') {
      App.update(function (st) {
        return State.moveElements(st, session.ids, session.target.rowId, session.target.gap);
      });
    }
  }

  function detachElementDragListeners() {
    document.removeEventListener('pointermove', onElementDragMove);
    document.removeEventListener('pointerup', onElementDragEnd);
    document.removeEventListener('pointercancel', onElementDragEnd);
  }

  function cancelElementDrag() {
    if (!elemDrag) return;
    detachElementDragListeners();
    var session = elemDrag;
    elemDrag = null;
    if (session.ghost) session.ghost.remove();
    session.ids.forEach(function (id) {
      var g = svg.querySelector('g.element[data-element-id="' + id + '"]');
      if (g) g.classList.remove('dragging');
    });
    hideIndicators();
    document.body.classList.remove('drag-in-progress');
  }

  // ─── 行拖拽排序 ────────────────────────────────────────────

  var rowDrag = null;

  function rowGraphics() { return Array.from(svg.querySelectorAll('.sign-row:not(.row-drag-ghost)')); }

  function startRowDrag(ev, fromIndex) {
    if (rowDrag || ev.button !== 0) return;
    var point = toSignPoint(ev);
    if (!point) return;
    var scale = App.layout?.height ? (svg.getBoundingClientRect().height / App.layout.height) : 1;
    rowDrag = { from: fromIndex, to: fromIndex, pointer: ev.pointerId, startY: point.y, clientY: ev.clientY, scale: scale, frame: 0, pendingEv: null };
    document.addEventListener('pointermove', onRowDragMove);
    document.addEventListener('pointerup', onRowDragEnd);
    document.addEventListener('pointercancel', onRowDragEnd);
  }

  function applyRowDragMove(ev) {
    var drag = rowDrag;
    if (!drag) return;
    var point = toSignPoint(ev);
    if (!point) return;
    var layout = App.layout;
    var row = layout.rows[drag.from];
    if (!drag.ghost) {
      if (Math.abs(ev.clientY - drag.clientY) < 5) return;
      drag.graphics = rowGraphics();
      drag.bands = Array.from(overlay.querySelectorAll('.row-band'));
      drag.ghost = drag.graphics[drag.from].cloneNode(true);
      drag.ghost.classList.add('row-drag-ghost');
      drag.ghost.setAttribute('aria-hidden', 'true');
      drag.graphics[drag.from].classList.add('row-drag-source');
      svg.appendChild(drag.ghost);
      overlay.parentElement.dataset.movingElements = 'true';
      overlay.parentElement.dataset.sortingRows = 'true';
    }
    var boundary = layout.rows.filter(function (candidate) { return point.y > candidate.y + candidate.height / 2; }).length;
    drag.to = boundary > drag.from ? boundary - 1 : boundary;
    var distance = Core.clamp(point.y - drag.startY, -row.y, layout.height - row.y - row.height);
    drag.ghost.style.translate = '0 ' + distance + 'px';
    var scale = drag.scale || (svg.getBoundingClientRect().height / layout.height);
    drag.graphics.forEach(function (node, index) {
      var offset = index >= drag.to && index < drag.from ? row.height : index > drag.from && index <= drag.to ? -row.height : 0;
      node.style.translate = offset ? '0 ' + offset + 'px' : '';
      drag.bands[index].style.translate = offset ? '0 ' + offset * scale + 'px' : '';
    });
    rowIndicator.style.display = 'block';
    rowIndicator.style.top = layout.rows[drag.to].y / layout.height * 100 + '%';
    rowIndicator.style.height = row.height / layout.height * 100 + '%';
  }

  function onRowDragMove(ev) {
    var drag = rowDrag;
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.frame) {
      applyRowDragMove(ev);
      if (!rowDrag) return;
      drag.frame = window.requestAnimationFrame(function () {
        if (!rowDrag) return;
        rowDrag.frame = 0;
        var latest = rowDrag.pendingEv;
        rowDrag.pendingEv = null;
        if (latest) applyRowDragMove(latest);
      });
    } else {
      drag.pendingEv = ev;
    }
  }

  function onRowDragEnd(ev) {
    if (!rowDrag || ev.pointerId !== rowDrag.pointer) return;
    if (rowDrag.frame) { window.cancelAnimationFrame(rowDrag.frame); rowDrag.frame = 0; }
    if (ev.type === 'pointerup' && (rowDrag.ghost || rowDrag.pendingEv)) applyRowDragMove(ev);
    finishRowDrag(ev.type === 'pointerup');
  }

  function finishRowDrag(commit, animate = true) {
    var drag = rowDrag;
    if (!drag) return;
    if (drag.frame) { window.cancelAnimationFrame(drag.frame); drag.frame = 0; }
    detachRowDragListeners();
    rowDrag = null;
    if (!drag.ghost) return;
    var previous = new Map();
    if (animate) drag.graphics.forEach(function (node, index) {
      var visible = index === drag.from ? drag.ghost : node;
      previous.set(node.dataset.rowId, visible.querySelector('.row-bg').getBoundingClientRect().top);
    });
    drag.ghost.remove();
    drag.graphics[drag.from].classList.remove('row-drag-source');
    drag.graphics.concat(drag.bands).forEach(function (node) { node.style.translate = ''; });
    delete overlay.parentElement.dataset.movingElements;
    delete overlay.parentElement.dataset.sortingRows;
    rowIndicator.style.display = 'none';
    if (commit && drag.to !== drag.from) App.update(function (state) { return State.moveRow(state, drag.from, drag.to); });
    if (!previous.size) return;
    var bounds = svg.getBoundingClientRect();
    var scale = bounds.height / App.layout.height;
    rowGraphics().forEach(function (node, index) {
      var offset = previous.get(node.dataset.rowId) - (bounds.top + App.layout.rows[index].y * scale);
      if (!scale || Math.abs(offset) < .5) return;
      var shift = function (target, distance) {
        global.EditorMotion.play(target, [{ translate: '0 ' + distance + 'px' }, { translate: '0px 0px' }]);
      };
      shift(node, offset / scale);
      shift(rowBandByIndex(index), offset);
    });
  }

  function detachRowDragListeners() {
    document.removeEventListener('pointermove', onRowDragMove);
    document.removeEventListener('pointerup', onRowDragEnd);
    document.removeEventListener('pointercancel', onRowDragEnd);
  }

  // ─── 左栏卡片 / 预设 拖放与实时预演（指针拖拽 + HTML5 DnD）──

  var paletteDropTarget = null, palettePayload = null;
  var palettePointerDrag = null;

  function readDragKind(ev) {
    var types = ev.dataTransfer?.types || [];
    if (Array.prototype.indexOf.call(types, MIME_PRESET) !== -1) return 'preset';
    if (Array.prototype.indexOf.call(types, MIME_NEW) !== -1) return 'new';
    return null;
  }

  function readDragPayload(ev, kind) {
    var mime = kind === 'preset' ? MIME_PRESET : MIME_NEW;
    var raw = ev.dataTransfer.getData(mime) || ev.dataTransfer.getData('text/plain');
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function measurePaletteElement(rowIndex, element, sortX) {
    var row = App.state.rows[rowIndex];
    var rowLayout = App.layout.rows[rowIndex];
    var entries = row.elements.map(function (item, index) {
      var box = rowLayout.elements[index].box;
      return { element: item, sortCenter: box.x + box.width / 2 };
    }).sort(function (first, second) { return first.sortCenter - second.sortCenter; });
    var insertIndex = entries.findIndex(function (entry) { return sortX < entry.sortCenter; });
    if (insertIndex < 0) insertIndex = entries.length;
    if (!element || element.type === 'space' || !element.props.paddingAuto) {
      return {
        insertIndex: insertIndex,
        width: Math.ceil(Math.max(Render.computeElementWidth(element, App.state.rowHeight, App.measure), 1)),
      };
    }
    var fixed = App.state.widthMode === 'fixed';
    function isSameLaneNeighbor(entry) {
      if (!entry || entry.element.type === 'space') return false;
      var align = fixed ? (entry.element.props.elementAlign || 'left') : 'left';
      return align !== 'right' && align !== 'center';
    }
    var pl = isSameLaneNeighbor(entries[insertIndex - 1]) ? 0.1 : 0.2;
    var pr = isSameLaneNeighbor(entries[insertIndex]) ? 0.1 : 0.2;
    var candidate = Object.assign({}, element, {
      props: Object.assign({}, element.props, {
        padding: Object.assign({}, element.props.padding, { left: pl, right: pr }),
      }),
    });
    return {
      insertIndex: insertIndex,
      width: Math.ceil(Math.max(Render.computeElementWidth(candidate, App.state.rowHeight, App.measure), 1)),
    };
  }

  function canFreePlaceInRow(rowIndex, elementWidth) {
    if (!freeMovementEnabled()) return false;
    if (App.state.widthMode === 'fixed') return true;
    return App.layout.rows[rowIndex].contentWidth + elementWidth < App.layout.width;
  }

  function resolvePaletteTarget(clientX, clientY, kind, payload, existingElement) {
    var pt = toSignPoint({ clientX: clientX, clientY: clientY });
    if (!pt) return null;
    var ri = rowIndexAt(pt.y);
    if (ri === -1) return null;
    var row = App.state.rows[ri];
    if (kind === 'preset') {
      return {
        kind: 'preset',
        rowIndex: ri,
        rowId: row.id,
        presetId: payload?.id || null,
        project: payload?.project || null,
        valid: row.elements.length === 0,
      };
    }
    var element = existingElement || (payload?.type ? State.createElement(payload.type, payload.props) : null);
    if (element) {
      var measured = measurePaletteElement(ri, element, pt.x);
      if (canFreePlaceInRow(ri, measured.width)) {
        var canvasWidth = App.layout.width;
        var scale = svg.getBoundingClientRect().width / canvasWidth || 1;
        var rowLayout = App.layout.rows[ri];
        var moving = { x: 0, y: rowLayout.y, width: measured.width, height: rowLayout.height };
        var limits = global.ElementAlignment.limitsWithinCanvas([moving], canvasWidth);
        var others = App.layout.rows.flatMap(function (r, rowIndex) {
          return r.elements.map(function (slot) {
            return Object.assign({ rowIndex: rowIndex, sameRow: rowIndex === ri, contentBox: slot.contentBox }, slot.box);
          });
        });
        var rawX = pt.x - measured.width / 2;
        var aligned = global.ElementAlignment.computeSmartAlignment(
          moving, others, canvasWidth, rawX, scale, limits, positionMovement.isAlignmentEnabled(),
          { canvasHeight: App.layout.height, frameWidth: App.state.frameWidth || 0 }
        );
        return {
          kind: 'new',
          mode: 'free',
          rowIndex: ri,
          rowId: row.id,
          element: element,
          x: aligned.distance,
          width: measured.width,
          sortX: pt.x,
          insertIndex: measured.insertIndex,
          guide: aligned.guide,
          valid: true,
        };
      }
    }
    var orderTarget = dropTargetAt(ri, pt.x, 'left');
    return {
      kind: 'new',
      mode: 'order',
      rowIndex: ri,
      rowId: row.id,
      element: element,
      gap: orderTarget.gap,
      indicatorX: orderTarget.indicatorX,
      valid: true,
    };
  }

  function samePaletteTarget(first, second) {
    if (!first || !second || first.kind !== second.kind || first.rowId !== second.rowId ||
        first.mode !== second.mode || first.valid !== second.valid) return false;
    if (first.kind === 'preset') return first.presetId === second.presetId;
    if (first.mode === 'free') {
      return first.element === second.element && first.insertIndex === second.insertIndex &&
        first.width === second.width && first.guide === second.guide && Math.abs(first.x - second.x) < 0.05;
    }
    return first.element === second.element && first.gap === second.gap;
  }

  function buildPaletteDropState(baseState, layout, target) {
    if (!target || !target.valid) return baseState;
    if (target.kind === 'new' && target.element) {
      if (target.mode === 'free') {
        return Render.placeFreeElement(baseState, layout, target.rowId, target.element, target.x, target.width, target.sortX);
      }
      return State.addElement(baseState, target.rowId, target.element, target.gap);
    }
    if (target.kind === 'preset' && target.presetId) {
      if (target.project && target.project !== App.projects?.current?.id) return baseState;
      return State.applyPreset(baseState, target.presetId, target.rowId);
    }
    return baseState;
  }

  function updatePalettePreviewAt(clientX, clientY, kind, payload, existingElement) {
    var target = resolvePaletteTarget(clientX, clientY, kind, payload, existingElement);
    clearRowHighlights();
    elIndicator.style.display = 'none';
    if (!target) { resetPaletteDrop(); return null; }
    var band = rowBandByIndex(target.rowIndex);
    if (!target.valid) {
      resetPaletteDrop();
      band.classList.add('drop-invalid');
      return null;
    }
    band.classList.add('drop-ok');
    if (target.kind === 'new' && target.mode === 'order') {
      showElementIndicator(target.rowIndex, target.indicatorX);
    }
    if (samePaletteTarget(paletteDropTarget, target)) return target;
    paletteDropTarget = target;
    showPalettePreview(target);
    return target;
  }

  function showPalettePreview(target) {
    var baseline = Render.anchorExistingPositions(App.state, App.layout);
    var built = buildPaletteDropState(baseline, App.layout, target);
    if (built === baseline) {
      palettePreview.setAttribute('hidden', '');
      palettePreview.replaceChildren();
      palettePreview.style.width = '';
      positionMovement?.showGuide(null);
      return;
    }
    var next = State.applyPaddingAuto(built);
    var scale = svg.getBoundingClientRect().width / App.layout.width;
    palettePreview.removeAttribute('hidden');
    if (canvasWrap) canvasWrap.dataset.movingElements = 'true';
    var selectedIds = target.kind === 'new' && target.element ? [target.element.id] : [];
    var layout = syncPreviewSign(palettePreview, next, {
      selectedIds: selectedIds,
      animateExcludeIds: selectedIds,
    });
    palettePreview.style.width = layout.width * scale + 'px';
    if (target.kind === 'new' && target.mode === 'free') {
      var placedSlot = layout.rows[target.rowIndex]?.elements.find(function (slot) { return slot.id === target.element.id; });
      var guideFits = placedSlot && Math.abs(placedSlot.box.x - target.x) < 0.5 && Math.abs(placedSlot.box.width - target.width) < 1;
      var overlayData = null;
      if (placedSlot && positionMovement?.isAlignmentEnabled?.()) {
        var resolvedOthers = layout.rows.flatMap(function (r, rowIndex) {
          return r.elements.filter(function (slot) { return slot.id !== target.element.id; })
            .map(function (slot) {
              return Object.assign({ rowIndex: rowIndex, sameRow: rowIndex === target.rowIndex, contentBox: slot.contentBox }, slot.box);
            });
        });
        var snapAnalysis = global.ElementAlignment.computeSmartAlignment(
          { x: 0, y: placedSlot.box.y, width: placedSlot.box.width, height: placedSlot.box.height },
          resolvedOthers,
          layout.width,
          placedSlot.box.x,
          scale,
          { left: 0, right: layout.width },
          Boolean(guideFits),
          {
            activeBox: placedSlot.box,
            activeContentBox: placedSlot.contentBox,
            resolvedOthers: resolvedOthers,
            canvasHeight: layout.height,
            frameWidth: App.state.frameWidth || 0,
          }
        );
        overlayData = {
          activeBox: placedSlot.box,
          showActiveFrame: true,
          guides: guideFits ? snapAnalysis.guides : [],
          horizontalGuides: snapAnalysis.horizontalGuides,
          anchors: snapAnalysis.anchors,
          measurements: snapAnalysis.measurements,
        };
      }
      positionMovement?.showGuide(guideFits ? target.guide : null, layout.width, overlayData, layout.height);
    } else {
      positionMovement?.showGuide(null);
    }
  }

  var paletteDragFrame = 0;
  var paletteDragPending = null;

  function resetPaletteDrop() {
    if (paletteDragFrame) { window.cancelAnimationFrame(paletteDragFrame); paletteDragFrame = 0; }
    paletteDragPending = null;
    clearRowHighlights();
    elIndicator.style.display = 'none';
    paletteDropTarget = null;
    palettePreview.setAttribute('hidden', '');
    palettePreview.replaceChildren();
    palettePreview.style.width = '';
    if (canvasWrap && !rowDrag) delete canvasWrap.dataset.movingElements;
    positionMovement?.showGuide(null);
  }

  function commitPaletteDrop(target, payload) {
    if (!target || !target.valid) return;
    if (target.kind === 'new') {
      var element = target.element || (payload?.type ? State.createElement(payload.type, payload.props) : null);
      if (!element) return;
      var committedTarget = Object.assign({}, target, { element: element });
      var layoutSnapshot = App.layout;
      App.update(function (st) {
        return buildPaletteDropState(st, layoutSnapshot, committedTarget);
      });
    } else if (target.kind === 'preset') {
      var presetId = target.presetId || payload?.id;
      var projectId = target.project || payload?.project;
      if (!presetId || (projectId && projectId !== App.projects?.current?.id)) return;
      var row = App.state.rows.find(function (item) { return item.id === target.rowId; });
      if (!row || row.elements.length !== 0) {
        SignUI.toast('预设只能放入空行', 'warning');
        return;
      }
      if (SignPresets.apply(presetId, target.rowId)) SignUI.toast('已应用预设', 'success');
    }
  }

  function onPaletteDragOver(ev) {
    if (paletteDragCancelled || App.projects?.busy) return;
    var kind = readDragKind(ev);
    if (!kind) return; // 非本应用拖拽，不拦截
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'copy';

    var existing = paletteDropTarget?.kind === 'new' ? paletteDropTarget.element : null;
    var payload = existing ? null : palettePayload || readDragPayload(ev, kind);
    if (!paletteDragFrame) {
      updatePalettePreviewAt(ev.clientX, ev.clientY, kind, payload, existing);
      paletteDragFrame = window.requestAnimationFrame(function () {
        paletteDragFrame = 0;
        var p = paletteDragPending;
        paletteDragPending = null;
        if (p) updatePalettePreviewAt(p.x, p.y, p.kind, p.payload, p.existing);
      });
    } else {
      paletteDragPending = { x: ev.clientX, y: ev.clientY, kind: kind, payload: payload, existing: existing };
    }
  }

  function onPaletteDragLeave(ev) {
    if (!ev.currentTarget.contains(ev.relatedTarget)) resetPaletteDrop();
  }

  function onPaletteDrop(ev) {
    ev.preventDefault();
    if (paletteDragPending) {
      var pending = paletteDragPending;
      paletteDragPending = null;
      if (paletteDragFrame) { window.cancelAnimationFrame(paletteDragFrame); paletteDragFrame = 0; }
      updatePalettePreviewAt(pending.x, pending.y, pending.kind, pending.payload, pending.existing);
    }
    var kind = readDragKind(ev);
    var target = paletteDropTarget;
    var payload = readDragPayload(ev, kind) || palettePayload;
    if (!paletteDragCancelled && kind && payload && (!target || target.kind !== kind)) {
      target = resolvePaletteTarget(ev.clientX, ev.clientY, kind, payload, null);
    }
    resetPaletteDrop();
    if (paletteDragCancelled || !kind || !payload || kind !== target?.kind) return;
    commitPaletteDrop(target, payload);
  }

  function pointerOverCanvas(clientX, clientY) {
    if (!canvasWrap || !canvasScroll) return false;
    var wrapRect = canvasWrap.getBoundingClientRect();
    var scrollRect = canvasScroll.getBoundingClientRect();
    var left = Math.max(wrapRect.left, scrollRect.left);
    var right = Math.min(wrapRect.right, scrollRect.right);
    var top = Math.max(wrapRect.top, scrollRect.top);
    var bottom = Math.min(wrapRect.bottom, scrollRect.bottom);
    return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
  }

  function adaptGhostInk(node) {
    if (!node) return;
    if (node.getAttribute) {
      var fill = (node.getAttribute('fill') || '').trim().toLowerCase();
      if (fill === '#000' || fill === '#000000' || fill === 'black') {
        node.setAttribute('fill', 'currentColor');
      }
    }
    var children = node.children || [];
    for (var i = 0; i < children.length; i++) adaptGhostInk(children[i]);
  }

  function createPaletteGhost(card, payload, element) {
    var content = null;
    if (payload.kind === 'new' && element && element.type !== 'space') {
      content = Render.renderElementStandalone(element, 42, App.measure, 160).node;
      adaptGhostInk(content);
    } else {
      var preview = card.querySelector('.card-icon svg, .preset-thumb svg');
      if (preview) content = preview.cloneNode(true);
    }
    var ghost = h('div', { class: 'palette-drag-ghost', 'aria-hidden': 'true' }, content ? [content] : []);
    document.body.appendChild(ghost);
    return ghost;
  }

  function suppressNextPaletteClick() {
    suppressPaletteClick = true;
    setTimeout(function () { suppressPaletteClick = false; }, 0);
  }

  function bindPaletteCard(card, payload) {
    card.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      // 触摸保持左栏滚动手势，仅鼠标与手写笔接管为实时指针拖拽。
      if (ev.pointerType === 'touch') return;
      if (ev.target && ev.target.closest && ev.target.closest('.preset-delete')) return;
      if (palettePointerDrag || App.projects?.busy) return;
      ev.preventDefault();
      palettePointerDrag = {
        card: card,
        payload: payload,
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        active: false,
        ghost: null,
        element: null,
      };
      document.addEventListener('pointermove', onPalettePointerMove);
      document.addEventListener('pointerup', onPalettePointerEnd);
      document.addEventListener('pointercancel', onPalettePointerEnd);
    });
  }

  function onPalettePointerMove(ev) {
    var drag = palettePointerDrag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) <= 5) return;
      drag.active = true;
      drag.card.classList.add('dragging');
      document.body.classList.add('drag-in-progress');
      if (drag.payload.kind === 'new' && drag.payload.type) {
        drag.element = State.createElement(drag.payload.type, drag.payload.props);
      }
      drag.ghost = createPaletteGhost(drag.card, drag.payload, drag.element);
    }
    drag.ghost.style.left = ev.clientX + 'px';
    drag.ghost.style.top = ev.clientY + 'px';
    if (pointerOverCanvas(ev.clientX, ev.clientY)) {
      var target = updatePalettePreviewAt(ev.clientX, ev.clientY, drag.payload.kind, drag.payload, drag.element);
      drag.ghost.hidden = Boolean(target) || Boolean(overlay.querySelector('.row-band.drop-invalid'));
    } else {
      resetPaletteDrop();
      drag.ghost.hidden = false;
    }
  }

  function onPalettePointerEnd(ev) {
    var drag = palettePointerDrag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    detachPalettePointerListeners();
    palettePointerDrag = null;
    drag.card.classList.remove('dragging');
    document.body.classList.remove('drag-in-progress');
    if (drag.ghost) drag.ghost.remove();
    if (!drag.active) return;
    suppressNextPaletteClick();
    var target = null;
    if (ev.type === 'pointerup' && pointerOverCanvas(ev.clientX, ev.clientY)) {
      target = updatePalettePreviewAt(ev.clientX, ev.clientY, drag.payload.kind, drag.payload, drag.element);
    }
    resetPaletteDrop();
    if (target && target.valid) commitPaletteDrop(target, drag.payload);
  }

  function detachPalettePointerListeners() {
    document.removeEventListener('pointermove', onPalettePointerMove);
    document.removeEventListener('pointerup', onPalettePointerEnd);
    document.removeEventListener('pointercancel', onPalettePointerEnd);
  }

  function cancelPalettePointerDrag() {
    if (!palettePointerDrag) return;
    var drag = palettePointerDrag;
    detachPalettePointerListeners();
    palettePointerDrag = null;
    drag.card.classList.remove('dragging');
    document.body.classList.remove('drag-in-progress');
    if (drag.ghost) drag.ghost.remove();
    resetPaletteDrop();
  }

  // ─── 行管理动作 ────────────────────────────────────────────

  function confirmDeleteRow(index) {
    var rowId = App.state.rows[index].id;
    if (App.state.rows[index].elements.length === 0) {
      // 空行无内容可丢，直接删除免去确认
      App.update(function (st) { return State.deleteRow(st, rowId); });
      SignUI.toast('已删除空行', 'success');
      return;
    }
    SignUI.confirmDialog('确定要删除此行吗？行内 ' + App.state.rows[index].elements.length + ' 个元素将一并删除。', '删除行', '删除', 'delete').then(function (ok) {
      if (!ok) return;
      // 确认回调时行序可能已变，按 id 删而非按下标
      App.update(function (st) { return State.deleteRow(st, rowId); });
      SignUI.toast('行已删除', 'success');
    });
  }

  function registerContextMenus() {
    var Menu = global.EditorContextMenu;
    if (!Menu) return;
    var appRoot = document.getElementById('app');
    if (!appRoot) return;

    function elementSwatch(el) {
      if (!el || !el.props) return undefined;
      if (el.type === 'number-line') return el.props.lines?.[0]?.color;
      if (el.type === 'text-line') return el.props.blockColor;
      if (el.type === 'exit' || el.type === 'divider') return el.props.color;
      if (el.type === 'arrow' || el.type === 'icon') return el.props.color;
      return el.props.backgroundColor || undefined;
    }

    function duplicateElementsByIds(ids) {
      if (!ids || !ids.length) return;
      var text = State.serializeElements(App.state, ids);
      var data = State.deserializeElements(text);
      var primary = State.findElement(App.state, ids[ids.length - 1]);
      if (!primary) return;
      App.update(function (st) {
        return State.pasteElements(st, data, primary.rowId, primary.index + 1);
      }, null, { selectNew: true });
      UI.toast('已创建 ' + ids.length + ' 个元素副本', 'success');
    }

    function turnElementArrow(identifier, step) {
      App.update(function (state) {
        var found = State.findElement(state, identifier);
        if (!found) return state;
        var direction = Directions.turn(arrowDirection(found.element), step);
        if (!direction) return state;
        var patch = found.element.type === 'arrow' ? { direction: direction } : { icon: Directions.identifier(direction) };
        return State.updateElementProps(state, identifier, patch);
      });
    }

    function buildSingleElementMenu(elementId) {
      return function () {
        var found = State.findElement(App.state, elementId);
        if (!found) return null;
        var el = found.element;
        var row = App.state.rows[found.rowIndex];
        var typeName = global.SignPanel?.TYPE_NAMES?.[el.type] || '元素';
        var dir = arrowDirection(el);
        var canTurn = Directions.canTurn(dir);
        var free = freeMovementEnabled();
        var fixed = App.state.widthMode === 'fixed';
        var items = [];

        // 按元素类型变化的核心操作
        if (canTurn) {
          items.push({
            type: 'strip',
            label: '方向旋转',
            keepOpen: true,
            items: [
              { id: 'el-turn-ccw', label: '−45°', controlIcon: 'turn-counterclockwise', title: '逆时针转向 45°', action: function () { turnElementArrow(el.id, -1); } },
              { id: 'el-turn-180', label: '180°', title: '反向 180°', action: function () { turnElementArrow(el.id, 4); } },
              { id: 'el-turn-cw', label: '+45°', controlIcon: 'turn-clockwise', title: '顺时针转向 45°', action: function () { turnElementArrow(el.id, 1); } },
            ],
          });
        }
        if (el.type === 'bilingual-text' || el.type === 'small-bilingual-text') {
          var currentAlign = el.props.align || 'left';
          items.push({
            type: 'strip',
            label: '文字样式与对齐',
            keepOpen: true,
            items: [
              {
                id: 'el-text-bold',
                icon: 'bold',
                title: '文字加粗',
                ariaLabel: '文字加粗',
                active: Boolean(el.props.bold),
                action: function () {
                  App.update(function (st) {
                    var live = State.findElement(st, el.id);
                    return live ? State.updateElementProps(st, el.id, { bold: !live.element.props.bold }) : st;
                  });
                },
              },
              { id: 'el-text-left', icon: 'align-left', title: '左对齐', ariaLabel: '文字左对齐', active: currentAlign === 'left', action: function () { App.setAlignment('align', 'left'); } },
              { id: 'el-text-center', icon: 'align-center', title: '居中', ariaLabel: '文字居中', active: currentAlign === 'center', action: function () { App.setAlignment('align', 'center'); } },
              { id: 'el-text-right', icon: 'align-right', title: '右对齐', ariaLabel: '文字右对齐', active: currentAlign === 'right', action: function () { App.setAlignment('align', 'right'); } },
            ],
          });
        }
        if (el.type === 'number-line' || el.type === 'text-line' || el.type === 'exit') {
          var contentAlign = el.props.align || 'left';
          items.push({
            type: 'strip',
            label: '内容对齐',
            keepOpen: true,
            items: [
              { id: 'el-content-left', icon: 'align-left', title: '内容靠左', ariaLabel: '内容靠左', active: contentAlign === 'left', action: function () { App.setAlignment('contentAlign', 'left'); } },
              { id: 'el-content-right', icon: 'align-right', title: '内容靠右', ariaLabel: '内容靠右', active: contentAlign === 'right', action: function () { App.setAlignment('contentAlign', 'right'); } },
            ],
          });
        }
        if (el.type === 'number-line') {
          items.push({
            id: 'el-add-line',
            label: '添加一条线路',
            icon: 'add',
            disabled: el.props.align === 'right',
            action: function () {
              App.update(function (st) {
                var live = State.findElement(st, el.id);
                if (!live || live.element.props.align === 'right') return st;
                return State.updateElementProps(st, el.id, {
                  lines: (live.element.props.lines || []).concat([{ number: '', color: '#424A52' }]),
                });
              });
              global.SignPanel?.focusPrimaryControl?.('edit');
            },
          });
        }
        if (el.type === 'text-line') {
          items.push({
            id: 'el-name-sink',
            label: '线路名下沉',
            checked: Boolean(el.props.nameSink),
            keepOpen: true,
            action: function () {
              App.update(function (st) {
                var live = State.findElement(st, el.id);
                return live ? State.updateElementProps(st, el.id, { nameSink: !live.element.props.nameSink }) : st;
              });
            },
          });
        }

        items.push({ type: 'separator' });

        // 位置、对齐与跨行操作
        if (fixed && !free) {
          var elementAlign = el.props.elementAlign || 'left';
          items.push({
            type: 'strip',
            label: '元素对齐',
            keepOpen: true,
            items: [
              { id: 'el-align-left', icon: 'element-align-left', title: '元素贴左', ariaLabel: '元素贴左', active: elementAlign === 'left', action: function () { App.setAlignment('elementAlign', 'left'); } },
              { id: 'el-align-center', icon: 'element-align-center', title: '元素居中', ariaLabel: '元素居中', active: elementAlign === 'center', action: function () { App.setAlignment('elementAlign', 'center'); } },
              { id: 'el-align-right', icon: 'element-align-right', title: '元素贴右', ariaLabel: '元素贴右', active: elementAlign === 'right', action: function () { App.setAlignment('elementAlign', 'right'); } },
            ],
          });
        }
        if (!free) {
          var canLeft = Render.moveVisualElementsBy(App.state, App.layout, [el.id], -1) !== App.state;
          var canRight = Render.moveVisualElementsBy(App.state, App.layout, [el.id], 1) !== App.state;
          items.push({
            type: 'strip',
            label: '行内移位',
            keepOpen: true,
            items: [
              { id: 'el-move-left', label: '左移', icon: 'arrow-left', disabled: !canLeft, action: function () {
                var moved = Render.moveVisualElementsBy(App.state, App.layout, [el.id], -1);
                App.update(function () { return moved; });
              } },
              { id: 'el-move-right', label: '右移', icon: 'arrow-right', disabled: !canRight, action: function () {
                var moved = Render.moveVisualElementsBy(App.state, App.layout, [el.id], 1);
                App.update(function () { return moved; });
              } },
            ],
          });
        }
        if (el.props.positionOffset) {
          items.push({
            id: 'el-reset-position',
            label: '恢复排版位置',
            action: function () {
              App.update(function (st) { return State.resetElementPositions(st, [el.id]); });
              UI.toast('已恢复排版位置', 'success');
            },
          });
        }
        if (App.state.rows.length > 1) {
          if (found.rowIndex > 0) {
            items.push({
              id: 'el-move-row-up',
              label: '移至上一行（第 ' + found.rowIndex + ' 行）',
              action: function () {
                var targetRow = App.state.rows[found.rowIndex - 1];
                if (!targetRow) return;
                App.update(function (st) {
                  var cleaned = State.resetElementPositions(st, [el.id]);
                  return State.moveElement(cleaned, el.id, targetRow.id, targetRow.elements.length);
                });
              },
            });
          }
          if (found.rowIndex < App.state.rows.length - 1) {
            items.push({
              id: 'el-move-row-down',
              label: '移至下一行（第 ' + (found.rowIndex + 2) + ' 行）',
              action: function () {
                var targetRow = App.state.rows[found.rowIndex + 1];
                if (!targetRow) return;
                App.update(function (st) {
                  var cleaned = State.resetElementPositions(st, [el.id]);
                  return State.moveElement(cleaned, el.id, targetRow.id, targetRow.elements.length);
                });
              },
            });
          }
        }
        if (el.type !== 'space' && (el.props.padding?.left || el.props.padding?.right)) {
          items.push({
            id: 'el-clear-padding',
            label: '清除左右内边距',
            controlIcon: 'clear',
            action: function () {
              App.update(function (st) {
                return State.updateElementProps(st, el.id, { padding: { left: 0, right: 0 } });
              });
            },
          });
        }

        items.push({ type: 'separator' });
        items.push(
          { id: 'el-copy', label: '复制', controlIcon: 'copy', shortcut: 'Ctrl+C', action: function () { global.SignClipboard?.copy(false); } },
          { id: 'el-cut', label: '剪切', controlIcon: 'cut', shortcut: 'Ctrl+X', action: function () { global.SignClipboard?.copy(true); } },
          { id: 'el-duplicate', label: '创建副本', controlIcon: 'copy', action: function () { duplicateElementsByIds([el.id]); } },
          { id: 'el-paste', label: '粘贴到右侧', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.SignClipboard?.paste(); } },
        );
        items.push({ type: 'separator' });
        items.push(
          ...global.EditorWorkflow.styleItems('guidance', el, values =>
            App.update(project => State.updateElementProps(project, elementId, values)),
          ),
        );
        items.push({ type: 'separator' });
        items.push({
          id: 'el-delete',
          label: '删除元素',
          controlIcon: 'delete',
          shortcut: 'Del',
          danger: true,
          action: function () {
            App.deleteSelection();
            UI.toast('选中元素已删除', 'success');
          },
        });

        return {
          title: typeName,
          subtitle: '第 ' + (found.rowIndex + 1) + ' 行',
          swatch: elementSwatch(el),
          items: items,
        };
      };
    }

    function buildMultiSelectionMenu() {
      return function () {
        var ids = App.selectedIds();
        if (ids.length < 2) return ids.length === 1 ? buildSingleElementMenu(ids[0])() : null;
        var free = freeMovementEnabled();
        var fixed = App.state.widthMode === 'fixed';
        var hasTextAlign = App.alignmentTargets('align').length > 0;
        var hasContentAlign = App.alignmentTargets('contentAlign').length > 0;
        var hasOffset = ids.some(function (id) { return Boolean(State.findElement(App.state, id)?.element.props.positionOffset); });
        var items = [];

        if (hasTextAlign) {
          var textAlign = App.alignmentValue('align');
          var textIds = App.alignmentTargets('align');
          var allBold = textIds.every(function (tid) { return Boolean(State.findElement(App.state, tid)?.element.props.bold); });
          items.push({
            type: 'strip',
            label: '文字样式与对齐',
            keepOpen: true,
            items: [
              {
                id: 'multi-text-bold',
                icon: 'bold',
                title: '文字加粗',
                ariaLabel: '文字加粗',
                active: allBold,
                action: function () {
                  var targets = App.alignmentTargets('align');
                  var nextBold = !targets.every(function (tid) { return Boolean(State.findElement(App.state, tid)?.element.props.bold); });
                  App.update(function (st) { return State.updateElementsProps(st, targets, { bold: nextBold }); });
                },
              },
              { id: 'multi-text-left', icon: 'align-left', title: '左对齐', ariaLabel: '文字左对齐', active: textAlign === 'left', action: function () { App.setAlignment('align', 'left'); } },
              { id: 'multi-text-center', icon: 'align-center', title: '居中', ariaLabel: '文字居中', active: textAlign === 'center', action: function () { App.setAlignment('align', 'center'); } },
              { id: 'multi-text-right', icon: 'align-right', title: '右对齐', ariaLabel: '文字右对齐', active: textAlign === 'right', action: function () { App.setAlignment('align', 'right'); } },
            ],
          });
        }
        if (hasContentAlign) {
          var contentAlign = App.alignmentValue('contentAlign');
          items.push({
            type: 'strip',
            label: '内容对齐',
            keepOpen: true,
            items: [
              { id: 'multi-content-left', icon: 'align-left', title: '内容靠左', ariaLabel: '内容靠左', active: contentAlign === 'left', action: function () { App.setAlignment('contentAlign', 'left'); } },
              { id: 'multi-content-right', icon: 'align-right', title: '内容靠右', ariaLabel: '内容靠右', active: contentAlign === 'right', action: function () { App.setAlignment('contentAlign', 'right'); } },
            ],
          });
        }
        if (fixed && !free) {
          var elemAlign = App.alignmentValue('elementAlign');
          items.push({
            type: 'strip',
            label: '元素对齐',
            keepOpen: true,
            items: [
              { id: 'multi-align-left', icon: 'element-align-left', title: '元素贴左', ariaLabel: '元素贴左', active: elemAlign === 'left', action: function () { App.setAlignment('elementAlign', 'left'); } },
              { id: 'multi-align-center', icon: 'element-align-center', title: '元素居中', ariaLabel: '元素居中', active: elemAlign === 'center', action: function () { App.setAlignment('elementAlign', 'center'); } },
              { id: 'multi-align-right', icon: 'element-align-right', title: '元素贴右', ariaLabel: '元素贴右', active: elemAlign === 'right', action: function () { App.setAlignment('elementAlign', 'right'); } },
            ],
          });
        }
        if (!free) {
          var canLeft = Render.moveVisualElementsBy(App.state, App.layout, ids, -1) !== App.state;
          var canRight = Render.moveVisualElementsBy(App.state, App.layout, ids, 1) !== App.state;
          items.push({
            type: 'strip',
            label: '整体移位',
            keepOpen: true,
            items: [
              { id: 'multi-move-left', label: '左移', icon: 'arrow-left', disabled: !canLeft, action: function () {
                var moved = Render.moveVisualElementsBy(App.state, App.layout, App.selectedIds(), -1);
                App.update(function () { return moved; });
              } },
              { id: 'multi-move-right', label: '右移', icon: 'arrow-right', disabled: !canRight, action: function () {
                var moved = Render.moveVisualElementsBy(App.state, App.layout, App.selectedIds(), 1);
                App.update(function () { return moved; });
              } },
            ],
          });
        }
        if (hasOffset) {
          items.push({
            id: 'multi-reset-position',
            label: '恢复全部排版位置',
            action: function () {
              App.update(function (st) { return State.resetElementPositions(st, App.selectedIds()); });
              UI.toast('已恢复排版位置', 'success');
            },
          });
        }

        items.push({ type: 'separator' });
        items.push(
          { id: 'multi-copy', label: '复制 ' + ids.length + ' 个元素', controlIcon: 'copy', shortcut: 'Ctrl+C', action: function () { global.SignClipboard?.copy(false); } },
          { id: 'multi-cut', label: '剪切 ' + ids.length + ' 个元素', controlIcon: 'cut', shortcut: 'Ctrl+X', action: function () { global.SignClipboard?.copy(true); } },
          { id: 'multi-duplicate', label: '创建副本', controlIcon: 'copy', action: function () { duplicateElementsByIds(App.selectedIds()); } },
          { id: 'multi-paste', label: '粘贴', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.SignClipboard?.paste(); } },
          { id: 'multi-deselect', label: '取消选择', shortcut: 'Esc', action: function () { App.select(null); } },
          { type: 'separator' },
          {
            id: 'multi-delete',
            label: '删除所选 ' + ids.length + ' 个元素',
            controlIcon: 'delete',
            shortcut: 'Del',
            danger: true,
            action: function () {
              App.deleteSelection();
              UI.toast('选中元素已删除', 'success');
            },
          },
        );
        return {
          title: '批量编辑',
          subtitle: '已选 ' + ids.length + ' 项',
          items: items,
        };
      };
    }

    function buildRowMenu(rowId) {
      return function () {
        var rowIndex = App.state.rows.findIndex(function (r) { return r.id === rowId; });
        if (rowIndex < 0) return null;
        var row = App.state.rows[rowIndex];
        var count = row.elements.length;
        var items = [
          {
            id: 'row-paste',
            label: '粘贴到此行',
            controlIcon: 'paste',
            shortcut: 'Ctrl+V',
            action: function () {
              global.SignClipboard?.paste(rowId);
            },
          },
          count > 0 ? {
            id: 'row-select-all',
            label: '选中本行全部元素（' + count + '）',
            action: function () {
              var ids = row.elements.map(function (el) { return el.id; });
              App.selectMany(ids, ids[0], ids[0]);
            },
          } : null,
          { type: 'separator' },
          {
            id: 'row-insert-above',
            label: '在上方插入新行',
            icon: 'add',
            action: function () {
              App.update(function (st) { return State.addRow(st, rowIndex); });
              UI.toast('已在上方插入新行', 'success');
            },
          },
          {
            id: 'row-insert-below',
            label: '在下方插入新行',
            icon: 'add',
            action: function () {
              App.update(function (st) { return State.addRow(st, rowIndex + 1); });
              UI.toast('已在下方插入新行', 'success');
            },
          },
          App.state.rows.length > 1 ? {
            type: 'strip',
            label: '调整行序',
            keepOpen: true,
            items: [
              { id: 'row-move-up', label: '上移一行', icon: 'arrow-up', disabled: rowIndex <= 0, action: function () {
                var idx = App.state.rows.findIndex(function (r) { return r.id === rowId; });
                if (idx > 0) App.update(function (st) { return State.moveRow(st, idx, idx - 1); });
              } },
              { id: 'row-move-down', label: '下移一行', icon: 'arrow-down', disabled: rowIndex >= App.state.rows.length - 1, action: function () {
                var idx = App.state.rows.findIndex(function (r) { return r.id === rowId; });
                if (idx >= 0 && idx < App.state.rows.length - 1) App.update(function (st) { return State.moveRow(st, idx, idx + 1); });
              } },
            ],
          } : null,
          {
            id: 'row-duplicate',
            label: '复制此行',
            controlIcon: 'copy',
            action: function () {
              App.update(function (st) { return State.duplicateRow(st, rowId); });
              UI.toast('已复制第 ' + (rowIndex + 1) + ' 行', 'success');
            },
          },
          {
            id: 'row-save-preset',
            label: '将此行存为预设…',
            controlIcon: 'preset',
            disabled: count === 0,
            action: function () { global.SignPresets?.promptSave(rowId); },
          },
          row.backgroundColor ? {
            id: 'row-clear-bg',
            label: '清除本行背景色',
            action: function () {
              App.update(function (st) { return State.updateRowSettings(st, rowId, { backgroundColor: null }); });
              UI.toast('已恢复继承牌面背景色', 'success');
            },
          } : null,
          { type: 'separator' },
          count > 0 ? {
            id: 'row-clear-elements',
            label: '清空本行元素',
            controlIcon: 'clear',
            danger: true,
            action: function () {
              App.update(function (st) { return State.clearRow(st, rowId); });
              UI.toast('已清空第 ' + (rowIndex + 1) + ' 行', 'success');
            },
          } : null,
          {
            id: 'row-delete',
            label: '删除此行',
            controlIcon: 'delete',
            disabled: App.state.rows.length <= 1,
            danger: true,
            action: function () {
              var idx = App.state.rows.findIndex(function (r) { return r.id === rowId; });
              if (idx >= 0) confirmDeleteRow(idx);
            },
          },
        ];
        return {
          title: '第 ' + (rowIndex + 1) + ' 行',
          subtitle: count ? count + ' 个元素' : '空行',
          swatch: row.backgroundColor || undefined,
          items: items,
        };
      };
    }

    // 1. 左栏元素卡片
    Menu.register(function (ctx) {
      if (appRoot.hidden) return null;
      var card = ctx.target.closest('#palette .palette-card[data-palette-type]');
      if (!card) return null;
      var type = card.dataset.paletteType;
      var iconName = card.dataset.paletteIcon;
      var label = card.dataset.paletteName || global.SignPanel?.TYPE_NAMES?.[type] || '元素';
      var createEl = function () { return State.createElement(type, iconName ? { icon: iconName } : undefined); };
      var found = App.selection.elementId ? State.findElement(App.state, App.selection.elementId) : null;
      return {
        title: label,
        subtitle: '元素库',
        items: [
          {
            id: 'palette-add-current',
            label: '添加到当前行',
            icon: 'add',
            action: function () { card.click(); },
          },
          {
            id: 'palette-add-new-row',
            label: '添加到新建行',
            icon: 'add',
            action: function () {
              var created = createEl();
              App.update(function (st) {
                var withRow = State.addRow(st);
                var lastRow = withRow.rows[withRow.rows.length - 1];
                return State.addElement(withRow, lastRow.id, created);
              }, null, { selectNew: true });
              UI.toast('已在新行中添加「' + label + '」', 'success');
            },
          },
          found ? { type: 'separator' } : null,
          found ? {
            id: 'palette-insert-before',
            label: '插入到选中元素左侧',
            action: function () {
              var created = createEl();
              App.update(function (st) {
                var cur = State.findElement(st, App.selection.elementId);
                return cur ? State.addElement(st, cur.rowId, created, cur.index) : st;
              }, null, { selectNew: true });
              UI.toast('已在左侧插入「' + label + '」', 'success');
            },
          } : null,
          found ? {
            id: 'palette-insert-after',
            label: '插入到选中元素右侧',
            action: function () {
              var created = createEl();
              App.update(function (st) {
                var cur = State.findElement(st, App.selection.elementId);
                return cur ? State.addElement(st, cur.rowId, created, cur.index + 1) : st;
              }, null, { selectNew: true });
              UI.toast('已在右侧插入「' + label + '」', 'success');
            },
          } : null,
        ],
      };
    }, 55);

    // 2. 左栏项目预设卡片
    Menu.register(function (ctx) {
      if (appRoot.hidden) return null;
      var card = ctx.target.closest('#palette .preset-card[data-preset-id]');
      if (!card) return null;
      var preset = global.SignPresets?.get(card.dataset.presetId);
      if (!preset) return null;
      var isBoard = preset.kind === 'board';
      var emptyRow = !isBoard ? App.state.rows.find(function (r) { return r.elements.length === 0; }) : null;
      return {
        title: preset.name,
        subtitle: isBoard ? '整牌预设' : '单行预设',
        items: [
          {
            id: 'preset-apply',
            label: isBoard ? '应用整牌预设' : '添加为新行',
            controlIcon: 'preset',
            action: function () {
              if (global.SignPresets?.apply(preset.id)) {
                if (!isBoard) App.previewPreset(null);
                UI.toast('已应用预设「' + preset.name + '」', 'success');
              }
            },
          },
          emptyRow ? {
            id: 'preset-fill-empty',
            label: '填入当前空行',
            action: function () {
              if (global.SignPresets?.apply(preset.id, emptyRow.id)) {
                App.previewPreset(null);
                UI.toast('已将预设填入空行', 'success');
              }
            },
          } : null,
          {
            id: 'preset-preview',
            label: '打开预设预览',
            icon: 'open',
            action: function () { global.SignPanel?.openPresetPreview?.(preset.id); },
          },
          { type: 'separator' },
          {
            id: 'preset-delete',
            label: '删除预设…',
            controlIcon: 'delete',
            danger: true,
            action: function () { global.SignPanel?.confirmPresetRemoval?.(preset); },
          },
        ],
      };
    }, 55);

    // 3. 导向标识牌面（元素 / 多选 / 行）
    Menu.register(function (ctx) {
      if (appRoot.hidden || !canvasWrap || !canvasWrap.contains(ctx.target)) return null;
      var hitId = elementIdAtPoint(ctx.event);
      if (hitId) {
        var currentIds = App.selectedIds();
        if (currentIds.indexOf(hitId) < 0) {
          App.select(hitId);
        }
        return App.selectedIds().length > 1 ? buildMultiSelectionMenu() : buildSingleElementMenu(hitId);
      }
      var rowBand = ctx.target.closest('.row-band[data-row-index]');
      var rowIndex = rowBand ? Number(rowBand.dataset.rowIndex) : -1;
      if (rowIndex < 0) {
        var pt = toSignPoint(ctx.event);
        if (pt) rowIndex = rowIndexAt(pt.y);
      }
      if (rowIndex >= 0 && App.state.rows[rowIndex]) {
        return buildRowMenu(App.state.rows[rowIndex].id);
      }
      return null;
    }, 50);

    // 4. 添加行按钮
    Menu.register(function (ctx) {
      if (appRoot.hidden || !ctx.target.closest('#add-row-btn')) return null;
      var lastRow = App.state.rows[App.state.rows.length - 1];
      return {
        title: '行操作',
        subtitle: '共 ' + App.state.rows.length + ' 行',
        items: [
          {
            id: 'add-row-empty',
            label: '在底部添加空行',
            icon: 'add',
            action: function () { App.update(State.addRow); },
          },
          lastRow ? {
            id: 'add-row-duplicate-last',
            label: '复制末行',
            action: function () {
              App.update(function (st) { return State.duplicateRow(st, lastRow.id); });
              UI.toast('已复制末行', 'success');
            },
          } : null,
        ],
      };
    }, 30);

    // 5. 预览工具栏
    Menu.register(function (ctx) {
      if (appRoot.hidden || !ctx.target.closest('#center-panel .preview-toolbar')) return null;
      return function () {
        var undoBtn = document.getElementById('guidance-undo');
        var redoBtn = document.getElementById('guidance-redo');
        var alignBtn = document.getElementById('guidance-alignment');
        var free = freeMovementEnabled();
        var snapOn = alignBtn && alignBtn.getAttribute('aria-pressed') === 'true';
        var hasElements = App.state.rows.some(function (r) { return r.elements.length > 0; });
        return {
          title: '编辑工具栏',
          subtitle: App.layout ? App.layout.width + ' × ' + App.layout.height : undefined,
          items: [
            { id: 'tb-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: undoBtn?.disabled, action: function () { App.undo(); } },
            { id: 'tb-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: redoBtn?.disabled, action: function () { App.redo(); } },
            { type: 'separator' },
            { id: 'tb-free-move', label: '自由移动', checked: free, keepOpen: true, action: function () { positionMode?.click(); } },
            { id: 'tb-snap', label: '吸附对齐', checked: snapOn, disabled: !free, keepOpen: true, action: function () { alignBtn?.click(); } },
            { type: 'separator' },
            { id: 'tb-select-all', label: '全选元素', shortcut: 'Ctrl+A', disabled: !hasElements, action: function () { App.selectAll(); } },
            { id: 'tb-paste', label: '粘贴元素', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.SignClipboard?.paste(); } },
          ],
        };
      };
    }, 25);

    // 6. 画布外空白区域（中栏）
    Menu.register(function (ctx) {
      if (appRoot.hidden || !ctx.target.closest('#center-panel')) return null;
      return function () {
        var undoBtn = document.getElementById('guidance-undo');
        var redoBtn = document.getElementById('guidance-redo');
        var hasSelection = App.selectedIds().length > 0;
        var hasElements = App.state.rows.some(function (r) { return r.elements.length > 0; });
        return {
          title: '导向标识画布',
          subtitle: App.layout ? App.layout.width + ' × ' + App.layout.height : undefined,
          items: [
            ...Menu.buildZoomItems(App.previewZoom),
            { type: 'separator' },
            { id: 'canvas-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: undoBtn?.disabled, action: function () { App.undo(); } },
            { id: 'canvas-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: redoBtn?.disabled, action: function () { App.redo(); } },
            { id: 'canvas-paste', label: '粘贴元素', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.SignClipboard?.paste(); } },
            { id: 'canvas-select-all', label: '全选元素', shortcut: 'Ctrl+A', disabled: !hasElements, action: function () { App.selectAll(); } },
            hasSelection ? { id: 'canvas-deselect', label: '取消选择', shortcut: 'Esc', action: function () { App.select(null); } } : null,
          ],
        };
      };
    }, 20);
  }

  var paletteDragActive = false, paletteDragCancelled = false;
  function resetProject() {
    global.EditorContextMenu?.close({ restoreFocus: false });
    stopAltInspect();
    clearNudgeOverlay();
    hoveredElementId = null;
    cancelElementDrag();
    finishRowDrag(false, false);
    cancelPalettePointerDrag();
    positionMovement?.cancel();
    resetPaletteDrop();
    palettePayload = null;
    paletteDragCancelled = paletteDragActive;
    pagePointer = null;
    suppressClick = false;
    suppressPaletteClick = false;
  }

  global.SignInteract = {
    init: init,
    bindPaletteCard: bindPaletteCard,
    resetProject: resetProject,
    renderOverlay: renderOverlay,
    toSignPoint: toSignPoint,
    rowIndexAt: rowIndexAt,
    gapIndexAt: gapIndexAt,
    positionElementToolbar: positionElementToolbar,
    isFreeMovementEnabled: freeMovementEnabled,
    MIME_NEW: MIME_NEW,
    MIME_PRESET: MIME_PRESET,
  };
})(typeof window !== 'undefined' ? window : globalThis);
