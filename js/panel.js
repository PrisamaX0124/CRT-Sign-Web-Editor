/* Modified by PrisamaX0124, 2026-10-05: guidance sign and platform editor enhancements; see docs/fork-changes.md. */
/**
 * panel.js — 左栏元素选择区 + 右栏属性/设置面板 + 颜色选择器
 *
 * 右栏：元素属性 / 多选批量属性 / 预设预览 / 标识牌设置（默认）。
 * syncRightPanel() 采用签名机制：结构变化才重建 DOM，
 * 否则只做值同步（跳过焦点元素），保证输入过程不掉焦点。
 */
(function (global) {
  'use strict';

  var Core = global.SignCore;
  var State = global.SignState;
  var Render = global.SignRender;
  var Presets = global.SignPresets;
  var UI = global.SignUI;
  var App = global.App;
  var h = UI.h;
  if(global.addEventListener)global.addEventListener('sign-palettes-change',function(){
    if(!Core.isPalette(App.prefs.paletteCity))setPaletteCity(Core.DEFAULT_CITY);
  });

  var TYPE_NAMES = {
    'arrow': '箭头',
    'bilingual-text': '双语文本',
    'small-bilingual-text': '小号双语文本',
    'big-number': '大文本',
    'number-line': '数字线路',
    'text-line': '文本线路',
    'entrance': '出入口',
    'exit': '出口',
    'space': '空白占位',
    'divider': '分隔线',
    'icon': '图标',
  };

  // ─── 左栏：元素选择区 ──────────────────────────────────────

  var DIRECTION_ICONS = global.SignDirections.items;

  var CATEGORIES = [
    { name: '方向指示', items: DIRECTION_ICONS },
    { name: '标识与文字', items: ['number-line', 'text-line', 'big-number', 'entrance', 'exit', 'bilingual-text', 'small-bilingual-text'] },
    { name: '图标与间隔', items: [{ type: 'icon', icon: 'elevator', name: '图标' }, 'divider', 'space'] },
  ];

  function itemTypeOf(item) {
    return typeof item === 'string' ? item : item.type;
  }

  /** 创建选择区条目对应的元素（图标项带 icon 属性） */
  function createElementForItem(item) {
    return State.createElement(itemTypeOf(item),
      typeof item === 'string' ? undefined : { icon: item.icon });
  }

  function itemDisplayName(item) {
    return typeof item === 'string' ? TYPE_NAMES[item] : item.name;
  }

  /** 卡片图标用的示例元素（比默认值更有代表性） */
  function sampleElement(type) {
    switch (type) {
      case 'arrow': return State.createElement('arrow', { direction: 'right', padding: { top: 0.12, right: 0.12, bottom: 0.12, left: 0.12 } });
      case 'number-line': return State.createElement('number-line', { lines: [{ number: '3', color: '#FCD600' }] });
      case 'text-line': return State.createElement('text-line', { text: '环' });
      case 'big-number': return State.createElement('big-number', { text: '4' });
      case 'entrance': return State.createElement('entrance', { code: 'C' });
      case 'exit': return State.createElement('exit', { code: '1' });
      case 'bilingual-text': return State.createElement('bilingual-text', { textZh: '站名', textEn: 'Station' });
      case 'small-bilingual-text': return State.createElement('small-bilingual-text', { textZh: '站名', textEn: 'Station' });
      default: return State.createElement(type);
    }
  }

  function spaceIcon() {
    var svg = document.createElementNS(Core.SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 40 40');
    svg.setAttribute('height', '36');
    var rect = document.createElementNS(Core.SVG_NS, 'rect');
    rect.setAttribute('x', '4'); rect.setAttribute('y', '4');
    rect.setAttribute('width', '32'); rect.setAttribute('height', '32');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-opacity', '0.45');
    rect.setAttribute('stroke-width', '2');
    rect.setAttribute('stroke-dasharray', '5 4');
    svg.appendChild(rect);
    return svg;
  }

  /** 将预览 SVG 中的纯黑墨迹替换为 currentColor，保留线路色条、禁止通行等彩色语义。 */
  function adaptPreviewInk(node) {
    if (!node) return node;
    if (node.getAttribute) {
      var fill = (node.getAttribute('fill') || '').trim().toLowerCase();
      if (fill === '#000' || fill === '#000000' || fill === 'black') {
        node.setAttribute('fill', 'currentColor');
      }
    }
    var children = node.children || [];
    for (var i = 0; i < children.length; i++) adaptPreviewInk(children[i]);
    return node;
  }

  /** 拖拽负载：左栏卡片 → 编辑区（HTML5 DnD），MIME 与 interact.js 约定一致 */
  function setDragPayload(ev, payload) {
    var mime = payload.kind === 'preset' ? SignInteract.MIME_PRESET : SignInteract.MIME_NEW;
    var json = JSON.stringify(payload);
    try {
      ev.dataTransfer.setData(mime, json);
      ev.dataTransfer.setData('text/plain', json);
    } catch (e) { /* 部分浏览器仅支持标准 MIME */ }
    ev.dataTransfer.effectAllowed = 'copy';
  }

  function wireCardDrag(card, payload) {
    card.addEventListener('dragstart', function (ev) {
      setDragPayload(ev, payload);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', function () { card.classList.remove('dragging'); });
    global.SignInteract?.bindPaletteCard?.(card, payload);
  }

  var activePaletteTab = 'elements';
  var displayedPresets;

  function buildPaletteTabs() {
    var tabs = h('div', { class: 'palette-tabs', role: 'tablist', 'aria-label': '选择区内容' });
    [['elements', '元素'], ['presets', '项目预设']].forEach(function (entry) {
      var selected = activePaletteTab === entry[0];
      var tab = h('button', {
        class: 'palette-tab' + (selected ? ' active' : ''),
        type: 'button', role: 'tab', id: 'palette-tab-' + entry[0],
        'data-value': entry[0], 'aria-selected': String(selected),
        'aria-controls': 'palette-content', tabindex: selected ? '0' : '-1', text: entry[1],
      });
      tab.addEventListener('click', function () { selectPaletteTab(entry[0]); });
      tab.addEventListener('keydown', function (ev) {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) === -1) return;
        ev.preventDefault();
        var next = ev.key === 'Home' ? 'elements' : ev.key === 'End' ? 'presets' :
          (activePaletteTab === 'elements' ? 'presets' : 'elements');
        selectPaletteTab(next);
        tabs.querySelector('[data-value="' + next + '"]').focus();
      });
      tabs.appendChild(tab);
    });
    return tabs;
  }

  function buildTemplateSection() {
    var list = global.SignTemplates?.guidance?.() || [];
    if (!list.length) return null;
    var cards = list.map(function (tpl) {
      var btn = h('button', { type: 'button', class: 'template-card', 'data-template-id': tpl.id }, [
        h('strong', { text: tpl.name }),
        h('small', { text: tpl.summary }),
      ]);
      btn.addEventListener('click', function () {
        App.update(function (current) {
          var next = tpl.build();
          return current.presets ? Object.assign({}, next, { presets: current.presets }) : next;
        }, null, { replaceProject: true });
        SignUI.toast('已套用模板「' + tpl.name + '」（可按 Ctrl+Z 撤销）', 'success');
      });
      return btn;
    });
    return h('div', { class: 'template-section' }, [
      h('div', { class: 'template-section-title', text: '常用参考模板（一键套用）' }),
      h('div', { class: 'template-list' }, cards),
    ]);
  }

  function buildPaletteContent() {
    var content = h('div', {
      class: 'palette-content', id: 'palette-content', role: 'tabpanel',
      'aria-labelledby': 'palette-tab-' + activePaletteTab,
    });
    if (activePaletteTab === 'presets') {
      content.appendChild(h('div', { class: 'palette-presets' }, buildPresetCards()));
      var templates = buildTemplateSection();
      if (templates) content.appendChild(templates);
      displayedPresets = App.state.presets;
    } else {
      CATEGORIES.forEach(function (category) { content.appendChild(buildPaletteCategory(category)); });
    }
    return content;
  }

  var paletteBuilt = false;

  function buildPalette() {
    var root = document.getElementById('palette');
    if (!root) return;
    paletteBuilt = true;
    root.innerHTML = '';
    root.appendChild(buildPaletteTabs());
    root.appendChild(buildPaletteContent());
  }

  function ensurePaletteBuilt() {
    if (!paletteBuilt) buildPalette();
  }

  /** 选项卡切换只更新活动态与内容，保留选项卡的焦点和 DOM。 */
  function selectPaletteTab(tab) {
    if (activePaletteTab === tab) return;
    var root = document.getElementById('palette');
    activePaletteTab = tab;
    var tabs = root.querySelectorAll('.palette-tab');
    for (var i = 0; i < tabs.length; i++) {
      var selected = tabs[i].getAttribute('data-value') === tab;
      tabs[i].classList.toggle('active', selected);
      tabs[i].setAttribute('aria-selected', String(selected));
      tabs[i].setAttribute('tabindex', selected ? '0' : '-1');
    }
    var content = root.querySelector('.palette-content');
    var next = buildPaletteContent();
    content.parentNode.replaceChild(next, content);
    global.EditorMotion?.reveal(next, tab === 'presets' ? 1 : -1);
  }

  function buildPaletteCategory(category) {
    var grid = h('div', { class: 'palette-grid' + (category.items === DIRECTION_ICONS ? ' direction-grid' : '') });
    category.items.forEach(function (item) { grid.appendChild(buildItemCard(item)); });
    return h('div', { class: 'palette-category' }, [
      h('div', { class: 'palette-category-title', text: category.name }),
      grid,
    ]);
  }

  var ITEM_HINTS = {
    'number-line': '如 1 号线、6 号线等数字线路',
    'text-line': '如环线、机场线等文字线路',
    'big-number': '醒目大字或大号数字',
    'space': '空白间隔，用于拉开元素距离',
  };

  function buildItemCard(item) {
    var type = itemTypeOf(item);
    var sample = createElementForItem(item);
    // 空白占位无可见内容，用虚线框示意
    var preview = type === 'space'
      ? spaceIcon()
      : adaptPreviewInk(Render.renderElementStandalone(sample, 36, App.measure).node);
    var direction = typeof item !== 'string' && item.icon.indexOf('arrow_') === 0;
    var extraHint = ITEM_HINTS[type] ? '（' + ITEM_HINTS[type] + '）' : '';
    var card = h('button', {
      class: 'palette-card' + (direction ? ' direction-card' : ''), type: 'button',
      draggable: 'true',
      'data-palette-type': type,
      'data-palette-icon': typeof item === 'string' ? '' : (item.icon || ''),
      'data-palette-name': itemDisplayName(item),
      title: itemDisplayName(item) + extraHint + '：点击添加并编辑，或拖入牌面',
      'aria-label': '添加' + itemDisplayName(item),
    }, [
      h('div', { class: 'card-icon' }, [preview]),
      h('div', { class: 'card-name', text: itemDisplayName(item) }),
    ]);
    wireCardDrag(card, {
      kind: 'new',
      type: type,
      props: typeof item === 'string' ? undefined : { icon: item.icon },
    });
    card.addEventListener('click', function () {
      var created = createElementForItem(item);
      App.update(function (s) {
        return State.addElement(s, targetRowId(s), created);
      }, null, { selectNew: true });
      SignUI.toast('已添加「' + itemDisplayName(item) + '」', 'success');
    });
    return card;
  }

  /** 元素点击添加时的目标行：选中元素所在行，否则最后一行 */
  function targetRowId(s) {
    if (App.selection.elementId) {
      var found = State.findElement(s, App.selection.elementId);
      if (found) return found.rowId;
    }
    return s.rows[s.rows.length - 1].id;
  }

  // ─── 预设分类卡片 ──────────────────────────────────────────

  function renderPresetPicture(preset) {
    const board = preset.kind === 'legacy-row' ? { ...App.state, rows: preset.board.rows } : preset.board;
    const graphic = document.createElementNS(Core.SVG_NS, 'svg');
    graphic.setAttribute('aria-hidden', 'true');
    const size = Render.renderSignInto(graphic, board, App.measure, { clean: true });
    return { graphic, size };
  }

  function presetKind(preset) {
    return preset.kind === 'board' ? '整牌' : preset.kind === 'row' ? '单行' : '旧版单行';
  }

  function openPresetPreview(identifier) {
    App.previewPreset(identifier);
    global.EditorPanels?.expand('right-panel');
    document.getElementById('right-panel-title').focus({ preventScroll: true });
  }

  async function confirmPresetRemoval(preset) {
    const activation = App.projects?.activation;
    const confirmed = await SignUI.confirmDialog('确定要删除预设「' + preset.name + '」吗？', '删除预设', '删除', 'delete');
    if (confirmed && activation === App.projects?.activation && Presets.remove(preset.id)) {
      SignUI.toast('已删除预设「' + preset.name + '」', 'success');
    }
  }

  var presetCardCache = new Map();

  function buildPresetCards() {
    var nodes = [];
    var items = Presets.list();
    if (items.length === 0) {
      presetCardCache.clear();
      nodes.push(h('div', { class: 'palette-empty', text: '本项目还没有预设。可在右侧「项目」中保存整牌，或在牌面上保存单行。' }));
      return nodes;
    }
    var liveIds = new Set();
    items.forEach(function (preset) {
      liveIds.add(preset.id);
      var cached = presetCardCache.get(preset.id);
      var projectId = App.projects?.current?.id || '';
      if (cached && cached.board === preset.board && cached.name === preset.name && cached.projectId === projectId) {
        nodes.push(cached.node);
        return;
      }
      var del = h('button', {
        class: 'preset-delete', type: 'button', title: '删除预设',
        'aria-label': '删除预设：' + preset.name, 'data-control-icon': 'delete',
      });
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        confirmPresetRemoval(preset);
      });
      const canDrag = preset.kind !== 'board';
      var card = h('div', {
        class: 'preset-card', role: 'button', tabindex: '0',
        'data-preset-id': preset.id,
        'aria-label': '预览预设：' + preset.name,
        draggable: String(canDrag),
        title: canDrag ? '点击预览，或拖入空行' : '点击预览整牌',
      }, [
        h('div', { class: 'preset-thumb' }, [renderPresetPicture(preset).graphic]),
        h('div', { class: 'preset-name', text: preset.name + ' · ' + presetKind(preset) }),
        del,
      ]);
      if (canDrag) wireCardDrag(card, { kind: 'preset', id: preset.id, project: App.projects?.current?.id });
      card.addEventListener('click', function () {
        openPresetPreview(preset.id);
      });
      card.addEventListener('keydown', function (ev) {
        if (ev.target !== card || (ev.key !== 'Enter' && ev.key !== ' ')) return;
        ev.preventDefault();
        card.click();
      });
      presetCardCache.set(preset.id, { board: preset.board, name: preset.name, projectId: projectId, node: card });
      nodes.push(card);
    });
    presetCardCache.forEach(function (_, id) { if (!liveIds.has(id)) presetCardCache.delete(id); });
    return nodes;
  }

  function syncPresetPalette() {
    if (activePaletteTab !== 'presets' || displayedPresets === App.state.presets) return;
    const list = document.querySelector('#palette-content .palette-presets');
    if (list) list.replaceChildren(...buildPresetCards());
    displayedPresets = App.state.presets;
  }

  // ─── 颜色选择器组件 ────────────────────────────────────────

  // 选色板城市切换联动：一处切换，所有打开中的选择器同步重建色板。
  // 观察者在 rebuildRightPanel 时随 syncFns 一起清空，避免引用过期 DOM。
  var paletteCityFns = [];

  /** 编辑器偏好：选色板城市（写入 localStorage 并通知全部选择器） */
  function setPaletteCity(city) {
    if (App.prefs.paletteCity === city) return;
    App.prefs.paletteCity = city;
    if (global.SignStorage) SignStorage.savePrefs(App.prefs);
    paletteCityFns.forEach(function (fn) { fn(); });
  }

  /** 编辑器偏好：输入线路号自动匹配线路色 */
  function setAutoLineColor(v) {
    App.prefs.autoLineColor = !!v;
    if (global.SignStorage) SignStorage.savePrefs(App.prefs);
  }

  /**
   * buildColorPicker({ value, getValue, nullable, onChange(v), mini })
   * value 为 null 时显示"透明"态（仅 nullable 时允许）。
   * 可选 getValue：注册到 syncFns，外部（如线路号自动配色）改色后同步显示。
   */
  function buildColorPicker(opts) {
    var root = global.SignColorPicker.create(Object.assign({}, opts, {
      getCity: function () { return App.prefs.paletteCity; },
      onCityChange: setPaletteCity,
    }));
    if (opts.getValue) syncFns.push(root.sync);
    paletteCityFns.push(function () { if (root.isConnected) root.sync(); });
    return root;
  }

  // ─── 右栏：模式管理与签名同步 ──────────────────────────────

  var lastSignature = null;
  var previousPanelMode = null;
  var previousPanelSelection = null;
  var syncFns = [];
  var rowBackgroundId = null;
  var propertyBody = document.getElementById('right-panel-body');
  var propertyTabs;

  function panelMode() {
    if (App.selectedIds().length > 1) return 'batch';
    if (App.selection.elementId) return 'element';
    if (App.presetPreviewId) return 'preset';
    return 'settings';
  }

  /** 结构签名：变化才重建面板；纯值变化走 syncFns。
   *  注意设置面板的签名不含任何值——宽度模式等值变化由 syncFns 回显，
   *  否则每次切换都会整面板重建，重建出的控件不带任何选中态。 */
  function panelSignature(mode) {
    if (mode === 'batch') return 'batch:' + App.selectedIds().slice().sort().map(function (id) {
      return id + ':' + State.findElement(App.state, id).element.type;
    }).join(',');
    if (mode === 'element') {
      var found = App.state && State.findElement(App.state, App.selection.elementId);
      if (!found) return 'element:none';
      var extra = found.element.type === 'number-line'
        ? ':n' + (found.element.props.lines || []).length : '';
      return 'element:' + found.element.id + ':' + found.element.type + extra;
    }
    if (mode === 'preset') return 'preset:' + App.presetPreviewId + ':' + Presets.list().length;
    return 'settings:' + App.state.rows.map(function (row) { return row.id; }).join(',');
  }

  function syncRightPanel() {
    if (!App.state || !App.measure) return;
    syncPresetPalette();
    if (!propertyTabs) {
      propertyTabs = global.PropertyTabs.create(propertyBody);
      bindImageExport();
    }
    var mode = panelMode();
    var sig = panelSignature(mode);
    if (sig !== lastSignature) {
      var content = rebuildRightPanel(mode);
      var context = mode === 'element' ? State.findElement(App.state, App.selection.elementId)?.element.type : mode;
      propertyTabs.sync(context);
      var selection = mode === 'preset' ? App.presetPreviewId : App.selectedIds().join(',');
      if (previousPanelMode && (previousPanelMode !== mode || previousPanelSelection !== selection)) {
        document.getElementById('right-panel-body').scrollTop = 0;
        global.EditorMotion.reveal(content, mode === 'settings' ? -1 : previousPanelMode === 'settings' ? 1 : 0);
      }
      previousPanelMode = mode;
      previousPanelSelection = selection;
      lastSignature = sig;
    } else {
      syncFns.forEach(function (fn) { fn(); });
    }
    // 标题与返回按钮
    document.getElementById('right-panel-title').textContent =
      mode === 'batch' ? '批量属性' : mode === 'element' ? '元素属性'
        : mode === 'preset' ? '预设预览' : '标识牌设置';
    document.getElementById('close-element-btn').hidden = mode === 'settings';
    document.getElementById('close-element-btn').title = '返回标识牌设置';
  }

  function rebuildRightPanel(mode) {
    syncFns = [];
    paletteCityFns = [];
    var content;
    if (mode === 'batch') content = buildBatchPanel();
    else if (mode === 'element') content = buildElementPanel();
    else if (mode === 'preset') content = buildProjectPanel(buildPresetPreviewPanel());
    else content = buildSettingsPanel();
    if (mode === 'preset') propertyBody.replaceChildren(content);
    else propertyBody.replaceChildren(content, buildProjectPanel());
    return content;
  }

  // ─── 表单控件工厂 ──────────────────────────────────────────

  var fieldId = 0;
  function field(labelText, control, hint) {
    var id = 'panel-field-' + (++fieldId);
    var label = h('label', { text: labelText, id: id + '-label' });
    if (/^(INPUT|SELECT)$/.test(control.tagName)) {
      control.id = id;
      label.htmlFor = id;
    } else if (control.tagName !== 'BUTTON') {
      control.setAttribute('aria-labelledby', id + '-label');
    }
    var children = [label, control];
    if (hint) children.push(h('div', { class: 'hint-text', text: hint }));
    return h('div', { class: 'field' + (control.classList.contains('color-picker') ? ' color-field' : '') }, children);
  }

  function panelSection(title, key, tab) {
    return h('section', { class: 'panel-section', 'data-section': key, 'data-property-tab': tab }, [h('h3', { class: 'section-title', text: title })]);
  }

  var toolIcon = UI.toolIcon;

  function alignmentButtons(options, getValue, onPick, label, key) {
    var group = h('div', { class: 'alignment-buttons', 'data-align': key, role: 'group', 'aria-label': label });
    var iconPrefix = key === 'elementAlign' ? 'element-align-' : 'align-';
    options.forEach(function (option) {
      var button = h('button', { type: 'button', 'data-value': option.value, title: option.label,
        'aria-label': label + '：' + option.label }, [toolIcon(iconPrefix + option.value)]);
      button.addEventListener('click', function () { onPick(option.value); });
      group.appendChild(button);
    });
    function sync() {
      var value = getValue();
      group.setAttribute('data-mixed', String(value === null));
      Array.prototype.forEach.call(group.children, function (button) {
        var selected = button.getAttribute('data-value') === value;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }
    sync();
    syncFns.push(sync);
    return group;
  }

  function numberInput(attrs, onCommit) {
    var input = h('input', Object.assign({ type: 'number' }, attrs));
    input.addEventListener('change', function () {
      var v = parseFloat(input.value);
      if (isFinite(v)) onCommit(v);
      else syncNow();
    });
    return input;
  }

  function textInput(attrs, onInput) {
    var input = h('input', Object.assign({ type: 'text' }, attrs));
    input.addEventListener('input', function () { onInput(input.value); });
    input.addEventListener('blur', function () { App.breakHistoryGroup(); });
    return input;
  }

  function segGroup(options, getValue, onPick) {
    var group = h('div', { class: 'seg-group' });
    var buttons = options.map(function (opt) {
      var b = h('button', { title: opt.title || opt.label, 'aria-label': opt.title || opt.label, 'data-value': opt.value });
      if (opt.icon) {
        b.appendChild(toolIcon(opt.icon));
        b.appendChild(h('span', { class: 'sr-only', text: opt.label }));
        group.classList.add('icon-seg-group');
      } else b.textContent = opt.label;
      b.addEventListener('click', function () { onPick(opt.value); });
      group.appendChild(b);
      return b;
    });
    function paint() {
      var cur = getValue();
      buttons.forEach(function (b) {
        b.classList.toggle('active', b.dataset.value === String(cur));
        b.setAttribute('aria-pressed', String(b.dataset.value === String(cur)));
      });
    }
    syncFns.push(paint);
    paint(); // 构建时立即回显（重建出的面板不含任何值状态）
    return group;
  }

  function boldButton(getValue, onChange) {
    var b = h('button', { class: 'format-btn', title: '加粗', 'aria-label': '加粗' }, [toolIcon('bold'), h('span', { class: 'sr-only', text: '加粗' })]);
    function paint() {
      b.classList.toggle('active', !!getValue());
      b.setAttribute('aria-pressed', String(!!getValue()));
    }
    b.addEventListener('click', function () { onChange(!getValue()); });
    syncFns.push(paint);
    paint();
    return b;
  }

  function checkbox(labelText, getValue, onChange) {
    var id = 'panel-checkbox-' + (++fieldId);
    var input = h('input', { type: 'checkbox', id: id, class: 'settings-switch', role: 'switch' });
    input.addEventListener('change', function () { onChange(input.checked); });
    input.checked = !!getValue(); // 构建时立即回显
    syncFns.push(function () {
      if (document.activeElement !== input) input.checked = !!getValue();
    });
    return h('div', { class: 'field field-inline' }, [
      h('label', { text: labelText, for: id }), input,
    ]);
  }

  /** 同步输入框显示值（跳过焦点元素） */
  function bindSync(el2, getValue, format) {
    syncFns.push(function () {
      if (document.activeElement === el2) return;
      var v = getValue();
      el2.value = format ? format(v) : v;
    });
  }

  function syncNow() { syncFns.forEach(function (fn) { fn(); }); }

  // ─── 标识牌设置面板 ────────────────────────────────────────

  function buildSettingsPanel() {
    var s = App.state;
    var dimensions = panelSection('尺寸', 'dimensions', 'edit');
    var heading = dimensions.firstElementChild;
    heading.classList.add('sign-size-heading');
    heading.appendChild(h('span', { text: s.rows.length + ' 行' }));

    var rowHeightId = 'panel-field-' + (++fieldId);
    var rowHeightInput = numberInput({ id: rowHeightId, class: 'sign-row-height-input', min: '32', max: '2048', step: '4', 'aria-label': '行高（像素）' }, function (v) {
      App.update(function (st) {
        return State.updateSignSettings(st, { rowHeight: Math.round(Core.clamp(v, 32, 2048)) });
      });
      rowHeightInput.value = App.state.rowHeight;
    });
    rowHeightInput.addEventListener('blur', function () { rowHeightInput.value = App.state.rowHeight; });
    rowHeightInput.value = s.rowHeight;
    bindSync(rowHeightInput, function () { return App.state.rowHeight; });
    var heightPresets = h('div', { class: 'row-height-presets', role: 'group', 'aria-label': '常用行高格数预设' });
    var heightPresetButtons = [
      { label: '0.5格', height: 128 },
      { label: '0.75格', height: 192 },
      { label: '1格', height: 256 },
      { label: '1.5格', height: 384 },
    ].map(function (item) {
      var btn = h('button', { type: 'button', class: 'grid-preset-chip', title: item.label + '（' + item.height + ' px）', text: item.label });
      btn.addEventListener('click', function () {
        App.update(function (st) { return State.updateSignSettings(st, { rowHeight: item.height }); });
      });
      heightPresets.appendChild(btn);
      return { btn: btn, height: item.height };
    });
    function syncHeightPresets() {
      heightPresetButtons.forEach(function (entry) {
        var active = App.state.rowHeight === entry.height;
        entry.btn.classList.toggle('active', active);
        entry.btn.setAttribute('aria-pressed', String(active));
      });
    }
    syncHeightPresets();
    syncFns.push(syncHeightPresets);
    dimensions.appendChild(h('div', { class: 'field size-field row-height-field' }, [
      h('div', { class: 'size-heading' }, [
        h('label', { for: rowHeightId, text: '行高（1格=256px）' }),
        h('div', { class: 'size-number' }, [rowHeightInput, h('span', { 'aria-hidden': 'true', text: 'px' })]),
      ]),
      heightPresets,
    ]));

    dimensions.appendChild(field('宽度模式', segGroup([
      { value: 'fixed', label: '固定' },
      { value: 'dynamic', label: '动态' },
    ], function () { return App.state.widthMode; }, function (v) {
      App.update(function (st) { return State.updateSignSettings(st, { widthMode: v }); });
    })));

    var widthSlider = h('input', { type: 'range', class: 'width-units-slider', min: '1', max: '15', step: '1',
      'aria-label': '标识牌宽度（按格调整）' });
    widthSlider.addEventListener('input', function () {
      App.update(function (state) { return State.setSignWidthUnits(state, widthSlider.valueAsNumber); },
        'sign-width-slider', { continuous: true });
    });
    widthSlider.addEventListener('change', App.breakHistoryGroup);
    widthSlider.addEventListener('blur', App.breakHistoryGroup);
    var widthId = 'panel-field-' + (++fieldId);
    var widthInput = numberInput({ id: widthId, class: 'sign-width-input', min: '32', max: '32768', step: '1',
      'aria-label': '标识牌宽度（像素）' }, function (v) {
      App.update(function (st) {
        return State.updateSignSettings(st, { width: Math.round(Core.clamp(v, 32, 32768)) });
      });
      widthInput.value = App.state.width;
    });
    widthInput.addEventListener('blur', function () { widthInput.value = App.state.width; });
    var gridValue = h('output', { class: 'size-range-value' });
    var widthControls = h('div', { class: 'field size-field' }, [
      h('div', { class: 'size-heading' }, [
        h('label', { for: widthId, text: '标识牌宽度' }),
        h('div', { class: 'size-number' }, [widthInput, h('span', { 'aria-hidden': 'true', text: 'px' })]),
      ]),
      widthSlider,
      h('div', { class: 'size-range-labels' }, [
        h('span', { text: '1 格' }), gridValue, h('span', { text: '15 格' }),
      ]),
    ]);
    function syncWidth() {
      var state = App.state;
      var grids = State.signWidthUnits(state);
      widthControls.hidden = state.widthMode !== 'fixed';
      widthSlider.value = Math.round(state.width / Core.SIGN_GRID_SIZE);
      widthSlider.setAttribute('aria-valuetext', (grids ? grids + ' 格，' : '自定义，') + state.width + ' 像素');
      gridValue.textContent = grids ? grids + ' 格' : '自定义';
      if (document.activeElement !== widthInput) widthInput.value = state.width;
    }
    syncWidth();
    syncFns.push(syncWidth);
    dimensions.appendChild(widthControls);

    var dynamicHint = h('div', { class: 'hint-text', text: '' });
    syncFns.push(function () {
      dynamicHint.style.display = App.state.widthMode === 'dynamic' ? '' : 'none';
      dynamicHint.textContent = '当前动态宽度：' + (App.layout ? App.layout.width : '–') + ' px（由最宽行决定）';
    });
    dynamicHint.style.display = s.widthMode === 'dynamic' ? '' : 'none';
    dimensions.appendChild(dynamicHint);

    var moreDimensions = h('details', { class: 'panel-advanced' }, [
      h('summary', { text: '更多尺寸选项' }),
      h('div', { class: 'panel-advanced-body' }, [
        checkbox('锁定宽高比', function () { return App.state.aspectLocked; }, function (v) {
          App.update(function (st) { return State.updateSignSettings(st, { aspectLocked: v }); });
        }),
      ]),
    ]);
    if (s.aspectLocked) moreDimensions.open = true;
    dimensions.appendChild(moreDimensions);

    function buildCityPaletteSelect(ariaLabel) {
      var select = h('select', { class: 'guidance-city-select', 'aria-label': ariaLabel || '城市配色' });
      function syncSelect() {
        if (global.SignColorPicker?.syncPaletteSelect) {
          global.SignColorPicker.syncPaletteSelect(select, App.prefs.paletteCity);
        }
      }
      select.addEventListener('change', function () {
        setPaletteCity(select.value);
      });
      syncSelect();
      syncFns.push(syncSelect);
      paletteCityFns.push(syncSelect);
      return select;
    }

    var bgColor = buildColorPicker({
      value: s.backgroundColor,
      scope: '标识牌背景色',
      getValue: function () { return App.state.backgroundColor; },
      onChange: function (v) {
        App.update(function (st) {
          return State.updateSignSettings(st, { backgroundColor: v || '#FFFFFF' });
        });
      },
    });
    var colors = panelSection('牌面颜色', 'colors', 'edit');
    colors.appendChild(field('标识牌背景色', bgColor));
    colors.appendChild(field('城市线路配色', buildCityPaletteSelect('城市线路配色')));
    var appearance = panelSection('行背景与灰框', 'appearance', 'appearance');
    var appearanceTitle = appearance.firstElementChild;
    var rowBgSettings = buildRowBackgroundSettings();
    appearance.appendChild(rowBgSettings);
    function syncAppearanceTitle() {
      appearanceTitle.textContent = rowBgSettings.hidden ? '牌面灰框' : '行背景与灰框';
    }
    syncAppearanceTitle();
    syncFns.push(syncAppearanceTitle);

    var frameWidthInput = numberInput({ class: 'frame-width-input', min: '0', max: '512', step: '1' }, function (v) {
      App.update(function (st) {
        return State.updateSignSettings(st, { frameWidth: Math.round(Core.clamp(v, 0, 512)) });
      });
    });
    frameWidthInput.value = s.frameWidth;
    bindSync(frameWidthInput, function () { return App.state.frameWidth; });
    appearance.appendChild(field('牌面边框（灰框）宽度（px）', frameWidthInput,
      '外缘与行间分割线使用相同宽度；0 为不显示'));
    appearance.appendChild(field('边框（灰框）颜色', buildColorPicker({
      value: s.frameColor,
      scope: '灰框颜色',
      getValue: function () { return App.state.frameColor; },
      onChange: function (v) {
        App.update(function (st) { return State.updateSignSettings(st, { frameColor: v }); });
      },
    }), '作用于每行灰框，宽度为 0 时隐藏'));

    return h('div', {}, [dimensions, colors, appearance]);
  }

  function buildProjectPanel(preview) {
    const presets = panelSection('本项目预设', 'project-presets', 'project');
    const save = SignUI.presetSaveButton(() => Presets.promptSave(), {
      id: 'guidance-save-project-preset', class: 'btn btn-primary', text: '存整牌为预设',
    });
    const presetList = h('div', { id: 'guidance-project-preset-list', class: 'guidance-project-preset-list' });
    let displayed;
    function syncPresets() {
      if (displayed === App.state.presets) return;
      displayed = App.state.presets;
      const buttons = Presets.list().map(preset => {
        const button = h('button', { type: 'button', class: 'btn', title: preset.name, 'data-project-preset': preset.id,
          'aria-pressed': String(App.presetPreviewId === preset.id) }, [
          h('span', { text: preset.name }), h('small', { text: presetKind(preset) }),
        ]);
        button.addEventListener('click', () => openPresetPreview(preset.id));
        return button;
      });
      if (!buttons.length) buttons.push(h('p', { class: 'hint-text', text: '本项目还没有预设。' }));
      presetList.replaceChildren(...buttons);
    }
    if (preview) presets.appendChild(preview);
    presets.append(save, presetList);
    syncPresets();
    syncFns.push(syncPresets);

    var files = panelSection('项目文件', 'project-files', 'project');
    var download = h('button', { class: 'btn', id: 'guidance-export-project', text: '导出项目 JSON' });
    var upload = h('button', { class: 'btn', id: 'guidance-import-project', text: '导入 JSON 为新项目' });
    download.addEventListener('click', function () { App.exportProject(); });
    upload.addEventListener('click', function () { document.getElementById('guidance-project-file').click(); });
    files.append(download, upload);

    var preferences = panelSection('编辑偏好', 'editor-preferences', 'project');
    var prefCitySelect = h('select', { class: 'guidance-city-select', 'aria-label': '自动配色城市' });
    function syncPrefCity() {
      if (global.SignColorPicker?.syncPaletteSelect) {
        global.SignColorPicker.syncPaletteSelect(prefCitySelect, App.prefs.paletteCity);
      }
    }
    prefCitySelect.addEventListener('change', function () { setPaletteCity(prefCitySelect.value); });
    syncPrefCity();
    syncFns.push(syncPrefCity);
    paletteCityFns.push(syncPrefCity);
    preferences.appendChild(field('默认城市配色', prefCitySelect));
    preferences.appendChild(checkbox('输入线路号自动匹配线路色', function () { return App.prefs.autoLineColor; }, function (v) {
      setAutoLineColor(v);
    }));
    preferences.appendChild(h('div', {
      class: 'hint-text',
      text: '开启后输入线路号会自动填充当前城市的线路色。',
    }));

    var actions = panelSection('项目操作', 'project-actions', 'project');
    var clear = h('button', { class: 'btn', text: '清空标识牌', 'data-control-icon': 'clear' });
    actions.append(clear);
    clear.addEventListener('click', function () {
      SignUI.confirmDialog('确定要清空所有行和元素吗？', '清空标识牌', '清空', 'clear').then(function (ok) {
        if (!ok) return;
        App.update(State.clearSign);
        if (App.presetPreviewId) App.previewPreset(null);
        else App.select(null);
        propertyTabs.show('edit');
        SignUI.toast('标识牌已清空', 'success');
      });
    });

    return h('div', {}, [presets, files, preferences, actions]);
  }

  function bindImageExport() {
    var png = document.getElementById('guidance-export-png');
    var copyPng = document.getElementById('guidance-copy-png');
    var svg = document.getElementById('guidance-export-svg');
    var scale = document.getElementById('guidance-png-scale');
    if (global.SignExporters?.bindScalePreference) SignExporters.bindScalePreference(scale);
    function exportName() { return App.projects && App.projects.current && App.projects.current.name || '导向标识'; }
    var actions = [
      [png, () => SignExporters.exportPNGFile(App.state, App.measure, Number(scale.value), exportName()), '正在导出…'],
      [svg, () => SignExporters.exportSVGFile(App.state, App.measure, exportName()), '正在导出…'],
    ];
    actions.forEach(function ([button, run, busyText]) {
      button.addEventListener('click', async function () {
        if (!App.measure || button.disabled) return;
        var label = button.textContent;
        button.disabled = true;
        button.textContent = busyText;
        try { await run(); }
        finally { button.disabled = false; button.textContent = label; }
      });
    });
    if (copyPng) {
      copyPng.addEventListener('click', async function () {
        if (!App.measure || copyPng.disabled) return;
        copyPng.disabled = true;
        copyPng.setAttribute('aria-busy', 'true');
        try { await SignExporters.copyPNGFile(App.state, App.measure, Number(scale.value)); }
        finally { copyPng.disabled = false; copyPng.removeAttribute('aria-busy'); }
      });
    }
    global.ImageUploadDialog.addButton(svg, function () {
      return SignExporters.createImage(App.state, App.measure).then(function (result) { return result.image; });
    });
  }

  // ─── 元素属性面板 ──────────────────────────────────────────

  function patchProps(elementId, patch) {
    var keys = Object.keys(patch);
    var key = keys.length === 1 && ['textZh', 'textEn', 'text', 'code'].indexOf(keys[0]) !== -1
      ? elementId + ':' + keys[0] : null;
    App.update(function (st) { return State.updateElementProps(st, elementId, patch); }, key);
  }

  /** 行选择用 id 跟踪；所有回调重新查当前状态，避免不可变更新后的过期快照。 */
  function buildRowBackgroundSettings() {
    if (!App.state.rows.some(function (row) { return row.id === rowBackgroundId; })) {
      rowBackgroundId = App.state.rows[0].id;
    }
    function liveRow() {
      return App.state.rows.filter(function (row) { return row.id === rowBackgroundId; })[0];
    }
    function effectiveColor() {
      return liveRow().backgroundColor || App.state.backgroundColor;
    }
    var root = h('div', { class: 'row-background-settings' });
    var select = h('select', { class: 'row-bg-select' });
    App.state.rows.forEach(function (row, i) {
      select.appendChild(h('option', { value: row.id, text: '第 ' + (i + 1) + ' 行' }));
    });
    select.value = rowBackgroundId;
    select.addEventListener('change', function () {
      rowBackgroundId = select.value;
      syncNow();
    });
    root.appendChild(field('单独设置行背景色', select));
    root.appendChild(field('当前行背景色', buildColorPicker({
      value: effectiveColor(), scope: '当前行背景色', getValue: effectiveColor,
      onChange: function (v) {
        App.update(function (st) { return State.updateRowSettings(st, rowBackgroundId, { backgroundColor: v }); });
      },
    })));
    var status = h('div', { class: 'hint-text' });
    var reset = h('button', { class: 'btn row-bg-reset', text: '恢复标识牌背景色' });
    reset.addEventListener('click', function () {
      App.update(function (st) { return State.updateRowSettings(st, rowBackgroundId, { backgroundColor: null }); });
    });
    root.appendChild(status);
    root.appendChild(reset);
    function paint() {
      var ownColor = !!liveRow().backgroundColor;
      root.hidden = App.state.rows.length === 1 && !ownColor;
      select.value = rowBackgroundId;
      status.textContent = ownColor ? '此行已单独设色；元素背景可覆盖它。' : '此行沿用标识牌背景色。';
      reset.disabled = !ownColor;
    }
    paint();
    syncFns.push(paint);
    return root;
  }

  function buildBatchPanel() {
    var root = h('div', { class: 'batch-properties' });
    root.appendChild(h('div', { class: 'element-type-label', text: '已选择 ' + App.selectedIds().length + ' 个元素' }));
    var layout = panelSection('批量排版', 'layout', 'edit');
    [
      { key: 'elementAlign', label: '元素对齐', values: ['left', 'center', 'right'] },
      { key: 'align', label: '文字对齐', values: ['left', 'center', 'right'] },
      { key: 'contentAlign', label: '内容对齐', values: ['left', 'right'] },
    ].forEach(function (item) {
      var control = alignmentButtons(item.values.map(function (value) {
        if (item.key === 'elementAlign') return { value: value, label: value === 'center' ? '居中' : value === 'left' ? '贴左' : '贴右' };
        return { value: value, label: value === 'center' ? '居中' : value === 'left' ? '左对齐' : '右对齐' };
      }), function () { return App.alignmentValue(item.key); }, function (value) { App.setAlignment(item.key, value); }, item.label, item.key);
      var row = field(item.label, control);
      function sync() {
        var free = global.SignInteract && global.SignInteract.isFreeMovementEnabled && global.SignInteract.isFreeMovementEnabled();
        row.hidden = !App.alignmentTargets(item.key).length || (item.key === 'elementAlign' && free);
      }
      sync(); syncFns.push(sync); layout.appendChild(row);
    });
    if (App.alignmentTargets('align').length) {
      var batchBold = boldButton(function () {
        var targets = App.alignmentTargets('align');
        return targets.length > 0 && targets.every(function (id) {
          return !!State.findElement(App.state, id)?.element.props.bold;
        });
      }, function (nextBold) {
        var targets = App.alignmentTargets('align');
        if (targets.length) App.update(function (st) { return State.updateElementsProps(st, targets, { bold: nextBold }); });
      });
      layout.appendChild(field('文字样式', h('div', { class: 'text-formatting' }, [batchBold])));
    }
    if (App.paddingIds().length) {
      var grid = h('div', { class: 'batch-padding-grid' });
      ['left', 'right'].forEach(function (side) {
        var label = side === 'left' ? '左' : '右';
        var input = numberInput({ min: '0', max: '8', step: '0.05', placeholder: '不同', 'aria-label': label + '内边距' },
          function (v) { App.setPadding(side, Core.clamp(v, 0, 8)); });
        input.value = App.paddingValue(side) === null ? '' : App.paddingValue(side);
        bindSync(input, function () { var v = App.paddingValue(side); return v === null ? '' : v; });
        var trigger = h('button', { type: 'button', class: 'padding-trigger', 'aria-label': '拖动调整' + label + '内边距',
          title: label + '内边距（左右拖动，每档0.05；点击输入）' }, [UI.paddingIcon(side)]);
        UI.bindPaddingScrub(trigger, side, function () { return App.selection.elementId; });
        trigger.addEventListener('click', function () { input.focus(); input.select(); });
        grid.appendChild(h('div', { 'data-padding': side }, [h('div', { class: 'hint-text', text: label }),
          h('div', { class: 'panel-padding-value' }, [trigger, input])]));
      });
      layout.appendChild(field('左右内边距（行高比例）', grid));
    }
    if (layout.children.length > 1) root.appendChild(layout);
    var colors = panelSection('元素颜色', 'colors', 'edit');
    colors.appendChild(field('元素背景色', buildColorPicker({
      value: App.backgroundColorValue(), scope: '元素背景色', nullable: true,
      getValue: App.backgroundColorValue,
      isMixed: function () { return App.backgroundColorValue() === undefined; },
      onChange: App.setBackgroundColor,
    })));
    root.appendChild(colors);
    var del = h('button', { class: 'btn', text: '删除选中元素', 'data-control-icon': 'delete', 'data-property-tab': 'edit' });
    del.addEventListener('click', App.deleteSelection);
    root.appendChild(del);
    return root;
  }

  function buildElementPanel() {
    var found = State.findElement(App.state, App.selection.elementId);
    if (!found) return h('div', { class: 'hint-text', text: '元素不存在' });
    var el = found.element;

    // 状态是不可变更新：每次 patch 后 el 都会变成过期快照。
    // 回调与值同步必须经 live() 重查当前元素，否则编辑会互相回滚。
    var live = function () {
      var cur = State.findElement(App.state, el.id);
      return cur ? cur.element : el;
    };

    var root = h('div', { class: 'element-properties' });
    root.appendChild(h('div', { class: 'element-type-label', text: TYPE_NAMES[el.type] }));
    var content = panelSection('内容', 'content', 'edit');
    var layout = panelSection('排版', 'layout', 'edit');
    var colors = panelSection('元素颜色', 'colors', 'edit');
    var fields = h('div');

    switch (el.type) {
      case 'arrow': buildArrowFields(fields, el, live); break;
      case 'bilingual-text': buildBilingualFields(fields, el, live); break;
      case 'small-bilingual-text': buildBilingualFields(fields, el, live); break;
      case 'big-number': buildBigNumberFields(fields, el, live); break;
      case 'number-line': buildNumberLineFields(fields, el, live); break;
      case 'text-line': buildTextLineFields(fields, el, live); break;
      case 'entrance':
      case 'exit': buildCodeFields(fields, el, live); break;
      case 'space': buildSpaceFields(fields, el, live); break;
      case 'divider': buildDividerFields(fields, el, live); break;
      case 'icon': buildIconFields(fields, el, live); break;
    }
    Array.prototype.slice.call(fields.children).forEach(function (node) {
      if (node.classList.contains('color-field')) colors.appendChild(node);
      else if (!node.matches('.arrow-direction') && node.querySelector('.seg-group, .format-btn, .alignment-buttons, input[type="range"]')) layout.appendChild(node);
      else content.appendChild(node);
    });

    var elementAlignField = field('元素对齐', alignmentButtons([
      { value: 'left', label: '贴左' },
      { value: 'center', label: '居中' },
      { value: 'right', label: '贴右' },
    ], function () {
      return live().props.elementAlign || 'left';
    }, function (v) {
      App.setAlignment('elementAlign', v);
    }, '元素对齐', 'elementAlign'));
    function syncLayoutVisibility() {
      var hasVisible = false;
      for (var i = 1; i < layout.children.length; i++) {
        if (!layout.children[i].hidden) { hasVisible = true; break; }
      }
      layout.hidden = !hasVisible;
    }
    function syncElementAlignField() {
      var free = global.SignInteract && global.SignInteract.isFreeMovementEnabled && global.SignInteract.isFreeMovementEnabled();
      elementAlignField.hidden = App.state.widthMode !== 'fixed' || free;
      syncLayoutVisibility();
    }
    layout.insertBefore(elementAlignField, layout.children[1] || null);

    colors.appendChild(buildBackgroundPicker(el, live));
    if (el.type !== 'space') {
      var paddingAdvanced = h('details', { class: 'panel-advanced guidance-padding-advanced' }, [
        h('summary', { text: '高级排版（内边距）' }),
        h('div', { class: 'panel-advanced-body' }, [buildPaddingEditor(el, live)]),
      ]);
      if (el.props.paddingAuto === false) paddingAdvanced.open = true;
      layout.appendChild(paddingAdvanced);
    }
    syncElementAlignField();
    syncFns.push(syncElementAlignField);
    [content, colors, layout].forEach(function (section) {
      if (section.children.length > 1) root.appendChild(section);
    });

    var del = h('button', { class: 'btn', text: '删除元素', 'data-control-icon': 'delete', 'data-property-tab': 'edit' });
    del.addEventListener('click', function () {
      App.update(function (st) { return State.deleteElement(st, el.id); });
      App.select(null);
      SignUI.toast('元素已删除', 'success');
    });
    root.appendChild(del);
    return root;
  }

  function buildArrowFields(root, el, live) {
    var direction = field('方向', segGroup([
      { value: 'left', label: '←', title: '向左' },
      { value: 'left-up', label: '↖', title: '向左上' },
      { value: 'up', label: '↑', title: '向上' },
      { value: 'right-up', label: '↗', title: '向右上' },
      { value: 'right', label: '→', title: '向右' },
      { value: 'right-down', label: '↘', title: '向右下' },
      { value: 'down', label: '↓', title: '向下' },
      { value: 'left-down', label: '↙', title: '向左下' },
    ], function () { return live().props.direction; }, function (v) {
      patchProps(el.id, { direction: v });
    }));
    direction.classList.add('arrow-direction');
    root.appendChild(direction);

    var range = h('input', { type: 'range', min: '0.1', max: '0.5', step: '0.05' });
    var pct = h('span', { class: 'hint-text' });
    range.value = el.props.thicknessRatio;
    range.addEventListener('input', function () {
      pct.textContent = Math.round(range.value * 100) + '%';
      patchProps(el.id, { thicknessRatio: parseFloat(range.value) });
    });
    pct.textContent = Math.round(el.props.thicknessRatio * 100) + '%';
    root.appendChild(field('粗细比例', h('div', {}, [range, pct])));

    root.appendChild(field('箭头颜色', buildColorPicker({
      value: el.props.color,
      scope: '箭头颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function buildBilingualFields(root, el, live) {
    var zh = textInput({ value: el.props.textZh, placeholder: '中文文本' }, function (v) {
      patchProps(el.id, { textZh: v });
    });
    bindSync(zh, function () { return live().props.textZh; });
    root.appendChild(field('中文文本', zh));

    var en = textInput({ value: el.props.textEn, placeholder: 'English text' }, function (v) {
      patchProps(el.id, { textEn: v });
    });
    bindSync(en, function () { return live().props.textEn; });
    var enControl = en;
    if (global.SignPinyin) {
      var pinyinBtn = h('button', { type: 'button', class: 'btn pinyin-btn', title: '根据中文自动生成拼音/英文', text: '拼音' });
      pinyinBtn.addEventListener('click', function () {
        var generated = global.SignPinyin.toEnglish(live().props.textZh);
        if (!generated) { SignUI.toast('请先填写中文文本', 'warning'); return; }
        patchProps(el.id, { textEn: generated });
        en.value = generated;
      });
      enControl = h('div', { class: 'input-with-action' }, [en, pinyinBtn]);
    }
    root.appendChild(field('英文文本', enControl));

    var alignTools = alignmentButtons([
      { value: 'left', label: '左对齐' },
      { value: 'center', label: '居中' },
      { value: 'right', label: '右对齐' },
    ], function () { return live().props.align; }, function (v) {
      patchProps(el.id, { align: v });
    }, '文字对齐', 'align');

    var bold = boldButton(function () { return live().props.bold; }, function (v) {
      patchProps(el.id, { bold: v });
    });
    root.appendChild(field('文字样式与对齐', h('div', { class: 'text-formatting' }, [bold, alignTools])));

    root.appendChild(field('文字颜色', buildColorPicker({
      value: el.props.color,
      scope: '文字颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function buildBigNumberFields(root, el, live) {
    var t = textInput({ value: el.props.text, placeholder: '文本，如 16 / 1/2/3/4 / 16号线' }, function (v) {
      patchProps(el.id, { text: v });
    });
    bindSync(t, function () { return live().props.text; });
    root.appendChild(field('内容', t));
    root.appendChild(field('文字颜色', buildColorPicker({
      value: el.props.color,
      scope: '文字颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function contentAlignGroup(el, live) {
    return field('内容对齐', alignmentButtons([
      { value: 'left', label: '左对齐' },
      { value: 'right', label: '右对齐' },
    ], function () { return live().props.align; }, function (v) {
      patchProps(el.id, { align: v });
    }, '内容对齐', 'align'));
  }

  function buildNumberLineFields(root, el, live) {
    var editor = h('div', { class: 'lines-editor' });

    /** 始终读当前状态的 lines（el 是建面板时的过期快照） */
    function lines() { return live().props.lines; }

    function updateLine(index, patch) {
      var next = lines().map(function (l, i) {
        return i === index ? Object.assign({}, l, patch) : l;
      });
      patchProps(el.id, { lines: next });
    }

    function rebuildEntries() {
      editor.innerHTML = '';
      lines().forEach(function (line, idx) {
        var numInput = textInput({ value: line.number, maxlength: '2', class: 'le-number', placeholder: '号' }, function (v) {
          var digits = v.replace(/\D/g, '').slice(0, 2);
          var patch = { number: digits };
          // 开关开启且命中当前城市线路表时预填线路色（仍可手动改）
          var hit = App.prefs.autoLineColor && digits && Core.lineColorFor(digits, App.prefs.paletteCity);
          if (hit) patch.color = hit.bg;
          updateLine(idx, patch);
        });
        var numberId = 'panel-line-' + (++fieldId);
        numInput.id = numberId;
        // 失焦时回显规范化后的数字（过滤非法字符后）
        numInput.addEventListener('blur', function () {
          var cur = lines()[idx];
          numInput.value = cur ? cur.number : '';
        });
        var removeBtn = h('button', { class: 'le-remove', 'data-control-icon': 'delete', 'aria-label': '移除此线路', title: '移除此线路' });
        removeBtn.addEventListener('click', function () {
          patchProps(el.id, {
            lines: lines().filter(function (_, i) { return i !== idx; }),
          });
        });
        editor.appendChild(h('div', { class: 'line-entry' }, [
          h('label', { class: 'le-label', for: numberId, text: '第 ' + (idx + 1) + ' 条线路 · 线路号' }),
          numInput, removeBtn,
          field('线路色条颜色', buildColorPicker({
            value: line.color,
            scope: '第' + (idx + 1) + '条线路色条颜色',
            mini: true,
            getValue: function () { var cur = lines()[idx]; return cur ? cur.color : null; },
            onChange: function (v) { updateLine(idx, { color: v }); },
          })),
        ]));
      });
      var add = h('button', { class: 'le-add', text: '＋ 添加线路' });
      add.addEventListener('click', function () {
        patchProps(el.id, {
          lines: lines().concat([{ number: '', color: '#424A52' }]),
        });
      });
      editor.appendChild(add);
    }
    rebuildEntries();

    root.appendChild(field('线路列表（1–2 位数字）', editor));
    root.appendChild(contentAlignGroup(el, live));
    // 右对齐仅渲染第 1 条线路：禁用「添加线路」，多余线路保留（切回左对齐恢复显示）
    var rightOnlyHint = h('div', { class: 'hint-text', text: '右对齐仅渲染第 1 条线路；多余线路会保留，切回左对齐后恢复显示。' });
    function paintRightOnly() {
      var right = live().props.align === 'right';
      var add = editor.querySelector('.le-add');
      if (add) add.disabled = right;
      rightOnlyHint.style.display = right ? '' : 'none';
    }
    syncFns.push(paintRightOnly);
    paintRightOnly();
    root.appendChild(rightOnlyHint);
    root.appendChild(field('文字颜色', buildColorPicker({
      value: el.props.textColor,
      scope: '文字颜色',
      getValue: function () { return live().props.textColor; },
      onChange: function (v) { patchProps(el.id, { textColor: v }); },
    })));
  }

  function buildTextLineFields(root, el, live) {
    var sinkBlock = h('div', { class: 'field-switch-block' }, [
      checkbox('线路名下沉', function () { return live().props.nameSink; }, function (v) {
        patchProps(el.id, { nameSink: v });
      }),
      h('div', { class: 'hint-text', text: '开启后线路名向色条靠拢，适合「环线」等短名。' }),
    ]);
    root.appendChild(sinkBlock);

    var t = textInput({ value: el.props.text, placeholder: '如：环 / 机场联络线' }, function (v) {
      patchProps(el.id, { text: v });
    });
    bindSync(t, function () { return live().props.text; });
    root.appendChild(field('中文线路名', t));

    var en = textInput({ value: el.props.textEn, placeholder: '如：Loop Line' }, function (v) {
      patchProps(el.id, { textEn: v });
    });
    bindSync(en, function () { return live().props.textEn; });
    var enControl = en;
    if (global.SignPinyin) {
      var pinyinBtn = h('button', { type: 'button', class: 'btn pinyin-btn', title: '根据中文线路名自动生成拼音/英文', text: '拼音' });
      pinyinBtn.addEventListener('click', function () {
        var source = live().props.text;
        var generated = global.SignPinyin.toEnglish(source === '环' ? '环线' : source);
        if (!generated) { SignUI.toast('请先填写中文线路名', 'warning'); return; }
        patchProps(el.id, { textEn: generated });
        en.value = generated;
      });
      enControl = h('div', { class: 'input-with-action' }, [en, pinyinBtn]);
    }
    root.appendChild(field('英文名称', enControl));

    root.appendChild(contentAlignGroup(el, live));

    root.appendChild(field('线路色条颜色', buildColorPicker({
      value: el.props.blockColor,
      scope: '线路色条颜色',
      getValue: function () { return live().props.blockColor; },
      onChange: function (v) { patchProps(el.id, { blockColor: v }); },
    })));
    root.appendChild(field('文字颜色', buildColorPicker({
      value: el.props.textColor,
      scope: '文字颜色',
      getValue: function () { return live().props.textColor; },
      onChange: function (v) { patchProps(el.id, { textColor: v }); },
    })));
  }

  function buildCodeFields(root, el, live) {
    var c = textInput({ value: el.props.code, placeholder: '编号，如 1 / C / 1,5-22' }, function (v) {
      patchProps(el.id, { code: v });
    });
    bindSync(c, function () { return live().props.code; });
    root.appendChild(field('编号', c));
    if (el.type === 'exit') {
      root.appendChild(contentAlignGroup(el, live));
    }
    root.appendChild(field('文字颜色', buildColorPicker({
      value: el.props.color,
      scope: '文字颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function buildSpaceFields(root, el, live) {
    var w = numberInput({ min: '0.1', max: '8', step: '0.1' }, function (v) {
      patchProps(el.id, { widthRatio: Core.clamp(v, 0.1, 8) });
    });
    w.value = el.props.widthRatio;
    bindSync(w, function () { return live().props.widthRatio; });
    root.appendChild(field('宽度（× 行高的倍数）', w));
    // 背景色由通用分发器统一追加（buildElementPanel 末尾）
  }

  function buildDividerFields(root, el, live) {
    var thick = h('input', { type: 'range', min: '0.01', max: '0.2', step: '0.01' });
    var thickVal = h('span', { class: 'hint-text' });
    thick.value = el.props.thicknessRatio;
    thickVal.textContent = Math.round(el.props.thicknessRatio * 100) + '%';
    thick.addEventListener('input', function () {
      thickVal.textContent = Math.round(thick.value * 100) + '%';
      patchProps(el.id, { thicknessRatio: parseFloat(thick.value) });
    });
    root.appendChild(field('线条粗细', h('div', {}, [thick, thickVal])));

    var heightRange = h('input', { type: 'range', min: '0.2', max: '1', step: '0.04' });
    var heightVal = h('span', { class: 'hint-text' });
    heightRange.value = el.props.heightRatio;
    heightVal.textContent = Math.round(el.props.heightRatio * 100) + '%';
    heightRange.addEventListener('input', function () {
      heightVal.textContent = Math.round(heightRange.value * 100) + '%';
      patchProps(el.id, { heightRatio: parseFloat(heightRange.value) });
    });
    root.appendChild(field('线条高度', h('div', {}, [heightRange, heightVal])));

    root.appendChild(field('线条颜色', buildColorPicker({
      value: el.props.color,
      scope: '线条颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function sanitizeUploadedSvg(svgText) {
    return String(svgText || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }

  function readCustomIconFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('未选择文件')); return; }
      if (file.size > 260 * 1024) { reject(new Error('图标文件不能超过 260 KB')); return; }
      var isSvg = /\.svg$/i.test(file.name) || file.type === 'image/svg+xml';
      var isRaster = /^image\/(png|webp|jpeg)$/.test(file.type) || /\.(png|webp|jpe?g)$/i.test(file.name);
      if (!isSvg && !isRaster) { reject(new Error('仅支持 PNG、WebP、JPEG 或 SVG 图标')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('无法读取图标文件')); };
      if (isSvg) {
        reader.onload = function () {
          try {
            var cleaned = sanitizeUploadedSvg(reader.result);
            var bytes = new TextEncoder().encode(cleaned);
            var bin = '';
            for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            var dataUrl = 'data:image/svg+xml;base64,' + btoa(bin);
            if (dataUrl.length > 360000) { reject(new Error('SVG 编码后过大，请精简后再上传')); return; }
            resolve(dataUrl);
          } catch (_) { reject(new Error('SVG 图标解析失败')); }
        };
        reader.readAsText(file);
      } else {
        reader.onload = function () {
          var result = String(reader.result || '');
          if (result.length > 360000) { reject(new Error('图标编码后超过体积限制')); return; }
          resolve(result);
        };
        reader.readAsDataURL(file);
      }
    });
  }

  var iconGridTemplates = {};

  function getIconGridTemplate(curCat) {
    if (iconGridTemplates[curCat]) return iconGridTemplates[curCat];
    var lib = global.SignIcons;
    var tpl = h('div', { class: 'icon-grid' });
    Object.keys(lib.ALL).forEach(function (id) {
      var icon = global.SignDirections.iconForIdentifier(id);
      if (icon.cat !== curCat) return;
      var svg = document.createElementNS(Core.SVG_NS, 'svg');
      svg.setAttribute('viewBox', icon.vb);
      svg.innerHTML = icon.body.replace(/fill="(?:#000(?:000)?|black)"/gi, 'fill="currentColor"');
      var b = h('button', { type: 'button', class: 'icon-pick', 'data-icon-id': id, title: icon.name, 'aria-label': icon.name }, [
        h('div', { class: 'icon-thumb' }, [svg]),
      ]);
      tpl.appendChild(b);
    });
    iconGridTemplates[curCat] = tpl;
    return tpl;
  }

  /**
   * 图标选择器：按当前元素图标的分类展示缩略图网格
   * （方向图标元素显示 12 向箭头，服务图标元素显示服务设施）+ 颜色 + 自定义上传。
   */
  function buildIconFields(root, el, live) {
    var lib = global.SignIcons;
    var curCat = lib.get(live().props.icon).cat;
    var grid = getIconGridTemplate(curCat).cloneNode(true);
    var btns = Array.prototype.map.call(grid.children, function (b) {
      return { b: b, id: b.dataset.iconId };
    });
    grid.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.icon-pick[data-icon-id]') : null;
      if (btn) patchProps(el.id, { icon: btn.dataset.iconId, customImage: null, customName: '' });
    });
    var fileInput = h('input', { type: 'file', accept: '.png,.webp,.jpg,.jpeg,.svg,image/png,image/webp,image/jpeg,image/svg+xml', hidden: true });
    var uploadBtn = h('button', { type: 'button', class: 'btn', text: '上传自定义图标 / 徽标' });
    var clearCustomBtn = h('button', { type: 'button', class: 'btn', text: '恢复内置图标' });
    var customStatus = h('div', { class: 'hint-text' });
    uploadBtn.addEventListener('click', function () { fileInput.click(); });
    clearCustomBtn.addEventListener('click', function () {
      patchProps(el.id, { customImage: null, customName: '' });
      SignUI.toast('已恢复使用内置图标', 'information');
    });
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      readCustomIconFile(file).then(function (dataUrl) {
        patchProps(el.id, { customImage: dataUrl, customName: file.name.slice(0, 80) });
        SignUI.toast('已应用自定义图标「' + file.name + '」', 'success');
      }).catch(function (err) {
        SignUI.toast(err.message || '图标上传失败', 'error');
      });
    });
    var scaleRange = h('input', { type: 'range', min: '0.4', max: '1', step: '0.05' });
    var scaleVal = h('span', { class: 'hint-text' });
    scaleRange.addEventListener('input', function () {
      scaleVal.textContent = Math.round(scaleRange.value * 100) + '%';
      patchProps(el.id, { scaleRatio: parseFloat(scaleRange.value) });
    });
    var scaleWrap = field('自定义图标比例', h('div', {}, [scaleRange, scaleVal]));
    function paint() {
      var curProps = live().props;
      var cur = curProps.icon;
      var hasCustom = !!curProps.customImage;
      btns.forEach(function (x) {
        var active = !hasCustom && x.id === cur;
        x.b.classList.toggle('active', active);
        x.b.setAttribute('aria-pressed', String(active));
      });
      clearCustomBtn.hidden = !hasCustom;
      scaleWrap.hidden = !hasCustom;
      customStatus.hidden = !hasCustom;
      customStatus.textContent = hasCustom ? ('当前自定义图标：' + (curProps.customName || '已上传图片')) : '';
      var ratio = curProps.scaleRatio || 1;
      scaleRange.value = ratio;
      scaleVal.textContent = Math.round(ratio * 100) + '%';
    }
    syncFns.push(paint);
    paint();
    root.appendChild(grid);
    if (curCat === 'service') {
      root.appendChild(field('自定义图标 / 徽标', h('div', { class: 'custom-icon-controls' }, [
        fileInput,
        h('div', { class: 'btn-row' }, [uploadBtn, clearCustomBtn]),
        customStatus,
      ])));
      root.appendChild(scaleWrap);
      root.appendChild(field('旋转', segGroup([
        { value: 0, label: '0°', title: '不旋转' },
        { value: -90, label: '↺ 90°', title: '逆时针 90°' },
        { value: 90, label: '↻ 90°', title: '顺时针 90°' },
        { value: 180, label: '180°', title: '旋转 180°' },
      ], function () { return live().props.rotation; }, function (v) {
        patchProps(el.id, { rotation: Number(v) });
      })));
    }
    root.appendChild(field('图标颜色', buildColorPicker({
      value: el.props.color,
      scope: '图标颜色',
      getValue: function () { return live().props.color; },
      onChange: function (v) { patchProps(el.id, { color: v }); },
    })));
  }

  function buildBackgroundPicker(el, live) {
    var picker = buildColorPicker({
      value: el.props.backgroundColor,
      scope: '元素背景色',
      getValue: function () { return live().props.backgroundColor; },
      nullable: true,
      onChange: function (v) { patchProps(el.id, { backgroundColor: v }); },
    });
    return field('元素背景色', picker);
  }

  function buildPaddingEditor(el, live) {
    // 上下左右挤一行时输入框过窄（"0.25" 显示成 "0.2"）：
    // 左右一行、上下一行，两行各两框
    var wrap = h('div', { class: 'padding-editor' });
    wrap.appendChild(checkbox('自动调整左右内边距', function () {
      return live().props.paddingAuto;
    }, function (v) {
      patchProps(el.id, { paddingAuto: v }); // v=true 时管线立即按相邻关系重算
    }));
    var grid = h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:6px' });
    var keys = [
      { k: 'left', label: '左', max: 8 },
      { k: 'right', label: '右', max: 8 },
      { k: 'top', label: '上', max: 1 },
      { k: 'bottom', label: '下', max: 1 },
    ];
    keys.forEach(function (item) {
      var input = numberInput({ min: '0', max: String(item.max), step: '0.05', title: item.label + '内边距' }, function (v) {
        var padding = {};
        padding[item.k] = Core.clamp(v, 0, item.max);
        var patch = { padding: padding };
        // 手动修改左右任一侧 → 退出自动（钉住）
        if (item.k === 'left' || item.k === 'right') patch.paddingAuto = false;
        patchProps(el.id, patch);
      });
      input.value = el.props.padding[item.k];
      bindSync(input, function () { return live().props.padding[item.k]; });
      var title = h('div', { class: 'hint-text', text: item.label, style: 'text-align:center;margin-bottom:2px' });
      var valueControl = input;
      if (item.k === 'left' || item.k === 'right') {
        var trigger = h('button', {
          type: 'button', class: 'padding-trigger', 'aria-label': '拖动调整' + item.label + '内边距',
          title: item.label + '内边距（左右拖动，每档0.05；点击输入）',
        }, [UI.paddingIcon(item.k)]);
        UI.bindPaddingScrub(trigger, item.k, function () { return el.id; });
        trigger.addEventListener('click', function () { input.focus(); input.select(); });
        valueControl = h('div', { class: 'panel-padding-value' }, [trigger, input]);
      }
      grid.appendChild(h('div', { 'data-padding': item.k }, [
        title, valueControl,
      ]));
    });
    wrap.appendChild(field('内边距（行高比例）', grid));
    return wrap;
  }

  // ─── 预设预览面板 ──────────────────────────────────────────

  function buildPresetPreviewPanel() {
    const preset = Presets.get(App.presetPreviewId);
    const fullBoard = preset.kind === 'board';
    const legacy = preset.kind === 'legacy-row';
    const { graphic, size } = renderPresetPicture(preset);
    const description = fullBoard ? '应用后会替换当前牌面的内容和设置，可用撤销恢复。'
      : legacy ? '使用当前牌面设置，可添加为新行或拖入空行。'
      : '添加此行会套用预设的牌面宽度、行高、底色和灰框，已有行会保留。';
    const apply = h('button', { type: 'button', class: 'btn btn-primary ' + (fullBoard ? 'preset-apply-board' : 'preset-apply-new-row'),
      text: fullBoard ? '应用整牌' : '添加为新行' });
    apply.addEventListener('click', () => {
      if (!Presets.apply(preset.id)) return;
      if (!fullBoard) App.previewPreset(null);
      SignUI.toast('已应用预设「' + preset.name + '」', 'success');
    });
    const remove = h('button', { type: 'button', class: 'btn', text: '删除预设', 'aria-label': '删除此预设', 'data-control-icon': 'delete' });
    remove.addEventListener('click', () => confirmPresetRemoval(preset));
    const details = legacy ? '旧版单行' : size.width + ' × ' + size.height + ' 像素 · ' + presetKind(preset);
    return h('div', { class: 'guidance-preset-preview' }, [
      h('h4', { text: preset.name }), h('p', { class: 'hint-text', text: details }),
      h('div', { class: 'guidance-preset-picture' }, [graphic]),
      h('p', { class: 'hint-text', text: description }),
      h('div', { class: 'btn-row' }, [apply, remove]),
    ]);
  }

  global.SignPanel = {
    TYPE_NAMES: TYPE_NAMES,
    buildPalette: buildPalette,
    ensurePaletteBuilt: ensurePaletteBuilt,
    buildColorPicker: buildColorPicker,
    syncRightPanel: syncRightPanel,
    sampleElement: sampleElement,
    selectPaletteTab: selectPaletteTab,
    getActivePaletteTab: function () { return activePaletteTab; },
    openPresetPreview: function (identifier) {
      openPresetPreview(identifier);
      var preview = document.querySelector('#right-panel-body .guidance-preset-preview');
      if (preview) global.EditorContextMenu?.highlightTarget?.(preview);
    },
    confirmPresetRemoval: confirmPresetRemoval,
    focusPrimaryControl: function (tab, sectionSelector) {
      global.EditorPanels?.expand('right-panel');
      if (propertyTabs) propertyTabs.show(tab || 'edit');
      var body = document.getElementById('right-panel-body');
      var section = (sectionSelector && body && body.querySelector(sectionSelector))
        || (body && body.querySelector('.panel-section:not([hidden])'))
        || body;
      if (section) global.EditorContextMenu?.highlightTarget?.(section);
      var target = section && section.querySelector('input:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled])');
      if (target) target.focus({ preventScroll: true });
    },
    showPropertyTab: function (tab) {
      global.EditorPanels?.expand('right-panel');
      if (propertyTabs) propertyTabs.show(tab);
      var body = document.getElementById('right-panel-body');
      var section = body && (body.querySelector('.panel-section:not([hidden])') || body.firstElementChild);
      if (section) global.EditorContextMenu?.highlightTarget?.(section);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
