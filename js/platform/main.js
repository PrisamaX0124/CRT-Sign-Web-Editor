(function (global) {
  'use strict';
  var S = global.PlatformState, R = global.PlatformRender, Core = global.SignCore, P = global.PlatformPresets;
  var KEY = 'public-platform-sign-project-v1', undo = [], redo = [], groupKey = null, groupTime = 0;
  var HISTORY_LIMIT = 50;
  var PRESET_KEY = 'public-platform-sign-presets-v1', legacyPresets = [], presets = [], renderedPresets, presetSignature = '', library = 'stations';
  var listSignature = '', branchSignature = '', branchesRendered = false, transferSignature = '', layoutMode = '', busy = false;
  var previousPanelSelection = '';
  var renderedCurrentId;
  var renderedLayout;
  var propertyTabs = global.PropertyTabs.create($('property-scroll'));
  var basePickers = [], transferRows = [], branchViews = [], paletteRevision = -1;
  var syncLinePattern;
  var names = { route: '全线吊板', station: '本站吊板', information: '本站信息', vertical: '纵向线路图' };
  function $(id) { return document.getElementById(id); }
  var notice = global.EditorNotifications.show;
  var restoredProject;
  try { var saved = localStorage.getItem(KEY); if (saved) restoredProject = S.deserialize(saved); }
  catch (err) { notice('未能恢复本地项目：' + err.message, 'warning'); }
  var initial = restoredProject || S.create();
  try { legacyPresets = P.deserialize(localStorage.getItem(PRESET_KEY) || '[]'); }
  catch (err) { notice('未能恢复预设：' + err.message, 'error'); }
  var App = global.App = {
    state: initial, selectedId: initial.currentId, selectedKey: null, selectionKeys: [], anchorKey: null, hoverKey: null, measure: Core.createCanvasMeasurer(), scene: null,
    update: function (fn, key, options) {
      if (App.projects?.busy && !options?.activateProject) return false;
      var next = fn(App.state);
      if (options?.activateProject) {
        global.EditorContextMenu?.close({ restoreFocus: false });
        finishStationDrag(true, false); stationLanding?.(); pagePointer = null;
        if (options.changedProject) previewZoom.resetForProject();
        else previewZoom.resetInteraction();
        suppressStationClick = suppressPageClick = false;
        global.PlatformClipboard.resetProject();
        undo = []; redo = []; groupKey = null; groupTime = 0;
        App.state = next; App.selectedId = next.currentId;
        App.selectionKeys = []; App.selectedKey = App.anchorKey = App.hoverKey = null;
        listSignature = branchSignature = transferSignature = previousPanelSelection = '';
        branchesRendered = false;
        branchViews.forEach(function (v) { v.card.remove(); v.tab.wrap.remove(); });
        branchViews = []; transferRows = [];
        renderedCurrentId = renderedLayout = null;
        document.querySelectorAll('.current-station-highlight').forEach(function (item) { item.remove(); });
        ['batch-dialog', 'preset-dialog', 'branch-delete-dialog'].forEach(function (id) { if ($(id)?.open) $(id).close(); });
        selectLibrary('stations');
        render(); return true;
      }
      if (next === App.state) return false;
      var sameImage = next.linePattern && App.state.linePattern && next.linePattern.image === App.state.linePattern.image;
      var samePresets = next.presets === App.state.presets;
      var compare = function (state) {
        var copy = Object.assign({}, state);
        if (samePresets) copy.presets = null;
        if (sameImage && state.linePattern && state.linePattern.image) {
          copy.linePattern = Object.assign({}, state.linePattern, { image: null });
        }
        return JSON.stringify(copy);
      };
      if (compare(next) === compare(App.state)) return false;
      var now = Date.now();
      if (!(key && key === groupKey && ((options && options.continuous) || now - groupTime < 800))) {
        undo.push(snapshot()); if (undo.length > HISTORY_LIMIT) undo.shift();
      }
      groupKey = key || null; groupTime = now; redo = [];
      var previous = App.state; App.state = next;
      if ((options && options.replaceProject) || !live()) App.selectedId = next.currentId;
      if (options && options.selectNew) {
        var prevAll = S.allStations(previous);
        App.selectionKeys = S.allStations(next).filter(function (s) { return !prevAll.some(function (old) { return old.id === s.id; }); }).map(function (s) { return stationKey(s.id, next); });
        App.selectedKey = App.selectionKeys[App.selectionKeys.length - 1] || null; App.anchorKey = App.selectionKeys[0] || null;
      }
      if (options && (options.clearSelection || options.replaceProject)) { App.selectionKeys = []; App.selectedKey = App.anchorKey = App.hoverKey = null; }
      render(); autosave.schedule();
      return true;
    },
    select: function (id, modifiers) {
      if (!S.findStation(App.state, id)) return;
      var options = Object.assign({}, modifiers, { order: S.allStations(App.state).map(function (s) { return stationKey(s.id); }) });
      App.selectElement(stationKey(id), options);
    },
    selectElement: function (key, modifiers) {
      if (!S.validElementKey(key, App.state.stations, App.state.branches)) return;
      var options = modifiers || {}, keys = App.selectedKeys(), anchor = App.anchorKey;
      if (options.range && anchor) {
        var order = options.order || App.elementOrder(), a = order.indexOf(anchor), b = order.indexOf(key);
        if (a >= 0 && b >= 0) { var range = order.slice(Math.min(a, b), Math.max(a, b) + 1); App.selectMany(options.toggle ? keys.concat(range) : range, key, anchor); return; }
      }
      if (options.toggle) {
        var index = keys.indexOf(key); if (index >= 0) keys.splice(index, 1); else keys.push(key);
        App.selectMany(keys, index >= 0 ? keys[keys.length - 1] : key);
      } else App.selectMany([key], key);
    },
    selectedKeys: function () { return App.selectionKeys.filter(function (key, i, keys) { return keys.indexOf(key) === i && S.validElementKey(key, App.state.stations, App.state.branches) && (findElement(key) || (['station', 'information'].includes(App.state.mode) && key === 'route:' + stationIdFromKey(key))); }); },
    selectedStationIds: function () {
      var keys = App.selectedKeys();
      return S.allStations(App.state).filter(function (s) { return keys.some(function (key) {
        if (['route:', 'vertical:left:', 'vertical:right:', 'vertical:transfer:'].some(function (prefix) { return key === prefix + s.id; })) return true;
        var item = findElement(key); return item && item.stationId === s.id && ['station-name', 'neighbor'].indexOf(item.kind) >= 0;
      }); }).map(function (s) { return s.id; });
    },
    selectMany: function (keys, primary, anchor) {
      App.selectionKeys = keys.filter(function (key, i) { return keys.indexOf(key) === i && S.validElementKey(key, App.state.stations, App.state.branches); });
      App.selectionKeys = App.selectedKeys();
      App.selectedKey = App.selectionKeys.indexOf(primary) >= 0 ? primary : App.selectionKeys[App.selectionKeys.length - 1] || null;
      App.anchorKey = anchor || App.selectedKey;
      var item = findElement(App.selectedKey), id = item && item.stationId || stationIdFromKey(App.selectedKey);
      if (id) App.selectedId = id;
      App.hoverKey = null;
      groupKey = null; sync(); paintInteraction();
      if (global.MobileLite) global.MobileLite.sync();
    },
    elementOrder: function () { return App.scene.elements.map(function (item) { return item.key; }); },
    selectAll: function () { App.selectMany(App.elementOrder(), App.selectedKey); },
    selectAllStations: function () { App.selectMany(S.allStations(App.state).map(function (s) { return stationKey(s.id); }), App.selectedKey); },
    deselect: function () { App.selectMany([]); },
    deleteSelection: function () {
      var ids = App.selectedStationIds(); if (!ids.length) return;
      var hasBranchSelected = ids.some(function (id) { return !!S.findStation(App.state, id)?.branch; });
      if (!hasBranchSelected && App.state.stations.length <= 1) { notice('至少保留一个主线站点', 'warning'); return; }
      var allMain = App.state.stations.every(function (s) { return ids.includes(s.id); });
      if (App.update(function (state) { return S.removeStations(state, ids); }, null, { clearSelection: true })) {
        notice(allMain ? '已删除选中站点，并保留主线本站' : '已删除 ' + ids.length + ' 个站点', 'success');
      }
    },
    undo: function () { history(undo, redo, '已撤销上一步'); },
    redo: function () { history(redo, undo, '已重做上一步'); },
    download: function (blob, filename) {
      var url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 15000);
    },
    render: render,
  };
  var autosave = { schedule: function () { App.projectStorage?.schedule(); } };
  var previewZoom = global.PreviewZoom.create({
    viewport: $('platform-preview-scroll'),
    stage: $('platform-preview-scroll').firstElementChild,
    paper: $('platform-paper'),
    graphic: $('platform-svg'),
    controls: $('platform-zoom'),
    onChange: paintInteraction,
  });
  function live() { return S.findStation(App.state, App.selectedId)?.station || App.state.stations[0]; }
  function snapshot() { return { state: App.state, selectedId: App.selectedId, selectedKey: App.selectedKey, selectionKeys: App.selectedKeys(), anchorKey: App.anchorKey }; }
  var sceneElementMap = null, sceneElementSource = null;
  function findElement(key) {
    if (!key || !App.scene) return null;
    if (sceneElementSource !== App.scene) {
      sceneElementSource = App.scene;
      sceneElementMap = new Map();
      var list = App.scene.elements || [];
      for (var i = 0; i < list.length; i++) sceneElementMap.set(list[i].key, list[i]);
    }
    return sceneElementMap.get(key) || null;
  }
  function selectedVisibleKeys() { return App.selectedKeys().filter(findElement); }
  function stationIdFromKey(key) { var s = S.allStations(App.state).find(function (s) { return key === 'route:' + s.id || key === 'vertical:left:' + s.id || key === 'vertical:right:' + s.id || key === 'vertical:transfer:' + s.id; }); return s ? s.id : null; }
  function stationKey(id, state) {
    state = state || App.state;
    if (state.mode === 'route') return 'route:' + id;
    if (state.mode === 'vertical') return 'vertical:' + (state.verticalVariant === 'right' ? 'right:' : 'left:') + id;
    if (state.mode === 'information') return id === state.currentId ? 'information:' + state.informationVariant + ':title' : 'route:' + id;
    if (id === state.currentId) return 'station:title';
    var near = S.neighbors(state), left = state.direction === -1 ? near.next : near.previous, right = state.direction === 1 ? near.next : near.previous;
    return left && left.id === id ? 'station:left' : right && right.id === id ? 'station:right' : 'route:' + id;
  }
  function history(from, to, message) {
    if (!from.length || App.projects?.busy) return;
    to.push(snapshot());
    if (to.length > HISTORY_LIMIT) to.shift();
    var old = from.pop(); App.state = Core.isPalette(old.state.city) ? old.state : S.settings(old.state,{city:'chongqing'}); App.selectedId = old.selectedId; App.selectedKey = old.selectedKey; App.selectionKeys = old.selectionKeys; App.anchorKey = old.anchorKey; groupKey = null;
    render(); autosave.schedule();
    notice(message, 'information');
  }
  function value(id, v) { if (document.activeElement !== $(id)) $(id).value = v; }
  function set(patch, key) { return App.update(function (state) { return S.settings(state, patch); }, key); }
  function patchStation(patch, key) { return App.update(function (state) { return S.patchStation(state, App.selectedId, patch); }, key); }
  function changeStationOrder(change) {
    if (App.update(change)) notice('已调整站点顺序', 'success');
  }
  function render() {
    if (library === 'presets' && renderedPresets !== App.state.presets) syncPresets();
    var currentChanged = renderedCurrentId && renderedCurrentId !== App.state.currentId;
    renderedCurrentId = App.state.currentId;
    var graphic = $('platform-svg'), previous = App.scene;
    var layout = App.state.mode === 'information' ? 'information:' + App.state.informationVariant
      : App.state.mode === 'vertical' ? App.state.mode + ':' + App.state.verticalVariant : App.state.mode;
    var finishCrossfade = previous && renderedLayout && layout !== renderedLayout ? global.EditorMotion.prepareGraphicCrossfade(graphic, function (old) {
      R.draw(old, previous, { clean: true });
    }) : null;
    renderedLayout = layout;
    global.EditorWorkflow.review('platform', App.state);
    App.scene = R.metrics(App.state, App.measure); R.draw(graphic, App.scene);
    App.selectionKeys = App.selectedKeys();
    if (App.selectionKeys.indexOf(App.selectedKey) < 0) App.selectedKey = App.selectionKeys[App.selectionKeys.length - 1] || null;
    var selected = findElement(App.selectedKey);
    var id = selected && selected.stationId || stationIdFromKey(App.selectedKey); if (id) App.selectedId = id;
    if (!S.validElementKey(App.anchorKey, App.state.stations, App.state.branches)) App.anchorKey = App.selectedKey;
    sync();
    previewZoom.refresh(App.scene.output.width, App.scene.output.height);
    finishCrossfade?.();
    if (currentChanged) highlightCurrentStation();
  }
  function highlightCurrentStation() {
    var paper = $('platform-paper'), scene = App.scene, frame = scene.frame;
    paper.querySelectorAll('.current-station-highlight').forEach(function (element) { element.remove(); });
    if (!global.EditorMotion.timing(paper).duration) return;
    scene.elements.filter(function (item) {
      return item.stationId === App.state.currentId && ['station-name', 'route-station', 'vertical-station'].includes(item.kind);
    }).forEach(function (item) {
      var box = item.box, highlight = document.createElement('div');
      highlight.className = 'current-station-highlight';
      highlight.setAttribute('aria-hidden', 'true');
      highlight.style.left = ((box.x * frame.scale + frame.x) / scene.output.width * 100) + '%';
      highlight.style.top = ((box.y * frame.scale + frame.y) / scene.output.height * 100) + '%';
      highlight.style.width = (box.width * frame.scale / scene.output.width * 100) + '%';
      highlight.style.height = (box.height * frame.scale / scene.output.height * 100) + '%';
      paper.append(highlight);
      var animation = global.EditorMotion.play(highlight, [{ opacity: 1 }, { opacity: .8, offset: .3 }, { opacity: 0 }], 'panel');
      if (animation) animation.finished.then(function () { highlight.remove(); }, function () { highlight.remove(); });
      else highlight.remove();
    });
  }
  var interactionFrame = 0;
  function schedulePaintInteraction() {
    var scroller = $('platform-preview-scroll');
    if (scroller.dataset.zoomTransition === 'true' || scroller.dataset.dragging === 'true') return;
    if (!interactionFrame) {
      interactionFrame = global.requestAnimationFrame(function () {
        interactionFrame = 0;
        paintInteraction();
      });
    }
  }
  function currentPreviewScale(svg) {
    var w = parseFloat(svg.style.width);
    if (!(w > 0)) w = svg.getBoundingClientRect().width;
    return w / App.scene.output.width;
  }
  function paintHover() {
    if (!App.scene) return;
    var scroller = $('platform-preview-scroll');
    if (scroller.dataset.zoomTransition === 'true' || scroller.dataset.dragging === 'true') return;
    var el = $('element-hover-outline');
    var key = App.selectionKeys.indexOf(App.hoverKey) >= 0 ? null : App.hoverKey;
    var item = findElement(key);
    el.hidden = !item;
    if (!item) return;
    var scale = currentPreviewScale($('platform-svg')), frame = App.scene.frame, b = item.box;
    var left = (b.x * frame.scale + frame.x) * scale - 3;
    var top = (b.y * frame.scale + frame.y) * scale - 3;
    var width = b.width * frame.scale * scale + 6;
    var height = b.height * frame.scale * scale + 6;
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = width + 'px';
    el.style.height = height + 'px';
    el.dataset.compact = String(width < 28 || height < 24);
  }
  function paintInteraction() {
    if (!App.scene) return;
    var scroller = $('platform-preview-scroll');
    if (scroller.dataset.zoomTransition === 'true' || scroller.dataset.dragging === 'true') return;
    var svg = $('platform-svg'), paper = $('platform-paper'), frame = App.scene.frame;
    // 先集中读取布局指标，再集中写入选框样式，避免写后读触发同步回流。
    var paperRect = paper.getBoundingClientRect();
    var scale = (parseFloat(svg.style.width) || paperRect.width) / App.scene.output.width;
    var viewport = scroller.getBoundingClientRect();
    var scrollerClientW = scroller.clientWidth, scrollerClientH = scroller.clientHeight;
    function outline(el, key) {
      var item = findElement(key); el.hidden = !item; if (!item) return null;
      var b = item.box;
      var left = (b.x * frame.scale + frame.x) * scale - 3;
      var top = (b.y * frame.scale + frame.y) * scale - 3;
      var width = b.width * frame.scale * scale + 6;
      var height = b.height * frame.scale * scale + 6;
      el.style.left = left + 'px';
      el.style.top = top + 'px';
      el.style.width = width + 'px';
      el.style.height = height + 'px';
      el.dataset.compact = String(width < 28 || height < 24);
      return { left: left, top: top, right: left + width, bottom: top + height };
    }
    var keys = App.selectedKeys();
    outline($('element-hover-outline'), keys.indexOf(App.hoverKey) >= 0 ? null : App.hoverKey);
    var rects = [];
    var primaryRect = outline($('element-selection-outline'), App.selectedKey);
    if (primaryRect) rects.push(primaryRect);
    var extra = keys.filter(function (key) { return key !== App.selectedKey && findElement(key); }), layer = $('element-multi-outlines');
    while (layer.children.length > extra.length) layer.lastChild.remove();
    while (layer.children.length < extra.length) {
      var box = document.createElement('div');
      box.className = 'platform-element-outline canvas-selection-box is-selected selected';
      layer.appendChild(box);
    }
    extra.forEach(function (key, i) {
      var rect = outline(layer.children[i], key);
      if (rect) rects.push(rect);
    });
    var multi = rects.length > 1;
    paper.dataset.multiSelect = String(multi);
    var groupBox = $('element-group-outline');
    if (groupBox) {
      groupBox.hidden = !multi;
      if (multi) {
        var gLeft = Math.min.apply(null, rects.map(function (r) { return r.left; })) - 3;
        var gTop = Math.min.apply(null, rects.map(function (r) { return r.top; })) - 3;
        var gRight = Math.max.apply(null, rects.map(function (r) { return r.right; })) + 3;
        var gBottom = Math.max.apply(null, rects.map(function (r) { return r.bottom; })) + 3;
        groupBox.style.left = gLeft + 'px';
        groupBox.style.top = gTop + 'px';
        groupBox.style.width = (gRight - gLeft) + 'px';
        groupBox.style.height = (gBottom - gTop) + 'px';
        groupBox.dataset.compact = String((gRight - gLeft) < 28 || (gBottom - gTop) < 24);
      }
    }
    var toolbar = $('platform-element-toolbar'), item = findElement(App.selectedKey);
    if (global.MobileLite?.isActive?.() || !item || !primaryRect) {
      global.EditorMotion.setToolbarVisible(toolbar, false);
      return;
    }
    var anchor = {
      left: paperRect.left + primaryRect.left,
      top: paperRect.top + primaryRect.top,
      right: paperRect.left + primaryRect.right,
      bottom: paperRect.top + primaryRect.bottom,
    };
    var right = viewport.left + scrollerClientW, bottom = viewport.top + scrollerClientH;
    var visible = anchor.bottom >= viewport.top && anchor.top <= bottom && anchor.right >= viewport.left && anchor.left <= right;
    global.EditorMotion.setToolbarVisible(toolbar, !!visible);
    if (!visible) return;
    $('toolbar-element-label').textContent = keys.length > 1 ? '已选 ' + keys.length + ' 个元素' : item.label;
    var stationIds = App.selectedStationIds(), hasStation = !!stationIds.length, singleStation = hasStation && keys.length === 1;
    var foundStation = item.stationId ? S.findStation(App.state, item.stationId) : null;
    var listLength = foundStation ? (foundStation.branch ? foundStation.branch.stations.length : App.state.stations.length) : 0;
    var index = foundStation ? foundStation.index : -1;
    ['tool-current', 'tool-up', 'tool-down', 'tool-delete'].forEach(function (id) { $(id).hidden = !hasStation; });
    $('tool-current').disabled = !singleStation || stationIds[0] === App.state.currentId;
    $('tool-up').disabled = !singleStation || index <= 0; $('tool-down').disabled = !singleStation || index < 0 || index >= listLength - 1;
    $('tool-delete').disabled = !(foundStation && foundStation.branch) && App.state.stations.length <= 1;
    var area = document.querySelector('.platform-preview').getBoundingClientRect();
    var left = Math.max(8, Math.min(anchor.left - area.left, right - area.left - toolbar.offsetWidth - 8));
    var top = anchor.bottom - area.top + 8;
    var toolBottom = bottom - (parseFloat(getComputedStyle(scroller).paddingBottom) || 0) - area.top;
    if (top + toolbar.offsetHeight > toolBottom) top = anchor.top - area.top - toolbar.offsetHeight - 8;
    top = Math.max(viewport.top - area.top + 4, Math.min(top, toolBottom - toolbar.offsetHeight));
    global.EditorMotion.placeToolbar(toolbar, left, top, App.selectedKey);
  }
  function syncStationRail(listEl) {
    if (!listEl) return;
    var currentCard = Array.from(listEl.children).find(function (el) {
      return el.classList.contains('station-item') && el.dataset.current === 'true';
    });
    if (!currentCard || !currentCard.offsetHeight) {
      listEl.dataset.hasCurrent = 'false';
      return;
    }
    var railHeight = Math.max(18, Math.min(28, Math.round(currentCard.offsetHeight * 0.56)));
    var top = Math.round(currentCard.offsetTop + (currentCard.offsetHeight - railHeight) / 2);
    listEl.style.setProperty('--station-rail-top', top + 'px');
    listEl.style.setProperty('--station-rail-height', railHeight + 'px');
    listEl.dataset.hasCurrent = 'true';
    if (!listEl.dataset.railReady) {
      global.requestAnimationFrame?.(function () {
        global.requestAnimationFrame?.(function () {
          listEl.dataset.railReady = 'true';
        });
      });
    }
  }
  function createStationCard(id, branchId) {
    var card = document.createElement('div');
    card.className = 'station-item';
    card.dataset.id = id;
    if (branchId) card.dataset.branchId = branchId;
    var grip = document.createElement('span');
    grip.className = 'station-drag-handle';
    grip.setAttribute('aria-hidden', 'true');
    grip.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/></svg>';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'station-select';
    var code = document.createElement('span');
    code.className = 'station-item-code';
    var text = document.createElement('span');
    text.className = 'station-item-text';
    text.append(document.createElement('strong'), document.createElement('small'));
    button.append(code, text);
    var currentButton = document.createElement('button');
    currentButton.type = 'button';
    currentButton.className = 'station-current';
    currentButton.dataset.controlIcon = 'locate';
    currentButton.addEventListener('click', function (event) {
      event.stopPropagation();
      var hadFocus = document.activeElement === currentButton;
      setCurrentStation(card.dataset.id);
      if (hadFocus && currentButton.disabled) button.focus({ preventScroll: true });
    });
    card.append(grip, button, currentButton);
    card.addEventListener('click', function (event) {
      App.select(card.dataset.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    });
    return card;
  }
  function updateStationCard(card, s, isCurrent, isSelected, prefix) {
    var button = card.querySelector('.station-select'), currentButton = card.querySelector('.station-current');
    var codeEl = card.querySelector('.station-item-code');
    var codeText = String(s.code || '');
    card.dataset.current = String(isCurrent);
    card.classList.toggle('station-unopened', !!s.unopened);
    button.setAttribute('aria-pressed', String(isSelected));
    button.setAttribute('aria-label', (prefix ? prefix + ' ' : '') + codeText + ' ' + s.zh + (isCurrent ? ' 本站' : '') + (s.unopened ? ' 暂未开通' : ''));
    codeEl.textContent = codeText;
    codeEl.classList.toggle('is-compact', codeText.length >= 3);
    card.querySelector('strong').textContent = s.zh || '未命名站点';
    card.querySelector('small').textContent = s.en;
    currentButton.disabled = isCurrent;
    currentButton.title = isCurrent ? '已是本站' : '设为本站';
    currentButton.setAttribute('aria-label', isCurrent ? s.zh + '已是本站' : '将' + s.zh + '设为本站');
  }
  function syncList() {
    var signature = App.state.stations.map(function (s) { return s.id; }).join('|');
    var list = $('station-list');
    list.classList.add('station-list-draggable');
    list.style.setProperty('--list-line-color', App.state.color);
    list.style.setProperty('--list-line-fg', Core.contrastTextColor(App.state.color));
    if (signature !== listSignature) {
      if (stationDrag && stationDrag.listEl === list) finishStationDrag(true, false);
      stationLanding?.();
      var scroll = list.scrollTop, horizontal = list.scrollLeft;
      var existing = new Map(Array.from(list.children, function (card) { return [card.dataset.id, card]; }));
      var focused = list.contains(document.activeElement) ? document.activeElement : null;
      App.state.stations.forEach(function (s, index) {
        var current = existing.get(s.id);
        if (current) {
          existing.delete(s.id);
          if (list.children[index] !== current) list.insertBefore(current, list.children[index] || null);
          return;
        }
        var card = createStationCard(s.id, null);
        list.insertBefore(card, list.children[index] || null);
      });
      existing.forEach(function (card) { card.remove(); });
      if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
      listSignature = signature; list.scrollTop = scroll; list.scrollLeft = horizontal;
    }
    var selected = App.selectedStationIds();
    Array.from(list.children).forEach(function (card, i) {
      var s = App.state.stations[i];
      if (!s) return;
      updateStationCard(card, s, s.id === App.state.currentId, selected.includes(s.id), '');
    });
    var totalCount = S.allStations(App.state).length;
    var branchCount = (App.state.branches || []).length;
    $('station-count').textContent = branchCount ? (App.state.stations.length + ' + ' + (totalCount - App.state.stations.length) + ' 站') : (App.state.stations.length + ' 站');
    $('add-station').disabled = App.state.stations.length >= 120;
    $('reverse-stations').disabled=App.state.stations.length<2;
    syncStationRail(list);
  }
  var pendingDeleteBranchId = null;
  function confirmRemoveBranch(branchId) {
    var cur = (App.state.branches || []).find(function (b) { return b.id === branchId; });
    if (!cur) return;
    var dialog = $('branch-delete-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') {
      if (App.update(function (state) { return S.removeBranch(state, branchId); })) {
        notice('已删除支线「' + cur.name + '」', 'success');
      }
      return;
    }
    pendingDeleteBranchId = branchId;
    var count = cur.stations ? cur.stations.length : 0;
    $('branch-delete-message').textContent = '确定删除支线「' + cur.name + '」及其中的 ' + count + ' 个站点吗？删除后仍可通过撤销恢复。';
    dialog.showModal();
    $('branch-delete-cancel').focus();
  }
  if ($('branch-delete-dialog')) {
    var bDelDialog = $('branch-delete-dialog');
    bDelDialog.querySelector('.dialog-close')?.addEventListener('click', function () { pendingDeleteBranchId = null; bDelDialog.close(); });
    $('branch-delete-cancel')?.addEventListener('click', function () { pendingDeleteBranchId = null; bDelDialog.close(); });
    bDelDialog.querySelector('form')?.addEventListener('submit', function (event) {
      event.preventDefault();
      var targetId = pendingDeleteBranchId;
      pendingDeleteBranchId = null;
      bDelDialog.close();
      if (!targetId) return;
      var cur = (App.state.branches || []).find(function (b) { return b.id === targetId; });
      if (!cur) return;
      if (App.update(function (state) { return S.removeBranch(state, targetId); })) {
        notice('已删除支线「' + cur.name + '」', 'success');
      }
    });
  }
  function buildBranchTab(branch) {
    var branchId = branch.id;
    var wrap = document.createElement('div');
    wrap.className = 'library-branch-tab';
    wrap.dataset.branchId = branchId;
    var tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.className = 'library-tab-btn';
    tabBtn.dataset.library = 'branch:' + branchId;
    tabBtn.setAttribute('aria-pressed', 'false');
    var dot = document.createElement('span');
    dot.className = 'library-tab-dot';
    dot.setAttribute('aria-hidden', 'true');
    var label = document.createElement('span');
    label.className = 'library-tab-label';
    tabBtn.append(dot, label);
    tabBtn.addEventListener('click', function () { selectLibrary('branch:' + branchId); });
    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'library-tab-remove';
    removeBtn.textContent = '×';
    removeBtn.title = '删除支线';
    removeBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      confirmRemoveBranch(branchId);
    });
    wrap.append(tabBtn, removeBtn);
    return { wrap: wrap, tabBtn: tabBtn, label: label, removeBtn: removeBtn };
  }
  function buildBranchCard(branch) {
    var branchId = branch.id;
    var lastCustomColor = branch.color || null;
    function getBranch() {
      return (App.state.branches || []).find(function (b) { return b.id === branchId; });
    }
    var tab = buildBranchTab(branch);
    var card = document.createElement('div');
    card.className = 'branch-card';
    card.dataset.branchId = branchId;

    var settingsPane = document.createElement('div');
    settingsPane.className = 'branch-pane-settings';

    var header = document.createElement('div');
    header.className = 'branch-card-header';
    var colorDot = document.createElement('span');
    colorDot.className = 'branch-color-dot';
    colorDot.setAttribute('aria-hidden', 'true');
    var nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 40;
    nameInput.className = 'branch-name-input';
    nameInput.placeholder = '支线名称';
    nameInput.setAttribute('aria-label', '支线名称');
    nameInput.addEventListener('input', function () {
      var val = nameInput.value.trim();
      if (!val) return;
      App.update(function (state) { return S.patchBranch(state, branchId, { name: val }); }, 'branch-name:' + branchId);
    });
    nameInput.addEventListener('blur', function () {
      var cur = getBranch();
      if (cur) nameInput.value = cur.name;
    });
    header.append(colorDot, nameInput);

    var controls = document.createElement('div');
    controls.className = 'branch-controls';
    var junctionField = document.createElement('div');
    junctionField.className = 'branch-control-field';
    var junctionLabel = document.createElement('label');
    junctionLabel.textContent = '引出站';
    var junctionSelect = document.createElement('select');
    junctionSelect.id = 'branch-junction-' + branchId;
    junctionLabel.htmlFor = junctionSelect.id;
    junctionSelect.addEventListener('change', function () {
      var result = null;
      App.update(function (state) {
        result = S.tryPatchBranch(state, branchId, { junctionId: junctionSelect.value });
        return result.ok ? result.state : state;
      });
      if (!result) return;
      if (!result.ok) {
        var cur = getBranch();
        if (cur) junctionSelect.value = cur.junctionId;
        notice(result.reason, 'warning');
        return;
      }
      if (result.linkedBranchName) {
        var dirLabel = result.linkedSide === -1 ? '向左' : '向右';
        notice('已更改引出站，并联动将「' + result.linkedBranchName + '」调整为' + dirLabel + '延伸以避免重叠', 'info');
      } else if (result.autoAdjustedSelfSide) {
        var selfLabel = result.autoAdjustedSelfSide === -1 ? '向左' : '向右';
        notice('已更改引出站，并自动调整为' + selfLabel + '延伸以避免与另一条支线重叠', 'info');
      } else {
        notice('已更改支线引出车站', 'success');
      }
    });
    junctionField.append(junctionLabel, junctionSelect);

    var sideField = document.createElement('div');
    sideField.className = 'branch-control-field';
    var sideLabel = document.createElement('label');
    sideLabel.textContent = '延伸向';
    var sideSelect = document.createElement('select');
    sideSelect.id = 'branch-side-' + branchId;
    sideLabel.htmlFor = sideSelect.id;
    sideSelect.append(new Option('往首站侧 ←', '-1'), new Option('往末站侧 →', '1'));
    sideSelect.addEventListener('change', function () {
      var nextSide = Number(sideSelect.value);
      var result = null;
      App.update(function (state) {
        result = S.tryPatchBranch(state, branchId, { side: nextSide });
        return result.ok ? result.state : state;
      });
      if (!result) return;
      if (!result.ok) {
        var cur = getBranch();
        if (cur) sideSelect.value = String(cur.side);
        notice(result.reason, 'warning');
        return;
      }
      if (result.linkedBranchName) {
        var otherDir = result.linkedSide === -1 ? '向左' : '向右';
        notice('已切换延伸方向，并联动将「' + result.linkedBranchName + '」调整为' + otherDir + '延伸以避免重叠', 'info');
      } else {
        notice('已更改支线延伸方向', 'success');
      }
    });
    sideField.append(sideLabel, sideSelect);
    controls.append(junctionField, sideField);

    // 折叠区：斜臂文字线路牌与独立线路色，保持界面扁平清爽
    var details = document.createElement('details');
    details.className = 'branch-settings-details';
    if (branch.showBadge || branch.color) details.open = true;
    var summary = document.createElement('summary');
    var summaryTitle = document.createElement('span');
    summaryTitle.className = 'branch-settings-summary-title';
    summaryTitle.textContent = '支线标牌与配色';
    var summaryHint = document.createElement('span');
    summaryHint.className = 'branch-settings-summary-hint';
    summary.append(summaryTitle, summaryHint);
    var settingsBody = document.createElement('div');
    settingsBody.className = 'branch-settings-body';

    var badgeRow = document.createElement('div');
    badgeRow.className = 'branch-toggle-row';
    var badgeLabel = document.createElement('label');
    badgeLabel.textContent = '显示斜臂线路牌';
    var badgeSwitch = document.createElement('button');
    badgeSwitch.type = 'button';
    badgeSwitch.id = 'branch-badge-' + branchId;
    badgeSwitch.className = 'platform-switch';
    badgeSwitch.setAttribute('role', 'switch');
    badgeSwitch.setAttribute('aria-checked', String(!!branch.showBadge));
    badgeSwitch.appendChild(document.createElement('span'));
    badgeLabel.htmlFor = badgeSwitch.id;
    badgeSwitch.addEventListener('click', function () {
      var cur = getBranch();
      if (!cur) return;
      var next = !cur.showBadge;
      if (App.update(function (state) { return S.patchBranch(state, branchId, { showBadge: next }); })) {
        notice(next ? '已开启支线斜臂线路牌' : '已关闭支线斜臂线路牌', 'success');
      }
    });
    badgeRow.append(badgeLabel, badgeSwitch);

    var enPanel = document.createElement('div');
    enPanel.className = 'collapsible-panel branch-collapsible';
    enPanel.hidden = enPanel.inert = !branch.showBadge;
    var enContent = document.createElement('div');
    enContent.className = 'collapsible-content';
    var enField = document.createElement('div');
    enField.className = 'branch-en-field';
    var enLabel = document.createElement('label');
    enLabel.textContent = '支线英文名（可选）';
    var enInput = document.createElement('input');
    enInput.type = 'text';
    enInput.maxLength = 80;
    enInput.id = 'branch-en-' + branchId;
    enInput.placeholder = '例如 Konggang Line';
    enLabel.htmlFor = enInput.id;
    enInput.addEventListener('input', function () {
      App.update(function (state) { return S.patchBranch(state, branchId, { nameEn: enInput.value }); }, 'branch-en:' + branchId);
    });
    enField.append(enLabel, enInput);
    enContent.appendChild(enField);
    enPanel.appendChild(enContent);

    var colorRow = document.createElement('div');
    colorRow.className = 'branch-toggle-row';
    var colorLabel = document.createElement('label');
    colorLabel.textContent = '独立线路色';
    var colorSwitch = document.createElement('button');
    colorSwitch.type = 'button';
    colorSwitch.id = 'branch-color-toggle-' + branchId;
    colorSwitch.className = 'platform-switch';
    colorSwitch.setAttribute('role', 'switch');
    colorSwitch.setAttribute('aria-checked', String(!!branch.color));
    colorSwitch.appendChild(document.createElement('span'));
    colorLabel.htmlFor = colorSwitch.id;
    colorSwitch.addEventListener('click', function () {
      var cur = getBranch();
      if (!cur) return;
      if (cur.color) {
        lastCustomColor = cur.color;
        if (App.update(function (state) { return S.patchBranch(state, branchId, { color: null }); })) {
          notice('支线已恢复跟随主线配色', 'success');
        }
      } else {
        var nextColor = lastCustomColor || App.state.color;
        if (App.update(function (state) { return S.patchBranch(state, branchId, { color: nextColor }); })) {
          notice('已为支线启用独立线路色', 'success');
        }
      }
    });
    colorRow.append(colorLabel, colorSwitch);

    var colorPanel = document.createElement('div');
    colorPanel.className = 'collapsible-panel branch-collapsible';
    colorPanel.hidden = colorPanel.inert = !branch.color;
    var colorContent = document.createElement('div');
    colorContent.className = 'collapsible-content';
    var colorWrap = document.createElement('div');
    colorWrap.className = 'branch-color-wrap';
    var colorPicker = global.SignColorPicker.create({
      value: branch.color || App.state.color,
      mini: true,
      scope: '支线线路色',
      getValue: function () {
        var cur = getBranch();
        return (cur && cur.color) || App.state.color;
      },
      getCity: function () { return App.state.city; },
      onCityChange: changeCity,
      onChange: function (color) {
        lastCustomColor = color;
        App.update(function (state) { return S.patchBranch(state, branchId, { color: color }); }, 'branch-color:' + branchId);
      },
    });
    colorWrap.appendChild(colorPicker);
    colorContent.appendChild(colorWrap);
    colorPanel.appendChild(colorContent);
    settingsBody.append(badgeRow, enPanel, colorRow, colorPanel);
    details.append(summary, settingsBody);

    function createBranchStationItem(s) {
      return createStationCard(s.id, branchId);
    }

    var stationToolbar = document.createElement('div');
    stationToolbar.className = 'branch-stations-toolbar';
    var stationCountEl = document.createElement('span');
    stationCountEl.className = 'branch-stations-count';
    var reverseBtn = document.createElement('button');
    reverseBtn.type = 'button';
    reverseBtn.className = 'branch-reverse-btn';
    reverseBtn.title = '倒转此支线站点顺序（第一站贴近引出站）';
    reverseBtn.setAttribute('aria-label', '倒转支线站点顺序');
    reverseBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 19V5m-4 4 4-4 4 4M16 5v14m-4-4 4 4 4-4"/></svg>倒序';
    reverseBtn.addEventListener('click', function () {
      if (App.update(function (state) { return S.reverseBranchStations(state, branchId); })) {
        var iconSvg = reverseBtn.querySelector('svg');
        if (iconSvg) global.EditorMotion?.play(iconSvg, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }], 'control');
        notice('已倒转支线站点顺序', 'success');
      }
    });
    stationToolbar.append(stationCountEl, reverseBtn);

    var stationScroll = document.createElement('div');
    stationScroll.className = 'branch-pane-stations';
    var stationWrap = document.createElement('div');
    stationWrap.className = 'branch-stations station-list-draggable';
    var stationCards = branch.stations.map(function (s) {
      var item = createBranchStationItem(s);
      stationWrap.appendChild(item);
      return item;
    });
    stationScroll.appendChild(stationWrap);
    if (typeof global.ResizeObserver === 'function') {
      new global.ResizeObserver(function () { syncStationRail(stationWrap); }).observe(stationWrap);
    }
    attachStationListDrag({
      listEl: stationWrap,
      scrollEl: stationScroll,
      getCount: function () {
        var cur = getBranch();
        return cur ? cur.stations.length : 0;
      },
      onReorder: function (id, gap) {
        return S.reorderBranchStation(App.state, branchId, id, gap);
      },
      commitReorder: function (id, gap) {
        suppressBranchFlip = true;
        try {
          changeStationOrder(function (state) { return S.reorderBranchStation(state, branchId, id, gap); });
        } finally {
          suppressBranchFlip = false;
        }
      },
    });

    var actions = document.createElement('div');
    actions.className = 'branch-card-actions';
    var addStopBtn = document.createElement('button');
    addStopBtn.type = 'button';
    addStopBtn.className = 'btn branch-add-station-btn';
    addStopBtn.textContent = '＋ 添加支线站';
    addStopBtn.addEventListener('click', function () {
      var prev = App.state;
      var result = null;
      App.update(function (state) {
        result = S.tryAddBranchStation(state, branchId);
        return result.ok ? result.state : state;
      });
      if (!result) return;
      if (!result.ok) {
        notice(result.reason, 'warning');
        return;
      }
      var prevAll = S.allStations(prev);
      var added = S.allStations(App.state).find(function (s) { return !prevAll.some(function (old) { return old.id === s.id; }); });
      if (added) {
        App.select(added.id);
        global.EditorPanels.expand('platform-properties');
        propertyTabs.show('edit');
        $('station-zh').focus();
        $('station-zh').select();
        if (result.linkedBranchName) {
          notice('已添加支线站点，并联动调整「' + result.linkedBranchName + '」延伸方向避免重叠', 'info');
        } else if (result.autoAdjustedSelfSide) {
          notice('已添加支线站点，并自动调整本支线延伸方向避免重叠', 'info');
        } else {
          notice('已添加支线站点', 'success');
        }
      }
    });
    var batchBranchBtn = document.createElement('button');
    batchBranchBtn.type = 'button';
    batchBranchBtn.className = 'btn branch-batch-btn';
    batchBranchBtn.textContent = '批量编辑';
    batchBranchBtn.addEventListener('click', function () {
      openBatchDialog(branchId);
    });
    actions.append(addStopBtn, batchBranchBtn);

    settingsPane.append(header, controls, details);
    card.append(settingsPane, stationToolbar, stationScroll, actions);
    return {
      branchId: branchId,
      tab: tab,
      card: card,
      nameInput: nameInput,
      junctionSelect: junctionSelect,
      sideSelect: sideSelect,
      summaryHint: summaryHint,
      badgeSwitch: badgeSwitch,
      enPanel: enPanel,
      enInput: enInput,
      colorSwitch: colorSwitch,
      colorPanel: colorPanel,
      colorPicker: colorPicker,
      stationCountEl: stationCountEl,
      stationWrap: stationWrap,
      stationCards: stationCards,
      createStationItem: createBranchStationItem,
      addStopBtn: addStopBtn,
      reverseBtn: reverseBtn,
    };
  }
  var collapsibleAnimations = new WeakMap();
  function setBranchCollapsible(panel, open, animate) {
    var wasOpen = !panel.hidden;
    if (wasOpen === open) return;
    var prev = collapsibleAnimations.get(panel);
    if (prev) { prev.cancel(); collapsibleAnimations.delete(panel); }
    var timing = animate ? global.EditorMotion?.timing(panel, open ? 'reveal' : 'dismiss') : null;
    if (!timing || !timing.duration || typeof panel.animate !== 'function') {
      panel.hidden = panel.inert = !open;
      panel.style.overflow = '';
      return;
    }
    var easing = global.getComputedStyle(panel).getPropertyValue(open ? '--motion-enter' : '--motion-exit').trim() || timing.easing;
    if (open) {
      panel.hidden = panel.inert = false;
      var targetH = panel.scrollHeight;
      panel.style.overflow = 'hidden';
      var animIn = panel.animate(
        [
          { height: '0px', opacity: 0, transform: 'translateY(-4px)' },
          { height: targetH + 'px', opacity: 1, transform: 'none' },
        ],
        { duration: timing.duration, easing: easing }
      );
      collapsibleAnimations.set(panel, animIn);
      animIn.finished.then(function () {
        if (collapsibleAnimations.get(panel) === animIn) collapsibleAnimations.delete(panel);
        panel.style.overflow = '';
      }, function () {
        if (collapsibleAnimations.get(panel) === animIn) collapsibleAnimations.delete(panel);
        panel.style.overflow = '';
      });
    } else {
      panel.inert = true;
      var startH = panel.getBoundingClientRect().height;
      panel.style.overflow = 'hidden';
      var animOut = panel.animate(
        [
          { height: startH + 'px', opacity: 1, transform: 'none' },
          { height: '0px', opacity: 0, transform: 'translateY(-3px)' },
        ],
        { duration: timing.duration, easing: easing }
      );
      collapsibleAnimations.set(panel, animOut);
      animOut.finished.then(function () {
        if (collapsibleAnimations.get(panel) === animOut) {
          collapsibleAnimations.delete(panel);
          panel.hidden = true;
        }
        panel.style.overflow = '';
      }, function () {
        if (collapsibleAnimations.get(panel) === animOut) collapsibleAnimations.delete(panel);
        panel.style.overflow = '';
      });
    }
  }
  function syncBranches() {
    var listEl = $('branch-list');
    var tabsEl = $('library-tabs');
    if (!listEl || !tabsEl) return;
    var branches = App.state.branches || [];
    var hadRendered = branchesRendered;
    var sig = branches.map(function (b) { return b.id + ':' + b.stations.map(function (s) { return s.id; }).join(','); }).join('|');
    if (sig !== branchSignature || !hadRendered) {
      var prevViews = new Map(branchViews.map(function (v) { return [v.branchId, v]; }));
      var createdViews = [];
      branchViews = branches.map(function (b) {
        var existing = prevViews.get(b.id);
        if (existing) {
          prevViews.delete(b.id);
          return existing;
        }
        var created = buildBranchCard(b);
        createdViews.push(created);
        return created;
      });
      var presetsTab = $('library-tab-presets');
      // 顺序：主线 -> 支线1 -> 支线2 -> 预设 -> (+添加支线)
      branchViews.forEach(function (v, idx) {
        if (listEl.children[idx] !== v.card) listEl.insertBefore(v.card, listEl.children[idx] || null);
        tabsEl.insertBefore(v.tab.wrap, presetsTab);
      });
      prevViews.forEach(function (removed) {
        removed.card.remove();
        removed.tab.wrap.remove();
      });
      createdViews.forEach(function (v) {
        global.EditorControls?.scan(v.card);
      });
      branchSignature = sig;
    }
    branchesRendered = true;

    // 同步左栏顶部选项卡文案与「添加支线」按钮形态
    var hasBranches = branches.length > 0;
    tabsEl.classList.toggle('has-branches', hasBranches);
    var stationsTab = $('library-tab-stations');
    if (stationsTab) stationsTab.textContent = hasBranches ? '主线' : '站点';
    var addBranchBtn = $('add-branch');
    if (addBranchBtn) {
      var atLimit = branches.length >= S.MAX_BRANCHES;
      addBranchBtn.disabled = atLimit;
      addBranchBtn.hidden = atLimit;
      addBranchBtn.textContent = hasBranches ? '＋' : '＋ 添加支线';
      addBranchBtn.title = atLimit ? '一条线路最多可添加 2 条支线' : (hasBranches ? '添加第二条支线' : '添加一条新支线');
      addBranchBtn.setAttribute('aria-label', atLimit ? '已达支线数量上限' : '添加支线');
    }

    // 若当前打开的支线选项卡已被删除或撤销，平滑回退到主线选项卡
    if (library.startsWith('branch:')) {
      var activeBid = library.slice(7);
      if (!branches.some(function (b) { return b.id === activeBid; })) {
        selectLibrary('stations');
      }
    }

    var main = App.state.stations;
    var selected = App.selectedStationIds();
    branchViews.forEach(function (view, bIndex) {
      var b = branches[bIndex];
      if (!b) return;
      var accent = b.color || App.state.color;
      var accentFg = Core.contrastTextColor(accent);
      view.card.style.setProperty('--branch-accent', accent);
      view.tab.wrap.style.setProperty('--branch-accent', accent);
      view.stationWrap.style.setProperty('--list-line-color', accent);
      view.stationWrap.style.setProperty('--list-line-fg', accentFg);
      view.tab.label.textContent = b.name;
      view.tab.tabBtn.title = b.name;
      view.tab.removeBtn.setAttribute('aria-label', '删除支线 ' + b.name);
      var isActiveTab = library === 'branch:' + b.id;
      view.tab.tabBtn.setAttribute('aria-pressed', String(isActiveTab));
      view.card.hidden = !isActiveTab;
      if (document.activeElement !== view.nameInput) view.nameInput.value = b.name;
      if (view.stationCountEl) view.stationCountEl.textContent = '支线站点 · ' + b.stations.length + ' 站';
      // 同步引出站选项（就地更新文本，避免打断焦点）
      var sel = view.junctionSelect;
      while (sel.options.length > main.length) sel.remove(sel.options.length - 1);
      main.forEach(function (ms, idx) {
        var label = (ms.code ? ms.code + ' ' : '') + (ms.zh || '未命名站点');
        if (sel.options[idx]) {
          if (sel.options[idx].value !== ms.id) sel.options[idx].value = ms.id;
          if (sel.options[idx].textContent !== label) sel.options[idx].textContent = label;
        } else {
          sel.add(new Option(label, ms.id));
        }
      });
      if (document.activeElement !== sel) sel.value = b.junctionId;
      var firstMain = main[0], lastMain = main[main.length - 1];
      var firstName = (firstMain && (firstMain.zh || firstMain.code)) || '首站';
      var lastName = (lastMain && (lastMain.zh || lastMain.code)) || '末站';
      var optLeft = '往 ' + firstName + ' 侧 ←';
      var optRight = '往 ' + lastName + ' 侧 →';
      if (view.sideSelect.options[0].textContent !== optLeft) view.sideSelect.options[0].textContent = optLeft;
      if (view.sideSelect.options[1].textContent !== optRight) view.sideSelect.options[1].textContent = optRight;
      if (document.activeElement !== view.sideSelect) view.sideSelect.value = String(b.side);
      view.badgeSwitch.setAttribute('aria-checked', String(!!b.showBadge));
      if (!b.showBadge && view.enPanel.contains(document.activeElement)) view.badgeSwitch.focus({ preventScroll: true });
      setBranchCollapsible(view.enPanel, !!b.showBadge, hadRendered && isActiveTab);
      if (document.activeElement !== view.enInput) view.enInput.value = b.nameEn || '';
      view.colorSwitch.setAttribute('aria-checked', String(!!b.color));
      if (!b.color && view.colorPanel.contains(document.activeElement)) view.colorSwitch.focus({ preventScroll: true });
      setBranchCollapsible(view.colorPanel, !!b.color, hadRendered && isActiveTab);
      view.colorPicker.sync();
      var hints = [];
      if (b.showBadge) hints.push('斜臂标牌');
      if (b.color) hints.push('独立色');
      view.summaryHint.textContent = hints.length ? hints.join(' · ') : '跟随主线';
      view.addStopBtn.disabled = b.stations.length >= 60;
      view.reverseBtn.disabled = b.stations.length < 2;

      // 就地同步支线站点列表并补齐新增淡入与倒序/移位 FLIP 动画
      var existingStationMap = new Map(view.stationCards.map(function (el) { return [el.dataset.id, el]; }));
      var prevOrder = view.stationCards.map(function (el) { return el.dataset.id; });
      var nextOrder = b.stations.map(function (s) { return s.id; });
      if (prevOrder.join(',') !== nextOrder.join(',')) {
        if (stationDrag && stationDrag.listEl === view.stationWrap) finishStationDrag(true, false);
        var beforeTops = new Map();
        var animateReorder = hadRendered && isActiveTab && !suppressBranchFlip;
        if (animateReorder) {
          existingStationMap.forEach(function (el, id) {
            if (el.isConnected) beforeTops.set(id, el.getBoundingClientRect().top);
          });
        }
        var addedItems = [];
        var nextCards = b.stations.map(function (s, sIdx) {
          var card = existingStationMap.get(s.id);
          if (card) {
            existingStationMap.delete(s.id);
          } else {
            card = view.createStationItem(s);
            if (animateReorder) addedItems.push(card);
          }
          if (view.stationWrap.children[sIdx] !== card) {
            view.stationWrap.insertBefore(card, view.stationWrap.children[sIdx] || null);
          }
          return card;
        });
        existingStationMap.forEach(function (removed) { removed.remove(); });
        view.stationCards = nextCards;
        if (animateReorder) {
          addedItems.forEach(function (el) {
            global.EditorMotion?.play(el, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], 'control');
          });
          nextCards.forEach(function (el) {
            var oldTop = beforeTops.get(el.dataset.id);
            if (oldTop === undefined) return;
            var delta = oldTop - el.getBoundingClientRect().top;
            if (Math.abs(delta) > 1) {
              global.EditorMotion?.play(el, [{ transform: 'translateY(' + delta + 'px)' }, { transform: 'none' }], 'control');
            }
          });
        }
      }

      view.stationCards.forEach(function (card, sIdx) {
        var s = b.stations[sIdx];
        if (!s) return;
        updateStationCard(card, s, s.id === App.state.currentId, selected.includes(s.id), b.name);
      });
      syncStationRail(view.stationWrap);
    });
  }
  var stationDrag = null, stationLanding = null, suppressStationClick = false, suppressBranchFlip = false;
  var LONG_PRESS_MS = 260;

  function isLongPressDrag(event) {
    return event.pointerType === 'touch' || document.documentElement.dataset.layout === 'mobile-lite';
  }

  function pointerInStationList(drag, box) {
    return drag.x >= box.left - 16 && drag.x <= box.right + 16 && drag.y >= box.top - 12 && drag.y <= box.bottom + 12;
  }

  function updateStationDrop() {
    var drag = stationDrag;
    if (!drag || !drag.ghost) return;
    var listEl = drag.listEl, scrollEl = drag.scrollEl;
    var listBox = drag.listBox || listEl.getBoundingClientRect();
    var scrollBox = drag.scrollBox || scrollEl.getBoundingClientRect();
    var cards = drag.cards, metrics = drag.cardMetrics, from = drag.from, button = drag.button;
    var y = drag.y - listBox.top - drag.listClientTop + scrollEl.scrollTop;
    // 卡片动画中的位置会随每一帧变化，落点始终按起拖时缓存的原行位置判断，避免每帧 100+ 次 offsetTop 读取。
    var gap = null;
    if (pointerInStationList(drag, scrollBox)) {
      gap = 0;
      for (var i = 0; i < metrics.length; i++) {
        if (y > metrics[i].top + metrics[i].height / 2) gap++;
      }
    }
    if (gap === drag.gap) return;
    drag.gap = gap;
    var to = gap === null ? from : gap > from ? gap - 1 : gap;
    var step = drag.step;
    cards.forEach(function (card, index) {
      var distance = index >= to && index < from ? step : index > from && index <= to ? -step : 0;
      card.style.translate = distance ? '0 ' + distance + 'px' : '';
    });
    listEl.classList.toggle('station-drop-active', gap !== null);
    if (gap === null) return;
    var nextMetric = metrics[to + 1];
    var top = to <= from ? metrics[to].top : nextMetric ? nextMetric.top - step : metrics[to].top + metrics[to].height - drag.btnHeight;
    listEl.style.setProperty('--station-gap-top', top + 'px');
    listEl.style.setProperty('--station-gap-height', drag.btnHeight + 'px');
    listEl.style.setProperty('--station-gap-left', drag.btnLeft + 'px');
    listEl.style.setProperty('--station-gap-width', drag.btnWidth + 'px');
  }
  function inStationAutoScrollZone(drag) {
    if (!drag || !drag.scrollBox) return false;
    var box = drag.scrollBox, zone = 36;
    return pointerInStationList(drag, box) && (drag.y < box.top + zone || drag.y > box.bottom - zone);
  }
  function ensureStationScrollLoop(drag) {
    if (!drag || !drag.ghost || drag.frame || !inStationAutoScrollZone(drag)) return;
    drag.frame = global.requestAnimationFrame(scrollStationDrag);
  }
  function scrollStationDrag() {
    var drag = stationDrag;
    if (!drag || !drag.ghost) return;
    drag.frame = 0;
    var scrollEl = drag.scrollEl, box = drag.scrollBox || scrollEl.getBoundingClientRect();
    if (pointerInStationList(drag, box)) {
      var previous = scrollEl.scrollTop;
      var zone = 36;
      var delta = 0;
      if (drag.y < box.top + zone) {
        delta = -Math.max(4, Math.round(12 * (1 - Math.max(0, drag.y - box.top) / zone)));
      } else if (drag.y > box.bottom - zone) {
        delta = Math.max(4, Math.round(12 * (1 - Math.max(0, box.bottom - drag.y) / zone)));
      }
      if (delta) {
        scrollEl.scrollTop += delta;
        if (scrollEl.scrollTop !== previous) updateStationDrop();
        drag.frame = global.requestAnimationFrame(scrollStationDrag);
      }
    }
  }
  function blockStationTouchMove(event) {
    if (stationDrag?.active) event.preventDefault();
  }

  function activateStationDrag(drag) {
    if (!drag || drag.ghost) return;
    if (drag.timer) { clearTimeout(drag.timer); drag.timer = null; }
    var bounds = drag.button.getBoundingClientRect();
    drag.listBox = drag.listEl.getBoundingClientRect();
    drag.scrollBox = drag.scrollEl.getBoundingClientRect();
    drag.listClientTop = drag.listEl.clientTop;
    drag.cardMetrics = drag.cards.map(function (c) { return { top: c.offsetTop, height: c.offsetHeight }; });
    drag.btnLeft = drag.button.offsetLeft;
    drag.btnWidth = drag.button.offsetWidth;
    drag.btnHeight = drag.button.offsetHeight;
    drag.step = drag.from + 1 < drag.cardMetrics.length
      ? drag.cardMetrics[drag.from + 1].top - drag.cardMetrics[drag.from].top
      : drag.cardMetrics[drag.from].top - drag.cardMetrics[drag.from - 1].top;
    drag.grabX = drag.startX - bounds.left;
    drag.grabY = drag.startY - bounds.top;
    drag.ghostOriginX = bounds.left;
    drag.ghostOriginY = bounds.top;
    drag.active = true;
    document.addEventListener('touchmove', blockStationTouchMove, { passive: false });
    if (drag.longPress) {
      try { global.navigator?.vibrate?.(15); } catch {}
    }
    try { drag.listEl.setPointerCapture?.(drag.pointer); } catch {}
    drag.button.classList.add('station-dragging');
    drag.ghost = drag.button.cloneNode(true);
    drag.ghost.removeAttribute('aria-pressed');
    drag.ghost.className = 'station-item station-drag-ghost';
    if (drag.button.classList.contains('station-unopened')) drag.ghost.classList.add('station-unopened');
    if (drag.button.dataset.current) drag.ghost.dataset.current = drag.button.dataset.current;
    drag.ghost.setAttribute('aria-hidden', 'true');
    drag.ghost.inert = true;
    drag.ghost.style.width = bounds.width + 'px';
    drag.ghost.style.setProperty('--list-line-color', drag.listEl.style.getPropertyValue('--list-line-color'));
    drag.ghost.style.setProperty('--list-line-fg', drag.listEl.style.getPropertyValue('--list-line-fg'));
    drag.ghost.style.left = drag.ghostOriginX + 'px';
    drag.ghost.style.top = drag.ghostOriginY + 'px';
    drag.ghost.style.translate = ((drag.x - drag.grabX) - drag.ghostOriginX) + 'px ' + ((drag.y - drag.grabY) - drag.ghostOriginY) + 'px';
    document.body.appendChild(drag.ghost);
    global.EditorMotion?.play(drag.ghost, [{ transform: 'scale(0.985)', opacity: .88 }, { transform: 'scale(1.02)', opacity: .98 }], 'control');
    ensureStationScrollLoop(drag);
    updateStationDrop();
  }

  function landStationCard(drag, animate) {
    var cleaned = false;
    function clean() {
      if (cleaned) return;
      cleaned = true;
      drag.button.classList.remove('station-dragging');
      drag.ghost.remove();
    }
    var from = drag.ghost.getBoundingClientRect(), to = drag.button.getBoundingClientRect(), box = drag.scrollEl.getBoundingClientRect();
    if (!animate || to.bottom <= box.top || to.top >= box.bottom) { clean(); return; }
    var dx = to.left - from.left, dy = to.top - from.top;
    var motion = global.EditorMotion?.play(drag.ghost, [
      { transform: 'translate3d(0px, 0px, 0) scale(1.02)', opacity: .98 },
      { transform: 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(1)', opacity: 1 },
    ], 'control');
    if (!motion) { clean(); return; }
    stationLanding = function () { motion.cancel(); clean(); stationLanding = null; };
    motion.finished.then(function () { clean(); stationLanding = null; }, clean);
  }

  function finishStationDrag(cancel, animate = true) {
    var drag = stationDrag;
    if (!drag) return;
    stationDrag = null;
    document.removeEventListener('touchmove', blockStationTouchMove);
    if (drag.timer) { clearTimeout(drag.timer); drag.timer = null; }
    if (drag.moveFrame) { global.cancelAnimationFrame(drag.moveFrame); drag.moveFrame = 0; }
    try { drag.listEl.releasePointerCapture?.(drag.pointer); } catch {}
    if (!drag.ghost) return;
    if (drag.frame) global.cancelAnimationFrame(drag.frame);
    var listEl = drag.listEl;
    var commit = !cancel && drag.gap !== null;
    if (commit) listEl.classList.add('station-order-committing');
    listEl.classList.remove('station-drop-active');
    drag.cards.forEach(function (card) { card.style.translate = ''; });
    suppressStationClick = true;
    setTimeout(function () { suppressStationClick = false; }, 0);
    if (commit) {
      drag.commitReorder(drag.button.dataset.id, drag.gap);
      App.select(drag.button.dataset.id);
      listEl.getBoundingClientRect();
      listEl.classList.remove('station-order-committing');
    }
    landStationCard(drag, animate);
  }

  function attachStationListDrag(config) {
    var listEl = config.listEl, scrollEl = config.scrollEl;
    listEl.addEventListener('pointerdown', function (event) {
      var button = event.target.closest('.station-item');
      if (!button || button.parentElement !== listEl || event.target.closest('.station-current') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || stationDrag || config.getCount() < 2) return;
      stationLanding?.();
      var cards = Array.from(listEl.children);
      var longPress = isLongPressDrag(event);
      var drag = {
        listEl: listEl,
        scrollEl: scrollEl,
        commitReorder: config.commitReorder,
        button: button,
        cards: cards,
        from: cards.indexOf(button),
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        gap: null,
        longPress: longPress,
        active: false,
        timer: null,
      };
      stationDrag = drag;
      if (longPress) {
        drag.timer = setTimeout(function () {
          if (stationDrag === drag && !drag.ghost) activateStationDrag(drag);
        }, LONG_PRESS_MS);
      }
    });
    listEl.addEventListener('click', function (event) {
      if (suppressStationClick) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, { capture: true });
    listEl.addEventListener('contextmenu', function (event) {
      if (stationDrag && stationDrag.listEl === listEl && (stationDrag.active || stationDrag.longPress)) {
        event.preventDefault();
      }
    });
    listEl.addEventListener('keydown', function (event) {
      var card = event.target.closest('.station-item');
      if (card && card.parentElement === listEl && event.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        var id = card.dataset.id, delta = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1;
        changeStationOrder(function (state) { return S.moveStation(state, id, delta); });
        App.select(id);
        card.querySelector('.station-select').focus();
      }
    });
    scrollEl.addEventListener('scroll', function () {
      if (stationDrag && stationDrag.scrollEl === scrollEl && stationDrag.longPress && !stationDrag.ghost) {
        finishStationDrag(true, false);
      }
    }, { passive: true });
  }

  var stationList = $('station-list');
  if (typeof global.ResizeObserver === 'function') {
    new global.ResizeObserver(function () { syncStationRail(stationList); }).observe(stationList);
  }
  attachStationListDrag({
    listEl: stationList,
    scrollEl: stationList,
    getCount: function () { return App.state.stations.length; },
    commitReorder: function (id, gap) {
      changeStationOrder(function (state) { return S.reorderStation(state, id, gap); });
    },
  });

  document.addEventListener('pointermove', function (event) {
    var drag = stationDrag;
    if (drag?.pointer !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    var dist = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
    if (!drag.ghost) {
      if (drag.longPress) {
        // 长按触发前移动超过阈值视为正常滚动，取消长按拖拽
        if (dist > 8) finishStationDrag(true, false);
        return;
      }
      if (dist < 5) return;
      event.preventDefault();
      activateStationDrag(drag);
    } else {
      event.preventDefault();
    }
    if (!drag.moveFrame) {
      drag.moveFrame = global.requestAnimationFrame(function () {
        if (!stationDrag || !stationDrag.ghost) return;
        stationDrag.moveFrame = 0;
        stationDrag.ghost.style.translate = ((stationDrag.x - stationDrag.grabX) - stationDrag.ghostOriginX) + 'px ' + ((stationDrag.y - stationDrag.grabY) - stationDrag.ghostOriginY) + 'px';
        updateStationDrop();
        ensureStationScrollLoop(stationDrag);
      });
    }
  }, { passive: false });
  document.addEventListener('pointerup', function (event) {
    if (stationDrag?.pointer !== event.pointerId) return;
    if (stationDrag.ghost) {
      stationDrag.x = event.clientX;
      stationDrag.y = event.clientY;
      updateStationDrop();
    }
    finishStationDrag(false);
  });
  document.addEventListener('pointercancel', function (event) { if (stationDrag?.pointer === event.pointerId) finishStationDrag(true); });
  global.addEventListener('blur', function () { finishStationDrag(true); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && stationDrag) { event.preventDefault(); finishStationDrag(true); } });
  function numberColor(number, city) { return Core.lineColorFor(number, city)?.bg || '#424A52'; }
  function transferNumber(input) {
    return S.parseTransferNumber(input.value);
  }
  function buildTransferRow(stationId, transfer, index) {
    var textLine = transfer.type === 'text';
    var row = document.createElement('div');
    row.className = 'transfer-color' + (textLine ? ' transfer-color-text' : ' transfer-color-number');
    var heading = document.createElement('div'); heading.className = 'transfer-entry-heading';
    var meta = document.createElement('div'); meta.className = 'transfer-entry-meta';
    var badgeDot = document.createElement('span'); badgeDot.className = 'transfer-badge-dot'; badgeDot.setAttribute('aria-hidden', 'true');
    var title = document.createElement('span'); title.className = 'transfer-color-label';
    meta.append(badgeDot, title);
    var remove = document.createElement('button'); remove.type = 'button'; remove.className = 'transfer-remove';
    remove.dataset.controlIcon = 'delete'; remove.title = '删除这条换乘线路';
    heading.append(meta, remove); row.append(heading);
    var getTransfer = function () { return S.findStation(App.state, stationId)?.station?.transfers[index]; };
    function updateTransfer(change, field) {
      if (!row.isConnected) return;
      return App.update(function (state) {
        var station = S.findStation(state, stationId)?.station;
        var current = station?.transfers[index];
        if (!current) return state;
        var items = station.transfers.slice(), next = change(current, state.city);
        if (next) items[index] = next;
        else items.splice(index, 1);
        return S.patchStation(state, stationId, { transfers: items });
      }, field && stationId + ':transfer:' + index + ':' + field);
    }
    remove.addEventListener('click', function () {
      if (!updateTransfer(function () { return null; })) return;
      (transferRows[Math.min(index, transferRows.length - 1)]?.remove || $('new-transfer-number')).focus();
      notice('已删除换乘线路', 'success');
    });
    var picker = global.SignColorPicker.create({ value: transfer.color, mini: true, scope: '换乘线路颜色',
      getValue: function () { return getTransfer()?.color; }, getCity: function () { return App.state.city; }, onCityChange: changeCity,
      onChange: function (color) { updateTransfer(function (current) { return Object.assign({}, current, { color: color }); }, 'color'); },
    });
    var fieldsContainer = document.createElement('div');
    fieldsContainer.className = 'transfer-number-grid';
    var fields = (textLine ? [['nameZh', '中文名', 12]] : [['number', '线路号', 6]]).map(function ([key, label, limit]) {
      var field = document.createElement('div'); field.className = 'field';
      var name = document.createElement('label');
      name.textContent = label;
      name.className = 'sr-only';
      var input = document.createElement('input'); input.type = 'text'; input.maxLength = limit;
      input.id = 'transfer-' + index + '-' + key; input.dataset.transferField = key; name.htmlFor = input.id;
      if (key === 'number') input.placeholder = '如 1/S1';
      else input.placeholder = '如 国博';
      field.append(name, input); fieldsContainer.append(field);
      if (key === 'number') {
        input.addEventListener('change', function () {
          var number = transferNumber(input);
          if (!number) { input.value = getTransfer()?.number || ''; notice('线路号须为 1–4 位数字或字母组合', 'warning'); return; }
          input.value = number;
          updateTransfer(function (current, city) {
            var color = current.color === numberColor(current.number, city) ? numberColor(number, city) : current.color;
            return { number: number, color: color };
          }, key);
        });
      } else {
        function commitTextName(strict) {
          var trimmed = input.value.trim();
          if (S.isTransferHanName(trimmed)) {
            if (strict) input.value = trimmed;
            updateTransfer(function (current) { return Object.assign({}, current, { nameZh: trimmed }); }, key);
            return;
          }
          if (strict) {
            input.value = getTransfer()?.nameZh || '';
            notice('文字线路最多填写 2 个汉字', 'warning');
          }
        }
        input.addEventListener('input', function (event) {
          if (event.isComposing) return;
          commitTextName(false);
        });
        input.addEventListener('compositionend', function () { commitTextName(false); });
        input.addEventListener('change', function () { commitTextName(true); });
        input.addEventListener('blur', function () { input.value = getTransfer()?.nameZh || ''; });
      }
      return input;
    });
    fieldsContainer.append(picker);
    row.append(fieldsContainer);
    return { row, badgeDot, title, remove, fields, picker };
  }
  function syncTransfers() {
    var station = live(), items = station.transfers;
    var signature = station.id + ':' + items.map(function (item) { return item.type || 'number'; }).join(',');
    if (signature !== transferSignature) {
      var prevStationId = transferSignature.split(':')[0];
      var prevCount = transferRows.length;
      var sameStationAdded = prevStationId === station.id && items.length > prevCount;
      transferRows = items.map(function (item, index) { return buildTransferRow(station.id, item, index); });
      $('transfer-colors').replaceChildren(...transferRows.map(function (entry) { return entry.row; }));
      if (sameStationAdded) {
        var addedRow = transferRows[transferRows.length - 1]?.row;
        if (addedRow) global.EditorMotion?.play(addedRow, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], 'reveal');
      }
      transferSignature = signature;
    }
    transferRows.forEach(function (entry, index) {
      var item = items[index], label = item.type === 'text' ? item.nameZh : item.number + ' 号线';
      var shortBadge = item.type === 'text' ? Array.from((item.nameZh || '').trim()).slice(0, 2).join('') : String(item.number || '');
      entry.badgeDot.textContent = shortBadge;
      entry.badgeDot.classList.toggle('is-compact', shortBadge.length === 2);
      entry.badgeDot.classList.toggle('is-dense', shortBadge.length >= 3);
      entry.badgeDot.style.backgroundColor = item.color;
      entry.badgeDot.style.color = Core.contrastTextColor(item.color);
      entry.title.textContent = label;
      entry.remove.setAttribute('aria-label', '删除换乘线路 ' + label);
      entry.fields.forEach(function (input) { if (document.activeElement !== input) input.value = item[input.dataset.transferField] || ''; });
      entry.picker.sync();
    });
    $('transfer-count').textContent = items.length + ' / ' + S.MAX_TRANSFERS;
    $('transfer-empty').hidden = !!items.length;
    $('new-transfer-number').disabled = $('add-number-transfer').disabled = $('add-text-transfer').disabled = items.length >= S.MAX_TRANSFERS;
  }
  function changeCity(city) { var auto=Core.lineColorFor(App.state.line,city);set(Object.assign({city:city},auto?{color:auto.bg}:{})); }
  function syncPropertyPanel() {
    var keys = App.selectedKeys();
    var hasSelection = keys.length > 0;
    var multiple = keys.length > 1;
    var selectedStationCount = hasSelection ? App.selectedStationIds().length : 0;
    var showStation = !multiple && selectedStationCount === 1;
    var selectedElement = findElement(App.selectedKey);
    var showPosition = keys.some(findElement);
    var selectionName = multiple ? '已选中 ' + keys.length + ' 项' : selectedElement ? selectedElement.label : '';

    var settings = $('property-settings'), selection = $('property-selection');
    var switchedSection = settings.hidden !== hasSelection;
    if (switchedSection) {
      settings.hidden = hasSelection;
      selection.hidden = !hasSelection;
    }
    $('return-to-settings').hidden = !hasSelection;
    $('property-heading').textContent = !hasSelection ? '标识牌设置' : multiple ? '批量属性' : showStation ? '站点属性' : '元素属性';
    $('property-selection-name').hidden = !selectionName || showStation;
    $('property-selection-name').textContent = selectionName;
    $('station-properties').hidden = !showStation;
    $('transfer-properties').hidden = !showStation;
    $('element-properties').hidden = !showPosition;
    $('element-offsets').hidden = multiple;
    $('move-selection').hidden = !multiple;
    $('station-management').hidden = !selectedStationCount;
    $('single-station-actions').hidden = multiple;
    $('delete-selected-stations').hidden = !multiple;
    $('delete-selected-stations').disabled = App.state.stations.length <= 1;
    propertyTabs.sync(!hasSelection ? 'settings' : multiple ? 'multiple' : showStation ? 'station' : 'element');

    var panelSelection = JSON.stringify([App.selectedKey, keys]);
    if (panelSelection !== previousPanelSelection) {
      $('property-scroll').scrollTop = 0;
      $('station-transfers').setCustomValidity('');
      $('new-transfer-number').value = '';
      $('new-transfer-number').setCustomValidity('');
      var offsetDetails = $('element-offset-details');
      if (offsetDetails) {
        var curOffset = App.state.adjustments[App.selectedKey];
        var hasOffset = !!(curOffset && (curOffset.x || curOffset.y));
        // 选中普通站点且无偏移时默认收起像素微调，让底部「站点操作」一屏可见；选中非站点元素或已有偏移时展开。
        offsetDetails.open = !showStation || multiple || hasOffset;
      }
      if (previousPanelSelection) {
        var direction = switchedSection ? (hasSelection ? 1 : -1) : 0;
        global.EditorMotion.reveal(hasSelection ? selection : settings, direction);
      }
      previousPanelSelection = panelSelection;
    }
  }
  function syncSizeSettings(state, size) {
    const information = state.mode === 'information';
    const hanging = !information && state.mode !== 'vertical';
    $('information-controls').hidden = !information;
    $('travel-direction').closest('.field').hidden = information;
    $('muted-color-picker').closest('.field').hidden = information;
    $('platform-line-heading').textContent = information ? '线路' : '线路与行车方向';
    $('output-width').closest('.size-field').hidden = information;
    $('output-height').closest('.size-field').hidden = information && state.informationVariant !== 'narrow';
    const infoHeightPresets = $('information-height-presets');
    if (infoHeightPresets) {
      infoHeightPresets.hidden = !(information && state.informationVariant === 'narrow');
      for (const chip of infoHeightPresets.querySelectorAll('[data-info-height]')) {
        const matched = Number(chip.dataset.infoHeight) === size.height;
        chip.classList.toggle('active', matched);
        chip.setAttribute('aria-pressed', String(matched));
      }
    }
    if (information) {
      $('information-size').textContent = state.informationVariant === 'narrow'
        ? '固定宽 192 px · 高度 128–8192 px' : '固定尺寸 ' + size.width + ' × ' + size.height + ' px';
      for (const button of $('information-controls').querySelectorAll('button')) {
        const active = button.dataset.informationVariant === state.informationVariant;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }
    var widthInGrids = size.width / Core.SIGN_GRID_SIZE;
    var standardLength = Number.isInteger(widthInGrids) && widthInGrids >= 1 && widthInGrids <= 15;
    var standardHeight = size.height === 192 || size.height === 256;
    var firstStation = state.stations[0];
    var lastStation = state.stations[state.stations.length - 1];
    var firstLabel = (firstStation && (firstStation.zh || firstStation.en || firstStation.code)) || '列表首站';
    var lastLabel = (lastStation && (lastStation.zh || lastStation.en || lastStation.code)) || '列表末站';
    var dirFirst = '开往 ' + firstLabel + (hanging ? ' ←' : ' ↓');
    var dirLast = '开往 ' + lastLabel + (hanging ? ' →' : ' ↑');
    var travelSelect = $('travel-direction');
    if (travelSelect.options[0].textContent !== dirFirst) travelSelect.options[0].textContent = dirFirst;
    if (travelSelect.options[1].textContent !== dirLast) travelSelect.options[1].textContent = dirLast;
    if (layoutMode !== state.mode) {
      $('output-width-label').textContent = hanging ? '吊板长度' : '固定宽度';
      $('output-height-label').textContent = hanging ? '吊板短边' : information ? '牌面高度' : '高度';
      ['hanging-length', 'hanging-height', 'hanging-length-labels', 'hanging-height-labels', 'hanging-grid-note', 'hanging-height-presets'].forEach(function (id) {
        if ($(id)) $(id).hidden = !hanging;
      });
      layoutMode = state.mode;
    }
    var hangingPresets = $('hanging-height-presets');
    if (hangingPresets) {
      hangingPresets.hidden = !hanging;
      for (const chip of hangingPresets.querySelectorAll('[data-hanging-height]')) {
        const matched = Number(chip.dataset.hangingHeight) === size.height;
        chip.classList.toggle('active', matched);
        chip.setAttribute('aria-pressed', String(matched));
      }
    }
    $('output-width').readOnly = !hanging;
    $('vertical-layout-controls').hidden = state.mode !== 'vertical';
    var verticalSeg = $('vertical-variant-seg');
    if (verticalSeg) {
      for (const btn of verticalSeg.querySelectorAll('[data-vertical-variant]')) {
        const matched = btn.dataset.verticalVariant === state.verticalVariant;
        btn.classList.toggle('active', matched);
        btn.setAttribute('aria-pressed', String(matched));
      }
    }
    $('swap-vertical-columns').hidden = state.verticalVariant !== 'double';
    $('travel-direction-label').textContent = !hanging && state.verticalVariant === 'double' ? '基准行车方向（与吊板共用）' : '列车行驶方向';
    var lengthDescription = standardLength ? widthInGrids + ' 格' : '自定义';
    var heightDescription = standardHeight ? (size.height === 192 ? '地铁' : '单轨') : '自定义';
    $('hanging-length').value = Math.round(widthInGrids);
    $('hanging-height').value = size.height;
    $('hanging-length').setAttribute('aria-valuetext', lengthDescription + '，' + size.width + ' 像素');
    $('hanging-height').setAttribute('aria-valuetext', heightDescription + '，' + size.height + ' 像素');
    $('hanging-length-value').textContent = lengthDescription;
    $('hanging-height-value').textContent = standardHeight ? '' : heightDescription;
    value('vertical-variant', state.verticalVariant);
    value('output-width', size.width);
    value('output-height', size.height);
    value('font-scale', state.fontScale);
    $('font-scale-label').textContent = Math.round(state.fontScale * 100) + '%';
  }
  function sync() {
    var state = App.state, s = live(), size = state.sizes[state.mode];
    if(paletteRevision!==global.SignPalettes.revision()) {
      global.SignColorPicker.syncPaletteSelect($('palette-city'),state.city);paletteRevision=global.SignPalettes.revision();
    }
    syncList(); syncBranches(); syncTransfers();basePickers.forEach(function(picker){picker.sync();});
    syncPropertyPanel();
    syncSizeSettings(state, size);
    $('station-direction-option').hidden = state.mode !== 'station';
    $('show-station-direction').setAttribute('aria-checked', String(state.showStationDirection));
    var offset = state.adjustments[App.selectedKey] || { x: 0, y: 0 };
    value('element-offset-x', offset.x); value('element-offset-y', offset.y);
    document.querySelectorAll('[data-mode]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode)); });
    $('preview-title').textContent = names[state.mode]; $('preview-dimensions').textContent = size.width + ' × ' + size.height + ' 像素';
    value('line-number', state.line); value('palette-city', state.city); value('travel-direction', state.direction);
    if (syncLinePattern) syncLinePattern(state);
    value('station-code', s.code); value('station-zh', s.zh); value('station-en', s.en);
    value('station-transfers', S.formatTransfers(s.transfers));
    var found = S.findStation(state, s.id);
    var branchTag = $('station-branch-label');
    if (branchTag) {
      branchTag.hidden = !(found && found.branch);
      branchTag.textContent = found && found.branch ? found.branch.name : '';
    }
    var isCurrentStation = s.id === state.currentId;
    $('current-station-label').hidden = !isCurrentStation;
    $('set-current').disabled = isCurrentStation;
    $('station-unopened').setAttribute('aria-checked', String(!!s.unopened));
    $('station-unopened').disabled = isCurrentStation;
    $('station-unopened').title = isCurrentStation ? '本站不可设为暂未开通' : (s.unopened ? '恢复开通状态' : '设为暂未开通');
    $('station-unopened-help').hidden = !isCurrentStation;
    var listLength = found && found.branch ? found.branch.stations.length : state.stations.length;
    var index = found ? found.index : -1;
    $('station-up').disabled = index <= 0; $('station-down').disabled = index < 0 || index >= listLength - 1;
    $('station-delete').disabled = !(found && found.branch) && state.stations.length <= 1;
    $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
    if (global.PlatformClipboard) global.PlatformClipboard.sync();
  }
  document.querySelectorAll('[data-mode]').forEach(function (button) {
    button.addEventListener('click', function () {
      var mode = button.dataset.mode;
      if (set({ mode: mode })) notice('已切换到' + names[mode], 'information');
      App.deselect();
    });
  });
  $('return-to-settings').addEventListener('click', function () {
    App.deselect();
    $('property-heading').focus({ preventScroll: true });
  });
  // Preserve controls and text drag selections while allowing blank clicks anywhere on the page.
  var selectionControls = 'button, input, select, textarea, label, a, summary, [contenteditable], [role="button"], .field, .station-item, .platform-section, #platform-element-toolbar, .context-menu, dialog, .ml-topbar, .ml-bottom-bar, .ml-export-sheet, .ml-more-sheet, .ml-switcher-menu, .ml-zoom-pill, .ml-sheet-bar';
  var pagePointer = null, suppressPageClick = false;
  document.addEventListener('pointerdown', function (event) {
    if (event.button !== 0 || event.isPrimary === false) return;
    pagePointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, control: !!event.target.closest(selectionControls) };
  }, true);
  function trackPointer(event) { if (pagePointer && pagePointer.id === event.pointerId) pagePointer.moved = pagePointer.moved || Math.hypot(event.clientX - pagePointer.x, event.clientY - pagePointer.y) > 5; }
  document.addEventListener('pointermove', trackPointer, true);
  document.addEventListener('pointerup', function (event) {
    if (!pagePointer || pagePointer.id !== event.pointerId) return;
    trackPointer(event);
    if (pagePointer.control || pagePointer.moved) { suppressPageClick = true; setTimeout(function () { suppressPageClick = false; }, 0); }
    pagePointer = null;
  }, true);
  document.addEventListener('pointercancel', function (event) { if (pagePointer && pagePointer.id === event.pointerId) pagePointer = null; }, true);
  document.addEventListener('click', function (event) {
    if (suppressPageClick) { suppressPageClick = false; return; }
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    var element = event.target.closest('#platform-svg [data-element-key]'), station = event.target.closest('#platform-svg [data-station-id]');
    var modifiers = { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey };
    if (element) App.selectElement(element.dataset.elementKey, modifiers);
    else if (station) App.select(station.dataset.stationId, modifiers);
    else if (App.selectedKey && !event.target.closest(selectionControls)) App.deselect();
  });
  $('platform-svg').addEventListener('pointermove', function (event) { var target = event.target.closest('[data-element-key]'), key = target ? target.dataset.elementKey : null; if (key !== App.hoverKey) { App.hoverKey = key; paintHover(); } });
  $('platform-svg').addEventListener('pointerleave', function () { if (App.hoverKey !== null) { App.hoverKey = null; paintHover(); } });
  $('platform-preview-scroll').addEventListener('scroll', schedulePaintInteraction, { passive: true });
  $('undo').addEventListener('click', App.undo); $('redo').addEventListener('click', App.redo);
  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]') || global.PlatformClipboard.editing(event.target)) return;
    var command = (event.ctrlKey || event.metaKey) && !event.altKey, key = event.key.toLowerCase();
    if (command && key === 'a') { event.preventDefault(); if (event.target.closest && event.target.closest('#station-list')) App.selectAllStations(); else App.selectAll(); }
    else if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) App.redo(); else App.undo(); }
    else if (key === 'escape') { event.preventDefault(); App.deselect(); }
    else if ((key === 'delete' || key === 'backspace') && App.selectedStationIds().length) { event.preventDefault(); App.deleteSelection(); }
  });
  document.addEventListener('focusout', function () { groupKey = null; });
  ['code', 'zh', 'en'].forEach(function (key) {
    $('station-' + key).addEventListener('input', function (event) { var patch = {}; patch[key] = event.target.value; patchStation(patch, App.selectedId + ':' + key); });
  });
  $('station-en-pinyin')?.addEventListener('click', function () {
    var station = live();
    if (!station || !global.SignPinyin) return;
    var generated = global.SignPinyin.toEnglish(station.zh);
    if (!generated) { notice('请先填写中文站名', 'warning'); return; }
    $('station-en').value = generated;
    patchStation({ en: generated }, App.selectedId + ':en');
  });
  $('station-transfers').addEventListener('change', function (event) {
    try { patchStation({ transfers: S.parseTransfers(event.target.value, App.state.city) }); event.target.setCustomValidity(''); }
    catch (err) { event.target.setCustomValidity(err.message); notice(err.message, 'warning'); }
  });
  $('station-transfers').addEventListener('input', function (event) { event.target.setCustomValidity(''); });
  $('add-number-transfer-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var input = $('new-transfer-number'), number = transferNumber(input), station = live();
    if (station.transfers.length >= S.MAX_TRANSFERS) return;
    if (!number) {
      var message = '请输入 1–4 位数字或字母组合作为线路号（如 1、S1）';
      input.setCustomValidity(message);
      input.focus();
      notice(message, 'warning');
      return;
    }
    if (!patchStation({ transfers: station.transfers.concat({ number: number, color: numberColor(number, App.state.city) }) })) return;
    input.value = ''; input.setCustomValidity('');
    (input.disabled ? transferRows.at(-1).fields[0] : input).focus();
    notice('已添加 ' + number + ' 号线换乘', 'success');
  });
  $('new-transfer-number').addEventListener('input', function (event) { event.target.setCustomValidity(''); });
  $('add-text-transfer').addEventListener('click', function () {
    var station = live();
    if (station.transfers.length >= S.MAX_TRANSFERS) return;
    var defaultName = '环线';
    if (!patchStation({ transfers: station.transfers.concat({ type: 'text', nameZh: defaultName, color: Core.lineColorFor(defaultName, App.state.city)?.bg || '#0057B8' }) })) return;
    var input = transferRows.at(-1).fields[0]; input.focus(); input.select();
    notice('已添加文字换乘线路', 'success');
  });
  $('line-number').addEventListener('input', function (event) {
    var state = App.state, n = event.target.value, auto = Core.lineColorFor(n, state.city);
    var patch = { line: n };
    if (state.lineName === state.line + '号线' || state.lineName===state.line) patch.lineName = /^\d+$/.test(n)?n+'号线':n;
    if (auto) patch.color = auto.bg;
    set(patch, 'line-number');
  });
  $('palette-city').addEventListener('change', function (event) { changeCity(event.target.value); });
  $('travel-direction').addEventListener('change', function (event) {
    if (set({ direction: Number(event.target.value) })) notice('已更改行车方向', 'success');
  });
  $('show-station-direction').addEventListener('click', function () { set({ showStationDirection: !App.state.showStationDirection }); });
  $('station-unopened').addEventListener('click', function () {
    var station = live();
    if (!station || station.id === App.state.currentId) return;
    var next = !station.unopened;
    if (patchStation({ unopened: next })) {
      var name = station.zh || '未命名站点';
      notice(next ? '已将「' + name + '」设为暂未开通' : '已恢复「' + name + '」开通状态', 'success');
    }
  });
  $('information-controls').addEventListener('click', event => {
    const button = event.target.closest('[data-information-variant]');
    if (button && set({ informationVariant: button.dataset.informationVariant })) {
      notice('已切换到' + button.textContent.trim(), 'information');
    }
  });
  $('information-height-presets')?.addEventListener('click', event => {
    const chip = event.target.closest('[data-info-height]');
    if (!chip) return;
    const pixels = Number(chip.dataset.infoHeight);
    if (Number.isFinite(pixels) && setSize({ height: pixels })) {
      notice('牌面高度已设为 ' + pixels + ' px', 'information');
    }
  });
  $('hanging-height-presets')?.addEventListener('click', event => {
    const chip = event.target.closest('[data-hanging-height]');
    if (!chip) return;
    const pixels = Number(chip.dataset.hangingHeight);
    if (Number.isFinite(pixels) && App.update(state => S.setHangingHeight(state, pixels))) {
      notice('吊板短边已设为 ' + (pixels === 192 ? '地铁（192 px）' : '单轨（256 px）'), 'information');
    }
  });
  $('vertical-variant-seg')?.addEventListener('click', event => {
    const btn = event.target.closest('[data-vertical-variant]');
    if (!btn) return;
    const variant = btn.dataset.verticalVariant;
    if (App.update(state => S.setVerticalVariant(state, variant))) {
      notice('已切换纵向线路图版式', 'information');
    }
  });
  $('vertical-variant').addEventListener('change', function(event) { App.update(function(state){return S.setVerticalVariant(state,event.target.value);}); });
  $('swap-vertical-columns').addEventListener('click', function () {
    if (App.update(S.swapVerticalColumns)) notice('已交换左右两列', 'success');
  });
  $('reverse-stations').addEventListener('click', function () {
    if (App.update(S.reverseStations)) {
      var iconSvg = $('reverse-stations').querySelector('svg');
      if (iconSvg) global.EditorMotion?.play(iconSvg, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }], 'control');
      notice('已倒转站点顺序', 'success');
    }
  });
  $('font-scale').addEventListener('input', function (event) { set({ fontScale: Number(event.target.value) }, 'font-scale'); });
  [['hanging-length', S.setHangingLength], ['hanging-height', S.setHangingHeight]].forEach(function (setting) {
    var slider = $(setting[0]);
    slider.addEventListener('input', function () {
      App.update(function (state) { return setting[1](state, slider.valueAsNumber); }, slider.id, { continuous: true });
    });
    slider.addEventListener('change', function () { groupKey = null; });
  });
  document.querySelectorAll('[data-nudge-x]').forEach(function (button) {
    button.addEventListener('click', function () {
      var keys = selectedVisibleKeys();
      if (keys.length) App.update(function (state) { return S.nudgeElements(state, keys, Number(button.dataset.nudgeX), Number(button.dataset.nudgeY)); });
    });
  });
  ['x', 'y'].forEach(function (axis) { $('element-offset-' + axis).addEventListener('change', function (event) { if (!App.selectedKey) return; var n = Number(event.target.value); if (!Number.isFinite(n) || n < -128 || n > 128) { notice('微调范围为 −128 至 128 像素', 'warning'); event.target.value = (App.state.adjustments[App.selectedKey] || {})[axis] || 0; return; } var patch = {}; patch[axis] = n; App.update(function (state) { return S.setElementOffset(state, App.selectedKey, patch); }); }); });
  function resetElement() {
    var keys = selectedVisibleKeys();
    if (keys.length && App.update(function (state) { return S.resetElements(state, keys); })) notice('已恢复选中元素的位置', 'success');
  }
  $('tool-reset').addEventListener('click', resetElement); $('reset-element').addEventListener('click', resetElement);
  [['tool-up', 'station-up'], ['tool-down', 'station-down'], ['tool-delete', 'station-delete']].forEach(function (pair) { $(pair[0]).addEventListener('click', function () { $(pair[1]).click(); }); });
  function setSize(patch) {
    if(App.state.mode==='vertical'&&patch.width!==undefined)return;
    var sizes = Object.assign({}, App.state.sizes); sizes[App.state.mode] = Object.assign({}, sizes[App.state.mode], patch); set(Object.assign({ sizes: sizes }, App.state.mode === 'route' && patch.width !== undefined ? { routeLengthAuto: false } : {}));
  }
  ['width', 'height'].forEach(function (key) {
    $('output-' + key).addEventListener('change', function (event) {
      if(App.state.mode==='vertical'&&key==='width'){event.target.value=App.state.sizes.vertical.width;return;}
      var n = Number(event.target.value);
      if (!Number.isFinite(n) || n < 128 || n > 8192) { event.target.value = App.state.sizes[App.state.mode][key]; notice('尺寸须为 128–8192 像素', 'warning'); return; }
      const pixels = Math.round(n);
      event.target.value = pixels;
      setSize({ [key]: pixels });
    });
  });
  function setCurrentStation(id) {
    if (id === App.state.currentId) return;
    var stationMode = ['station', 'information'].includes(App.state.mode), hadSelection = !!App.selectedKey;
    var wasUnopened = !!S.findStation(App.state, id)?.station?.unopened;
    if (!App.update(function (state) {
      var next = wasUnopened ? S.patchStation(state, id, { unopened: false }) : state;
      return S.settings(next, { currentId: id });
    }, null, { clearSelection: stationMode })) return;
    if (stationMode && hadSelection) App.select(id);
    var station = S.findStation(App.state, App.state.currentId)?.station;
    var name = station?.zh || '未命名站点';
    notice(wasUnopened ? '已将「' + name + '」设为本站，并恢复开通状态' : '已将「' + name + '」设为本站', 'success');
  }
  $('set-current').addEventListener('click', function () { setCurrentStation(App.selectedId); });
  $('tool-current').addEventListener('click', function () { setCurrentStation(App.selectedId); });
  $('add-branch')?.addEventListener('click', function () {
    if ((App.state.branches || []).length >= S.MAX_BRANCHES) {
      notice('一条线路最多可添加 2 条支线', 'warning');
      return;
    }
    var selectedMain = App.state.stations.some(function (s) { return s.id === App.selectedId; }) ? App.selectedId : undefined;
    if (App.update(function (state) { return S.addBranch(state, selectedMain ? { junctionId: selectedMain } : {}); })) {
      var added = App.state.branches[App.state.branches.length - 1];
      if (added) {
        selectLibrary('branch:' + added.id);
        if (added.stations[0]) App.select(added.stations[0].id);
      }
      notice('已添加' + (added ? added.name : '支线'), 'success');
    }
  });
  $('add-station').addEventListener('click', function () {
    var previous = App.state;
    var afterMainId = App.state.stations.some(function (s) { return s.id === App.selectedId; }) ? App.selectedId : undefined;
    App.update(function (state) { return S.addStation(state, afterMainId); });
    var added = App.state.stations.find(function (s) { return !previous.stations.some(function (old) { return old.id === s.id; }); });
    if (added) {
      App.select(added.id);
      global.EditorPanels.expand('platform-properties');
      propertyTabs.show('edit');
      $('station-zh').focus();
      $('station-zh').select();
      notice('已添加站点', 'success');
    }
  });
  $('station-delete').addEventListener('click', App.deleteSelection);
  $('delete-selected-stations').addEventListener('click', App.deleteSelection);
  [['station-up', -1], ['station-down', 1]].forEach(function ([identifier, distance]) {
    $(identifier).addEventListener('click', function () {
      changeStationOrder(function (state) { return S.moveStation(state, App.selectedId, distance); });
    });
  });
  var batchTargetId = 'main';
  var batchDrafts = new Map();
  var batchOriginals = new Map();
  function formatStationsForBatch(stations) {
    return (stations || []).map(function (s) {
      var cols = [s.code, s.zh, s.en, S.formatTransfers(s.transfers)];
      if (s.unopened) cols.push('暂未开通');
      return cols.join('|');
    }).join('\n');
  }
  function batchTargetInfo(targetId) {
    if (!targetId || targetId === 'main') {
      return { id: 'main', label: '主线', stations: App.state.stations, branch: null, color: App.state.color };
    }
    var branch = (App.state.branches || []).find(function (b) { return b.id === targetId; });
    if (!branch) return { id: 'main', label: '主线', stations: App.state.stations, branch: null, color: App.state.color };
    return { id: branch.id, label: branch.name || '支线', stations: branch.stations, branch: branch, color: branch.color || App.state.color };
  }
  function updateBatchTargetHint() {
    var hintEl = $('batch-target-hint');
    if (!hintEl) return;
    var branches = App.state.branches || [];
    if (!branches.length) {
      hintEl.hidden = true;
      hintEl.textContent = '';
      return;
    }
    var info = batchTargetInfo(batchTargetId);
    if (info.branch) {
      var junction = App.state.stations.find(function (s) { return s.id === info.branch.junctionId; });
      var junctionText = junction ? ((junction.code ? junction.code + ' ' : '') + junction.zh) : '主线引出站';
      var sideText = info.branch.side === -1 ? '向左延伸' : '向右延伸';
      hintEl.textContent = '支线「' + info.label + '」：从 ' + junctionText + ' 引出（' + sideText + '），站点顺序从贴近引出站向外排列。';
    } else {
      var names = branches.map(function (b) { return b.name || '支线'; }).join('、');
      hintEl.textContent = '当前编辑主线站点（已关联支线：' + names + '）。按编号与站名匹配原站，自动保留引出站绑定与支线本站。';
    }
    hintEl.hidden = false;
  }
  function renderBatchTargets() {
    var container = $('batch-targets');
    if (!container) return;
    var branches = App.state.branches || [];
    if (!branches.length) {
      container.hidden = true;
      container.replaceChildren();
      return;
    }
    var targets = [batchTargetInfo('main')].concat(branches.map(function (b) { return batchTargetInfo(b.id); }));
    container.hidden = false;
    container.replaceChildren.apply(container, targets.map(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'batch-target-tab';
      btn.setAttribute('role', 'tab');
      btn.dataset.batchTarget = item.id;
      btn.setAttribute('aria-selected', String(item.id === batchTargetId));
      var draft = batchDrafts.has(item.id) ? batchDrafts.get(item.id) : formatStationsForBatch(item.stations);
      var orig = batchOriginals.has(item.id) ? batchOriginals.get(item.id) : draft;
      btn.dataset.dirty = String(draft !== orig);
      var dot = document.createElement('span');
      dot.className = 'batch-target-dot';
      dot.style.setProperty('--branch-dot-color', item.color);
      dot.setAttribute('aria-hidden', 'true');
      var nameSpan = document.createElement('span');
      nameSpan.textContent = item.label;
      var countSpan = document.createElement('span');
      countSpan.className = 'batch-target-count';
      var countText = item.stations.length + ' 站';
      try {
        countText = S.parseStations(draft, App.state.city).length + ' 站';
      } catch { /* 保留原站数，待下方报错提示修正 */ }
      countSpan.textContent = countText;
      btn.append(dot, nameSpan, countSpan);
      btn.addEventListener('click', function () {
        if (item.id === batchTargetId) return;
        batchDrafts.set(batchTargetId, $('batch-text').value);
        batchTargetId = item.id;
        $('batch-text').value = batchDrafts.get(batchTargetId) ?? formatStationsForBatch(item.stations);
        renderBatchTargets();
        updateBatchTargetHint();
        updateBatchPreview(false);
        $('batch-text').focus();
      });
      return btn;
    }));
  }
  function updateBatchPreview(showError) {
    var status = $('batch-status');
    var errorEl = $('batch-error');
    var raw = $('batch-text').value;
    batchDrafts.set(batchTargetId, raw);
    var activeTab = $('batch-targets')?.querySelector('[data-batch-target="' + batchTargetId + '"]');
    if (activeTab) {
      activeTab.dataset.dirty = String(raw !== (batchOriginals.get(batchTargetId) ?? ''));
    }
    if (!raw.trim()) {
      if (status) { status.dataset.state = 'empty'; status.textContent = '等待输入'; }
      if (showError) errorEl.textContent = '请至少填写一个站点';
      else errorEl.textContent = '';
      return;
    }
    try {
      var parsed = S.parseStations(raw, App.state.city);
      var unopenedCount = parsed.filter(function (station) { return station.unopened; }).length;
      var info = batchTargetInfo(batchTargetId);
      var summary = ((App.state.branches || []).length ? info.label + ' · ' : '') + '已识别 ' + parsed.length + ' 个站点';
      if (unopenedCount) summary += ' · ' + unopenedCount + ' 站暂未开通';
      if (raw.includes('\t')) summary += ' · 表格格式';
      if (status) { status.dataset.state = 'valid'; status.textContent = summary; }
      if (activeTab) {
        var countNode = activeTab.querySelector('.batch-target-count');
        if (countNode) countNode.textContent = parsed.length + ' 站';
      }
      errorEl.textContent = '';
    } catch (err) {
      if (status) { status.dataset.state = 'invalid'; status.textContent = '格式待修正'; }
      if (showError) errorEl.textContent = err.message;
    }
  }
  function openBatchDialog(initialTargetId) {
    batchDrafts = new Map();
    batchOriginals = new Map();
    var mainText = formatStationsForBatch(App.state.stations);
    batchDrafts.set('main', mainText);
    batchOriginals.set('main', mainText);
    (App.state.branches || []).forEach(function (b) {
      var bText = formatStationsForBatch(b.stations);
      batchDrafts.set(b.id, bText);
      batchOriginals.set(b.id, bText);
    });
    batchTargetId = batchDrafts.has(initialTargetId) ? initialTargetId : 'main';
    $('batch-text').value = batchDrafts.get(batchTargetId) || '';
    $('batch-error').textContent = '';
    renderBatchTargets();
    updateBatchTargetHint();
    updateBatchPreview(false);
    $('batch-dialog').showModal();
  }
  $('batch-text').addEventListener('input', function () { updateBatchPreview(true); });
  $('batch-dialog').addEventListener('click', function (event) {
    if (event.target === $('batch-dialog')) $('batch-dialog').close();
  });
  $('batch-insert-sample')?.addEventListener('click', function () {
    var box = $('batch-text');
    var current = box.value.trimEnd();
    var info = batchTargetInfo(batchTargetId);
    var sample = info.branch
      ? '46\t支线示例站\tBranch Sample\t1\t暂未开通'
      : '06\t新示例站\tXinshili\t1,6\t暂未开通';
    var emptySeed = info.branch
      ? '41\t支线一站\tBranch Stop 1\t\t\n' + sample
      : '01\t沙坪坝\tShapingba\t1,9\t\n' + sample;
    box.value = current ? current + '\n' + sample : emptySeed;
    updateBatchPreview(true);
    box.focus();
  });
  $('batch-copy-tsv').addEventListener('click', function () {
    var header = '编号\t中文站名\t英文站名\t换乘线路\t状态';
    var info = batchTargetInfo(batchTargetId);
    var source;
    try {
      source = S.parseStations($('batch-text').value, App.state.city);
    } catch {
      source = info.stations;
    }
    var tsv = [header].concat(source.map(function (s) {
      return [s.code, s.zh, s.en, S.formatTransfers(s.transfers), s.unopened ? '暂未开通' : ''].join('\t');
    })).join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tsv).then(function () {
        notice('已复制' + ((App.state.branches || []).length ? '「' + info.label + '」' : '') + '为表格格式，可直接粘贴到 Excel', 'success');
      }, function () {
        notice('复制失败，请手动选中文本框内容复制', 'warning');
      });
    } else {
      notice('当前浏览器不支持自动复制，请手动复制文本', 'warning');
    }
  });
  $('batch-stations').addEventListener('click', function () {
    openBatchDialog('main');
  });
  $('apply-batch').addEventListener('click', function () {
    batchDrafts.set(batchTargetId, $('batch-text').value);
    var updates = { branches: {} };
    var touchedTargets = [];
    batchDrafts.forEach(function (text, key) {
      var changed = text !== (batchOriginals.get(key) ?? '');
      if (changed || key === batchTargetId) touchedTargets.push(key);
    });
    for (var i = 0; i < touchedTargets.length; i++) {
      var key = touchedTargets[i];
      var text = batchDrafts.get(key) || '';
      try {
        S.parseStations(text, App.state.city);
      } catch (err) {
        if (key !== batchTargetId) {
          batchTargetId = key;
          $('batch-text').value = text;
          renderBatchTargets();
          updateBatchTargetHint();
        }
        $('batch-error').textContent = err.message;
        var status = $('batch-status');
        if (status) { status.dataset.state = 'invalid'; status.textContent = '格式待修正'; }
        return;
      }
      if (key === 'main') updates.main = text;
      else updates.branches[key] = text;
    }
    try {
      App.update(function (state) { return S.applyStationTables(state, updates); });
      App.select(App.state.currentId);
      $('batch-dialog').close();
      var editedBranchIds = Object.keys(updates.branches);
      if (updates.main && editedBranchIds.length) {
        notice('已更新主线与 ' + editedBranchIds.length + ' 条支线站点', 'success');
      } else if (editedBranchIds.length === 1) {
        var bInfo = batchTargetInfo(editedBranchIds[0]);
        notice('已更新支线「' + bInfo.label + '」' + bInfo.stations.length + ' 个站点', 'success');
      } else if (editedBranchIds.length > 1) {
        notice('已更新 ' + editedBranchIds.length + ' 条支线站点', 'success');
      } else {
        notice('已更新 ' + App.state.stations.length + ' 个站点', 'success');
      }
    } catch (err) {
      $('batch-error').textContent = err.message;
      var statusEl = $('batch-status');
      if (statusEl) { statusEl.dataset.state = 'invalid'; statusEl.textContent = '格式待修正'; }
    }
  });
  function filename(ext, state) {
    var projectTitle = App.projects && App.projects.current && App.projects.current.name;
    var baseName = (projectTitle || state.lineName || state.line || 'platform') + '-' + (names[state.mode] || state.mode);
    if (state.mode === 'information') {
      const station = S.neighbors(state).current;
      baseName += '-' + (state.informationVariant === 'narrow' ? '纵向' : '横向') + '-' + (station.zh || station.en || station.code);
    }
    var safe = global.SignStorage && typeof global.SignStorage.safeFilename === 'function'
      ? global.SignStorage.safeFilename(baseName, 'platform-' + state.mode)
      : ('platform-' + state.mode);
    var stamp = global.SignStorage && typeof global.SignStorage.timestamp === 'function'
      ? global.SignStorage.timestamp()
      : new Date().toISOString().replace(/[:.]/g, '-');
    return safe + '-' + stamp + '.' + ext;
  }
  function serializeProject() { return S.serialize(App.state); }
  function exportProject() {
    global.SignStorage.exportProject(serializeProject, filename('json', App.state), notice, App.download);
  }
  var projectFile = $('project-file');
  $('save-project').addEventListener('click', exportProject);
  $('import-project').addEventListener('click', function () { projectFile.click(); });
  function libraryOrder() {
    return ['stations'].concat((App.state.branches || []).map(function (b) { return 'branch:' + b.id; }), ['presets']);
  }
  function selectLibrary(name) {
    var order = libraryOrder();
    if (order.indexOf(name) < 0) name = 'stations';
    var prevIndex = order.indexOf(library);
    var nextIndex = order.indexOf(name);
    var changed = library !== name;
    library = name;
    document.querySelectorAll('#library-tabs [data-library]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.library === name));
    });
    var isBranch = name.startsWith('branch:');
    $('station-library').hidden = name !== 'stations';
    if ($('branch-library')) $('branch-library').hidden = !isBranch;
    $('preset-library').hidden = name !== 'presets';
    branchViews.forEach(function (v) {
      var active = isBranch && ('branch:' + v.branchId === name);
      v.card.hidden = !active;
      if (active) syncStationRail(v.stationWrap);
    });
    if (name === 'stations') syncStationRail(stationList);
    if (name === 'presets') syncPresets();
    if (changed) {
      var targetPane = name === 'presets' ? $('preset-library') : isBranch ? $('branch-library') : $('station-library');
      if (targetPane) global.EditorMotion.reveal(targetPane, prevIndex < 0 ? 0 : (nextIndex > prevIndex ? 1 : -1));
    }
  }
  function persistPresets(next) {
    try { localStorage.setItem(PRESET_KEY, P.serialize(next)); }
    catch (err) { notice('预设保存失败：本地空间不足，请保存项目 JSON', 'error'); return false; }
    legacyPresets = next; syncPresets(); return true;
  }
  function syncPresets() {
    if (renderedPresets !== App.state.presets) presetSignature = null;
    renderedPresets = App.state.presets;
    presets = [...(renderedPresets || []), ...legacyPresets.map(item => ({ ...item, id: 'legacy:' + item.id, legacy: true }))];
    var signature = presets.map(function (preset) { return preset.id; }).join('|');
    if (signature === presetSignature && $('preset-list').children.length) return;
    presetSignature = signature; var list = $('preset-list'), scroll = list.scrollTop; list.replaceChildren();
    if (!presets.length) { var empty = document.createElement('p'); empty.className = 'preset-empty'; empty.textContent = '保存常用标识牌，之后一键载入。预设随当前项目保存。'; list.appendChild(empty); }
    presets.forEach(function (preset) {
      if (preset.legacy && preset === presets[renderedPresets?.length || 0]) {
        var heading = document.createElement('div');
        heading.className = 'preset-group-heading';
        var headingLabel = document.createElement('span');
        headingLabel.textContent = '旧版共用预设';
        var headingHint = document.createElement('small');
        headingHint.textContent = '载入后可另存到当前项目';
        heading.append(headingLabel, headingHint);
        list.appendChild(heading);
      }
      var card = document.createElement('div'); card.className = 'platform-preset'; card.dataset.presetId = preset.id;
      var load = document.createElement('button'); load.className = 'preset-load'; load.setAttribute('aria-label', '载入预设 ' + preset.name);
      var svg = document.createElementNS(Core.SVG_NS, 'svg'); R.draw(svg, R.metrics(preset.state, App.measure), { clean: true }); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.setAttribute('aria-hidden', 'true');
      var title = document.createElement('strong'); title.textContent = preset.name;
      var meta = document.createElement('small'), size = preset.state.sizes[preset.state.mode]; meta.textContent = names[preset.state.mode] + ' · ' + size.width + ' × ' + size.height;
      load.append(svg, title, meta); load.addEventListener('click', function () {
        var current = presets.find(function (item) { return item.id === card.dataset.presetId; }); if (!current) return;
        var state = S.deserialize(S.serialize(current.state)); App.update(project => Core.applyProjectPreset(project, state)); App.selectedId = state.currentId; App.deselect(); notice('已载入预设：' + current.name, 'success');
      });
      var remove = document.createElement('button'); remove.className = 'preset-remove'; remove.dataset.controlIcon = 'delete'; remove.setAttribute('aria-label', '删除预设 ' + preset.name);
      remove.addEventListener('click', function () {
        const removed = preset.legacy
          ? persistPresets(legacyPresets.filter(item => 'legacy:' + item.id !== preset.id))
          : App.update(project => Core.removeProjectPreset(project, preset.id));
        if (removed) notice('已删除预设「' + preset.name + '」', 'success');
      });
      card.append(load, remove); list.appendChild(card);
    });
    var templates = global.SignTemplates?.platform?.() || [];
    if (templates.length) {
      var tplWrap = document.createElement('div');
      tplWrap.className = 'template-section';
      var tplTitle = document.createElement('div');
      tplTitle.className = 'template-section-title';
      tplTitle.textContent = '常用参考模板（一键套用）';
      var tplList = document.createElement('div');
      tplList.className = 'template-list';
      templates.forEach(function (tpl) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'template-card';
        btn.dataset.templateId = tpl.id;
        var strong = document.createElement('strong');
        strong.textContent = tpl.name;
        var small = document.createElement('small');
        small.textContent = tpl.summary;
        btn.append(strong, small);
        btn.addEventListener('click', function () {
          var next = tpl.build();
          App.update(project => Core.applyProjectPreset(project, next), null, { replaceProject: true, clearSelection: true });
          App.selectedId = next.currentId;
          App.deselect();
          paintInteraction();
          notice('已套用模板「' + tpl.name + '」（可按 Ctrl+Z 撤销）', 'success');
        });
        tplList.appendChild(btn);
      });
      tplWrap.append(tplTitle, tplList);
      list.appendChild(tplWrap);
    }
    list.scrollTop = scroll;
  }
  function showPresetDialog() {
    if (App.state.presets?.length >= 30) { notice('最多保存 30 个预设，请先删除不需要的预设', 'warning'); return; }
    $('preset-name').value = App.state.lineName + ' · ' + names[App.state.mode]; $('preset-error').textContent = ''; $('preset-dialog').showModal(); $('preset-name').select();
  }
  document.querySelectorAll('[data-library]').forEach(function (button) { button.addEventListener('click', function () { selectLibrary(button.dataset.library); }); });
  $('save-preset').addEventListener('click', showPresetDialog); $('save-preset-shortcut').addEventListener('click', showPresetDialog);
  function savePreset() {
    try {
      const name = $('preset-name').value.trim();
      if (!name) throw new Error('请填写预设名称');
      if (App.update(project => Core.saveProjectPreset(project, name))) {
        $('preset-dialog').close();
        selectLibrary('presets');
        notice('预设已保存到当前项目', 'success');
      }
    }
    catch (err) { $('preset-error').textContent = err.message; }
  }
  $('preset-dialog').querySelector('.dialog-close').addEventListener('click', function () { $('preset-dialog').close(); });
  $('preset-dialog').querySelector('form').addEventListener('submit', function (event) { event.preventDefault(); savePreset(); });
  function drawExportSVG(scene, embedData) {
    var svg = document.createElementNS(Core.SVG_NS, 'svg'); R.draw(svg, scene, { clean: true });
    if (embedData) {
      var style = document.createElementNS(Core.SVG_NS, 'style');
      style.textContent = SignExporters.buildFontCSS(scene.usedFonts, embedData);
      svg.insertBefore(style, svg.firstChild);
    }
    svg.querySelectorAll('[data-station-id], [data-element-key], [data-role]').forEach(function (el) { ['data-station-id', 'data-element-key', 'data-role'].forEach(function (attr) { el.removeAttribute(attr); }); });
    return svg;
  }
  function serializeExportSVG(svg) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
  }
  function buildSVG(state, measure, embedData, scene) {
    scene = scene || R.metrics(state, measure);
    return serializeExportSVG(drawExportSVG(scene, embedData));
  }
  function pngBlob(source, size, scale, signal) {
    return SignExporters.rasterizePNG(source, size, scale, signal);
  }
  async function prepareExport(state, signal) {
    await App.ready;
    if (signal) signal.throwIfAborted();
    var scene = R.metrics(state, App.measure);
    var fonts = await SignExporters.ensureUsedFontData(scene.usedFonts, { scene: scene });
    if (signal) signal.throwIfAborted();
    var drawing = drawExportSVG(scene, null);
    drawing._fontBlobs = SignExporters.buildFontBlobs ? SignExporters.buildFontBlobs(scene.usedFonts, fonts) : null;
    if (!drawing._fontBlobs) {
      drawing = drawExportSVG(scene, fonts);
    }
    var cachedSource = null;
    return {
      drawing: drawing,
      size: scene.output,
      get source() {
        if (cachedSource === null) cachedSource = serializeExportSVG(drawExportSVG(scene, fonts));
        return cachedSource;
      },
    };
  }
  async function exportFile(format) {
    if (busy) return;
    var state = App.state, scale = format === 'png' ? Number($('png-scale').value) : 1;
    busy = true; $('export-png').disabled = $('export-svg').disabled = true;
    var dismissProgress = notice('正在生成 ' + format.toUpperCase() + '…');
    try {
      var prepared = await prepareExport(state);
      var blob = format === 'svg' ? new Blob([prepared.source], { type: 'image/svg+xml;charset=utf-8' }) : await pngBlob(prepared.drawing, prepared.size, scale);
      App.download(blob, filename(format, state)); notice(format.toUpperCase() + ' 已导出 · ' + state.sizes[state.mode].width * scale + ' × ' + state.sizes[state.mode].height * scale + ' 像素', 'success');
    } catch (err) { notice('导出失败：' + err.message, 'error'); }
    finally { dismissProgress(); busy = false; $('export-png').disabled = $('export-svg').disabled = false; }
  }
  async function copyPNG() {
    if (busy) return;
    var state = App.state, scale = Number($('png-scale').value);
    var copyButton = $('copy-png');
    busy = true; $('export-png').disabled = $('export-svg').disabled = true;
    if (copyButton) copyButton.disabled = true;
    var dismissProgress = notice('正在复制 PNG…');
    try {
      var blobPromise = prepareExport(state).then(function (prepared) {
        return pngBlob(prepared.drawing, prepared.size, scale);
      });
      await SignExporters.copyPNGToClipboard(blobPromise);
      notice('PNG 已复制到剪贴板 · ' + state.sizes[state.mode].width * scale + ' × ' + state.sizes[state.mode].height * scale + ' 像素', 'success');
    } catch (err) { notice('复制失败：' + err.message, 'error'); }
    finally {
      dismissProgress(); busy = false;
      $('export-png').disabled = $('export-svg').disabled = false;
      if (copyButton) copyButton.disabled = false;
    }
  }
  global.PlatformExport = { buildSVG: buildSVG, drawSVG: drawExportSVG, prepare: prepareExport, pngBlob: pngBlob, exportFile: exportFile, copyPNG: copyPNG };
  $('export-svg').addEventListener('click', function () { exportFile('svg'); }); $('export-png').addEventListener('click', function () { exportFile('png'); });
  if (global.SignExporters?.bindScalePreference) SignExporters.bindScalePreference($('png-scale'));
  if ($('copy-png')) $('copy-png').addEventListener('click', copyPNG);
  global.ImageUploadDialog.addButton($('export-svg'), async function () {
    var prepared = await prepareExport(App.state);
    return pngBlob(prepared.drawing, prepared.size);
  });
  [['line-color-picker','color','线路色','line-color','line-color-hex'],['background-color-picker','background','标识牌背景','background-color'],['muted-color-picker','muted','已驶过','muted-color']].forEach(function(spec){
    var picker=global.SignColorPicker.create({value:App.state[spec[1]],scope:spec[2],nativeId:spec[3],hexId:spec[4],swatchesId:spec[1]==='color'?'platform-swatches':undefined,
      getCity:function(){return App.state.city;},onCityChange:changeCity,getValue:function(){return App.state[spec[1]];},onChange:function(color){var patch={};patch[spec[1]]=color;set(patch,spec[3]);}});
    $(spec[0]).appendChild(picker);basePickers.push(picker);
  });
  global.addEventListener('sign-palettes-change',function(){
    if(!Core.isPalette(App.state.city))set({city:'chongqing'});else sync();
  });
  global.PlatformClipboard.init(App, notice);
  if (global.PlatformPatterns) {
    syncLinePattern = global.PlatformPatterns.init($('line-pattern-section'), {
      read: function () { return App.state; },
      update: function (changes, group) {
        App.update(function (state) {
          return S.settings(state, { linePattern: Object.assign({}, state.linePattern, changes) });
        }, group);
      },
      notice: notice,
    });
  }
  var loader = global.EditorLoader ? global.EditorLoader.createSession({
    editor: 'platform',
    stages: [
      { id: 'fonts', label: '标识牌字体', weight: 65, detail: '等待中' },
      { id: 'projects', label: '本地项目与存档', weight: 20, detail: '等待中' },
      { id: 'workspace', label: '站台排版渲染', weight: 15, detail: '等待中' },
    ],
  }) : null;
  render();
  var platformUsedFonts = Object.assign({ zh400: true, zh600: true, zh700: true, num400: true }, App.scene && App.scene.usedFonts);
  var platformSpecs = global.SignFontManager
    ? global.SignFontManager.specsForUsedFonts(platformUsedFonts, Core.FONT_LOAD_SPECS)
    : Core.FONT_LOAD_SPECS;
  var platformSampleText = '新站点换乘列车行驶方向 Station Transfer 0123456789' +
    (App.state.line || '') + (App.state.lineName || '') +
    (App.state.branches || []).map(function (b) { return (b.name || '') + (b.nameEn || ''); }).join('') +
    S.allStations(App.state).map(function (s) { return (s.zh || '') + (s.en || '') + (s.code || ''); }).join('');
  function refreshAfterFonts() {
    App.measure = Core.createCanvasMeasurer();
    render();
    presetSignature = '';
    if (library === 'presets') syncPresets();
  }
  var fontsReady = loader
    ? loader.loadFonts(platformSpecs, {
        sampleText: platformSampleText,
        stageId: 'fonts',
        onLateReady: function () {
          refreshAfterFonts();
          notice('标识牌字体已就绪，已按真实字形重新排版', 'success');
        },
      }).then(function (ok) {
        if (!ok) notice('部分字体加载较慢，将在后台继续重试；也可在「设置」导入本机字体', 'warning');
        return ok;
      })
    : Promise.all(platformSpecs.map(function (spec) { return document.fonts.load(spec.css, platformSampleText); })).then(function () { return true; }).catch(function (err) { notice('字体加载失败，当前使用备用字体：' + err.message, 'warning'); return false; });
  global.PlatformBatchDialog.init(App, notice);

  function registerContextMenus() {
    var Menu = global.EditorContextMenu;
    if (!Menu) return;

    function hasAdjustment(keys) {
      return keys.some(function (key) {
        var offset = App.state.adjustments[key];
        return offset && (offset.x !== 0 || offset.y !== 0);
      });
    }

    function buildNudgeItems(keys) {
      var visible = keys.filter(findElement);
      if (!visible.length) return [];
      var nudge = function (dx, dy) {
        var current = selectedVisibleKeys();
        if (current.length) App.update(function (state) { return S.nudgeElements(state, current, dx, dy); });
      };
      return [
        {
          type: 'strip',
          label: '位置微调（1px）',
          keepOpen: true,
          items: [
            { id: 'pf-nudge-left', icon: 'arrow-left', title: '左移 1px', ariaLabel: '左移 1px', action: function () { nudge(-1, 0); } },
            { id: 'pf-nudge-right', icon: 'arrow-right', title: '右移 1px', ariaLabel: '右移 1px', action: function () { nudge(1, 0); } },
            { id: 'pf-nudge-up', icon: 'arrow-up', title: '上移 1px', ariaLabel: '上移 1px', action: function () { nudge(0, -1); } },
            { id: 'pf-nudge-down', icon: 'arrow-down', title: '下移 1px', ariaLabel: '下移 1px', action: function () { nudge(0, 1); } },
          ],
        },
        {
          id: 'pf-reset-offset',
          label: visible.length > 1 ? '还原全部位置微调' : '还原位置微调',
          disabled: !hasAdjustment(visible),
          action: resetElement,
        },
      ];
    }

    function addStationAfter(stationId) {
      var found = S.findStation(App.state, stationId);
      if (found && found.branch) {
        if (found.branch.stations.length >= 60) return;
      } else if (App.state.stations.length >= 120) return;
      var previous = App.state;
      App.update(function (state) { return S.addStation(state, stationId); });
      var prevAll = S.allStations(previous);
      var added = S.allStations(App.state).find(function (s) { return !prevAll.some(function (old) { return old.id === s.id; }); });
      if (added) {
        App.select(added.id);
        global.EditorPanels.expand('platform-properties');
        propertyTabs.show('edit');
        Menu.highlightTarget($('station-properties'));
        $('station-zh').focus();
        $('station-zh').select();
        notice('已添加站点', 'success');
      }
    }

    function buildSingleStationMenu(stationId, canvasKey) {
      return function () {
        var found = S.findStation(App.state, stationId);
        if (!found) return null;
        var idx = found.index;
        var list = found.branch ? found.branch.stations : App.state.stations;
        var station = found.station;
        var isCurrent = station.id === App.state.currentId;
        var singleOnly = !found.branch && App.state.stations.length <= 1;
        var title = (station.code ? station.code + ' ' : '') + (station.zh || '未命名站点');
        var subtitle = (found.branch ? found.branch.name + ' · ' : '') + (isCurrent ? '本站' : (station.unopened ? '暂未开通' : '第 ' + (idx + 1) + ' 站'));
        var items = [
          {
            id: 'pf-st-current',
            label: '设为本站',
            controlIcon: 'locate',
            disabled: isCurrent,
            action: function () { setCurrentStation(station.id); },
          },
          {
            id: 'pf-st-unopened',
            label: '暂未开通',
            checked: Boolean(station.unopened),
            disabled: isCurrent,
            keepOpen: true,
            action: function () {
              var cur = S.findStation(App.state, station.id)?.station;
              if (!cur || cur.id === App.state.currentId) return;
              var next = !cur.unopened;
              if (App.update(function (st) { return S.patchStation(st, cur.id, { unopened: next }); })) {
                var name = cur.zh || '未命名站点';
                notice(next ? '已将「' + name + '」设为暂未开通' : '已恢复「' + name + '」开通状态', 'success');
              }
            },
          },
          { type: 'separator' },
          {
            id: 'pf-st-add-after',
            label: '在此站后添加新站点',
            icon: 'add',
            disabled: found.branch ? list.length >= 60 : list.length >= 120,
            action: function () { addStationAfter(station.id); },
          },
          list.length > 1 ? {
            type: 'strip',
            label: '调整站序',
            keepOpen: true,
            items: [
              { id: 'pf-st-up', label: '前移', controlIcon: 'station-up', disabled: idx <= 0, action: function () {
                changeStationOrder(function (state) { return S.moveStation(state, station.id, -1); });
              } },
              { id: 'pf-st-down', label: '后移', controlIcon: 'station-down', disabled: idx >= list.length - 1, action: function () {
                changeStationOrder(function (state) { return S.moveStation(state, station.id, 1); });
              } },
            ],
          } : null,
        ];
        if (canvasKey && findElement(canvasKey)) {
          items.push({ type: 'separator' });
          items.push(...buildNudgeItems([canvasKey]));
        }
        items.push(
          { type: 'separator' },
          { id: 'pf-st-copy', label: '复制站点', controlIcon: 'copy', shortcut: 'Ctrl+C', action: function () { global.PlatformClipboard?.copy(false); } },
          { id: 'pf-st-cut', label: '剪切站点', controlIcon: 'cut', shortcut: 'Ctrl+X', disabled: singleOnly, action: function () { global.PlatformClipboard?.copy(true); } },
          { id: 'pf-st-paste', label: '粘贴站点', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.PlatformClipboard?.paste(); } },
          { type: 'separator' },
          {
            id: 'pf-st-delete',
            label: '删除站点',
            controlIcon: 'delete',
            shortcut: 'Del',
            disabled: singleOnly,
            danger: true,
            action: function () { App.deleteSelection(); },
          },
        );
        return {
          title: title,
          subtitle: subtitle,
          swatch: App.state.color,
          items: items,
        };
      };
    }

    function buildMultiSelectionMenu() {
      return function () {
        var keys = App.selectedKeys();
        var stationIds = App.selectedStationIds();
        if (!keys.length) return null;
        var singleOnly = App.state.stations.length <= 1;
        var items = [];
        var visible = selectedVisibleKeys();
        if (visible.length) {
          items.push(...buildNudgeItems(visible));
          items.push({ type: 'separator' });
        }
        if (stationIds.length) {
          items.push(
            { id: 'pf-multi-copy', label: '复制 ' + stationIds.length + ' 个站点', controlIcon: 'copy', shortcut: 'Ctrl+C', action: function () { global.PlatformClipboard?.copy(false); } },
            { id: 'pf-multi-cut', label: '剪切 ' + stationIds.length + ' 个站点', controlIcon: 'cut', shortcut: 'Ctrl+X', disabled: singleOnly || stationIds.length >= App.state.stations.length, action: function () { global.PlatformClipboard?.copy(true); } },
            { id: 'pf-multi-paste', label: '粘贴站点', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.PlatformClipboard?.paste(); } },
          );
        }
        items.push({ id: 'pf-multi-deselect', label: '取消选择', shortcut: 'Esc', action: function () { App.deselect(); } });
        if (stationIds.length) {
          items.push(
            { type: 'separator' },
            {
              id: 'pf-multi-delete',
              label: '删除所选 ' + stationIds.length + ' 个站点',
              controlIcon: 'delete',
              shortcut: 'Del',
              disabled: singleOnly,
              danger: true,
              action: function () { App.deleteSelection(); },
            },
          );
        }
        return {
          title: '已选 ' + keys.length + ' 项',
          subtitle: stationIds.length ? stationIds.length + ' 个站点' : '批量微调',
          items: items,
        };
      };
    }

    function buildNonStationElementMenu(key) {
      return function () {
        var item = findElement(key);
        if (!item) return null;
        return {
          title: item.label || '牌面元素',
          subtitle: '元素微调',
          items: [
            ...buildNudgeItems([key]),
            { type: 'separator' },
            { id: 'pf-el-deselect', label: '取消选择', shortcut: 'Esc', action: function () { App.deselect(); } },
          ],
        };
      };
    }

    // 1. 左栏预设卡片
    Menu.register(function (ctx) {
      var card = ctx.target.closest('#preset-list .platform-preset[data-preset-id]');
      if (!card) return null;
      var preset = presets.find(function (item) { return item.id === card.dataset.presetId; });
      if (!preset) return null;
      return {
        title: preset.name,
        subtitle: names[preset.state.mode] || '站台预设',
        items: [
          { id: 'pf-preset-load', label: '载入此预设', controlIcon: 'preset', action: function () { card.querySelector('.preset-load')?.click(); } },
          { type: 'separator' },
          { id: 'pf-preset-delete', label: '删除预设', controlIcon: 'delete', danger: true, action: function () { card.querySelector('.preset-remove')?.click(); } },
        ],
      };
    }, 55);

    // 2. 左栏站点卡片（含支线站点）
    Menu.register(function (ctx) {
      var card = ctx.target.closest('#station-list .station-item[data-id], #branch-list .station-item[data-id]');
      if (!card) return null;
      var id = card.dataset.id;
      if (!App.selectedStationIds().includes(id)) App.select(id);
      return App.selectedStationIds().length > 1 ? buildMultiSelectionMenu() : buildSingleStationMenu(id, null);
    }, 54);

    // 3. 站台画布元素
    Menu.register(function (ctx) {
      var el = ctx.target.closest('#platform-svg [data-element-key]');
      var st = ctx.target.closest('#platform-svg [data-station-id]');
      if (!el && !st) return null;
      var key = el ? el.dataset.elementKey : stationKey(st.dataset.stationId);
      if (!key) return null;
      if (!App.selectedKeys().includes(key)) {
        if (el) App.selectElement(key);
        else App.select(st.dataset.stationId);
      }
      if (App.selectedKeys().length > 1) return buildMultiSelectionMenu();
      var item = findElement(key);
      var stationId = item && item.stationId && ['station-name', 'neighbor', 'route-station', 'vertical-station'].includes(item.kind)
        ? item.stationId
        : (st && !el ? st.dataset.stationId : null);
      if (stationId) return buildSingleStationMenu(stationId, key);
      return buildNonStationElementMenu(key);
    }, 52);

    // 4. 站台牌面空白处（去掉与页眉重复的版式切换器）
    Menu.register(function (ctx) {
      if (!ctx.target.closest('#platform-paper')) return null;
      return function () {
        var mode = App.state.mode;
        var vertical = mode === 'vertical';
        var patternEnabled = Boolean(App.state.linePattern && App.state.linePattern.enabled);
        return {
          title: '站台标识牌面',
          subtitle: names[mode],
          swatch: App.state.color,
          items: [
            mode === 'information' ? null : {
              type: 'strip',
              label: '行车方向',
              keepOpen: true,
              items: [
                {
                  id: 'pf-dir-first',
                  label: vertical ? '前往首站 ↓' : '前往首站 ←',
                  active: App.state.direction === -1,
                  action: function () { if (set({ direction: -1 })) notice('已更改行车方向', 'success'); },
                },
                {
                  id: 'pf-dir-last',
                  label: vertical ? '前往末站 ↑' : '前往末站 →',
                  active: App.state.direction === 1,
                  action: function () { if (set({ direction: 1 })) notice('已更改行车方向', 'success'); },
                },
              ],
            },
            mode === 'station' ? {
              id: 'pf-board-show-dir',
              label: '显示行车方向提示',
              checked: Boolean(App.state.showStationDirection),
              keepOpen: true,
              action: function () { set({ showStationDirection: !App.state.showStationDirection }); },
            } : null,
            vertical ? {
              type: 'strip',
              label: '纵向版式',
              keepOpen: true,
              items: [
                { id: 'pf-vv-left', label: '单列左', active: App.state.verticalVariant === 'left', action: function () { App.update(function (state) { return S.setVerticalVariant(state, 'left'); }); } },
                { id: 'pf-vv-right', label: '单列右', active: App.state.verticalVariant === 'right', action: function () { App.update(function (state) { return S.setVerticalVariant(state, 'right'); }); } },
                { id: 'pf-vv-double', label: '双列', active: App.state.verticalVariant === 'double', action: function () { App.update(function (state) { return S.setVerticalVariant(state, 'double'); }); } },
              ],
            } : null,
            vertical && App.state.verticalVariant === 'double' ? {
              id: 'pf-board-swap-cols',
              label: '交换左右两列',
              keepOpen: true,
              action: function () { if (App.update(S.swapVerticalColumns)) notice('已交换左右两列', 'success'); },
            } : null,
            {
              id: 'pf-board-line-pattern',
              label: '线路底纹',
              checked: patternEnabled,
              action: function () {
                var next = !(App.state.linePattern && App.state.linePattern.enabled);
                if (set({ linePattern: Object.assign({}, App.state.linePattern, { enabled: next }) })) {
                  notice(next ? '已启用线路底纹' : '已关闭线路底纹', 'success');
                }
                if (App.selectedKey) App.deselect();
                global.EditorPanels.expand('platform-properties');
                propertyTabs.show('appearance');
                Menu.highlightTarget($('line-pattern-section'));
              },
            },
            { type: 'separator' },
            ...global.EditorWorkflow.styleItems('platform', App.state, values =>
              App.update(project => S.settings(project, values)),
            ),
            { type: 'separator' },
            { id: 'pf-board-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: !undo.length, action: App.undo },
            { id: 'pf-board-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !redo.length, action: App.redo },
            { id: 'pf-board-select-all', label: '全选当前版式元素', shortcut: 'Ctrl+A', action: App.selectAll },
            { id: 'pf-board-paste', label: '粘贴站点', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.PlatformClipboard?.paste(); } },
            { type: 'separator' },
            { id: 'pf-board-preset', label: '存为站台预设…', controlIcon: 'preset', action: showPresetDialog },
          ],
        };
      };
    }, 45);

    // 5. 预览工具栏
    Menu.register(function (ctx) {
      if (!ctx.target.closest('.platform-preview .preview-toolbar')) return null;
      return function () {
        var size = App.state.sizes[App.state.mode];
        return {
          title: '站台预览栏',
          subtitle: size.width + ' × ' + size.height,
          items: [
            { id: 'pf-tb-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: !undo.length, action: App.undo },
            { id: 'pf-tb-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !redo.length, action: App.redo },
            { type: 'separator' },
            { id: 'pf-tb-select-all', label: '全选元素', shortcut: 'Ctrl+A', action: App.selectAll },
            { id: 'pf-tb-paste', label: '粘贴站点', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.PlatformClipboard?.paste(); } },
          ],
        };
      };
    }, 25);

    // 6. 画布外空白处
    Menu.register(function (ctx) {
      if (!ctx.target.closest('.platform-preview')) return null;
      return function () {
        var size = App.state.sizes[App.state.mode];
        return {
          title: '站台标识画布',
          subtitle: size.width + ' × ' + size.height,
          items: [
            ...Menu.buildZoomItems(previewZoom),
            { type: 'separator' },
            { id: 'pf-cv-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: !undo.length, action: App.undo },
            { id: 'pf-cv-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !redo.length, action: App.redo },
            { id: 'pf-cv-select-all', label: '全选当前版式元素', shortcut: 'Ctrl+A', action: App.selectAll },
            { id: 'pf-cv-paste', label: '粘贴站点', controlIcon: 'paste', shortcut: 'Ctrl+V', action: function () { global.PlatformClipboard?.paste(); } },
            App.selectedKey ? { id: 'pf-cv-deselect', label: '取消选择', shortcut: 'Esc', action: App.deselect } : null,
          ],
        };
      };
    }, 20);
  }
  registerContextMenus();
  if (loader) loader.setStage('projects', 'active', 0.3, '连接本地项目库');
  App.projectStorage = global.SignProjectDialog.init(App, {
    library: global.PlatformProjects,
    editor: 'platform',
    graphic: $('platform-svg'),
    fileInput: projectFile,
    notice: notice,
    exportProject: exportProject,
    deserialize: async function (source) {
      var project = S.deserialize(source);
      const images = new Set([project.linePattern.image, ...(project.presets || []).map(item => item.state.linePattern.image)]);
      for (const image of images) await global.PlatformPatterns.validateImage(image);
      return project;
    },
    drawThumbnail: async function (state, signal) {
      await App.ready;
      signal.throwIfAborted();
      const scene = R.metrics(state, App.measure);
      return { drawing: drawExportSVG(scene), size: scene.output, usedFonts: scene.usedFonts, fontOptions: { scene: scene }, cropVertical: state.mode === 'vertical' || (state.mode === 'information' && state.informationVariant === 'narrow') };
    },
    formatDetails: function (project) { return (project.lineName || '未命名线路') + ' · ' + (project.stationCount || 0) + ' 站'; },
  });
  var projectReady = App.projectStorage.ready.then(function () {
    if (loader) loader.setStage('projects', 'done', 1, '已同步本地项目');
  });
  App.ready = Promise.all([fontsReady, projectReady]).then(function () {
    refreshAfterFonts();
    if (global.SignFontManager) {
      global.SignFontManager.watchFontUpdates(refreshAfterFonts);
    }
    if (loader) {
      loader.setStage('workspace', 'done', 1, '已渲染站台标识');
      loader.finish('准备就绪');
    }
  });
})(window);
