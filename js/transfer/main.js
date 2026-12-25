(function (global) {
  'use strict';

  const workspace = document.getElementById('transfer-editor');
  if (workspace.hidden) return;

  const state = global.TransferState;
  const drawing = global.TransferRender;
  const patterns = global.PlatformPatterns;
  const palettePicker = global.SignColorPicker;
  const createElement = global.SignUI.h;
  const storageKey = 'public-transfer-sign-project-v1';
  const presetKey = 'public-transfer-sign-presets-v1';
  const element = identifier => document.getElementById(identifier);
  const vector = element('transfer-sign');
  const paper = vector.parentElement;
  const hoverOutline = element('transfer-hover-outline');
  const selectionOutline = element('transfer-selection-outline');
  const preview = element('transfer-preview');
  const previewScroll = element('transfer-preview-scroll');
  const toolbar = element('transfer-element-toolbar');
  const turnButtons = toolbar.querySelectorAll('[data-turn-step]');
  const propertyScroll = element('transfer-property-scroll');
  const propertyTabs = global.PropertyTabs.create(propertyScroll);
  const heading = element('transfer-heading');
  const settingsPanel = element('transfer-settings');
  const groupPlacement = element('transfer-group-placement');
  const backButton = element('transfer-return');
  const modeButtons = Array.from(document.querySelectorAll('[data-transfer-mode]'));
  const arrangementPicker = element('transfer-arrangements');
  const groupList = element('transfer-groups');
  const labelLines = element('transfer-label-lines');
  const directionPicker = element('transfer-directions');
  const lineName = element('transfer-line-name');
  const lineEnglishName = element('transfer-line-english-name');
  const lineLargeName = element('transfer-line-large-name');
  const palette = element('transfer-palette');
  const width = element('transfer-width');
  const frameWidth = element('transfer-frame-width');
  const undoButton = element('transfer-undo');
  const redoButton = element('transfer-redo');
  const copyImage = element('transfer-copy-png');
  const exportImage = element('transfer-export-image');
  const exportVector = element('transfer-export-vector');
  const pngScale = element('transfer-png-scale');
  const projectFile = element('transfer-project-file');
  const presetList = element('transfer-preset-list');
  const libraryButtons = workspace.querySelectorAll('[data-transfer-library]');
  const notice = global.EditorNotifications.show;
  const panels = {
    line: element('transfer-line-properties'),
    arrow: element('transfer-arrow-properties'),
    label: element('transfer-label-properties'),
  };
  const descriptions = { guidance: '贴柱式换乘引导标识', separate: '贴柱式换乘标识' };
  const history = { undo: [], redo: [] };
  const historyLimit = 50;
  let previousGroup;
  let groupTime = 0;
  let paletteRevision = -1;
  let shownPalette;
  let shownMode;
  let shownArrangement;
  let shownLabelGroup;
  let scene;
  let currentGroups;
  let drawnGraphics;
  let drawnMode;
  let drawnArrangement;
  let toolbarFrame;
  let selected;
  let hoveredKey;
  let previousOutlineKey;
  let previousPanelSelection;

  let renderedPresets;
  const presetCardCache = new Map();
  function readPresets() {
    const records = App.state.presets || [];
    const shared = readLegacyPresets() || [];
    return [...records, ...shared.map(item => ({ ...item, id: 'legacy:' + item.id, legacy: true }))];
  }

  function readLegacyPresets() {
    try {
      const records = JSON.parse(localStorage.getItem(presetKey) || '[]');
      if (!Array.isArray(records)) throw new Error();
      return records.filter(record => typeof record?.id === 'string' && typeof record.name === 'string' && typeof record.project === 'string');
    } catch {
      notice('无法读取本机换乘预设', 'error');
      return null;
    }
  }

  function writePresets(records) {
    try {
      localStorage.setItem(presetKey, JSON.stringify(records));
      return true;
    } catch {
      notice('无法保存换乘预设，请检查浏览器存储空间', 'error');
      return false;
    }
  }

  function renderPresets() {
    renderedPresets = App.state.presets;
    const cards = readPresets().map(record => {
      const cacheKey = record.id;
      const cacheState = record.state || record.project;
      const cached = presetCardCache.get(cacheKey);
      if (cached && cached.state === cacheState && cached.name === record.name) return cached.node;
      let project;
      try { project = record.state || state.deserialize(record.project); }
      catch { /* 保留删除入口，便于清理无法载入的旧预设。 */ }
      const load = createElement('button', { type: 'button', class: 'preset-load', 'aria-label': '载入预设 ' + record.name });
      if (project) {
        const thumbnail = document.createElementNS(global.SignCore.SVG_NS, 'svg');
        drawing.draw(thumbnail, drawing.layout(project, App.measure), true);
        thumbnail.removeAttribute('width');
        thumbnail.removeAttribute('height');
        thumbnail.setAttribute('aria-hidden', 'true');
        load.append(thumbnail);
      }
      load.append(createElement('strong', { text: record.name }));
      load.addEventListener('click', () => {
        if (!project) { notice('无法载入此换乘预设', 'error'); return; }
        App.update(current => global.SignCore.applyProjectPreset(current, project), null, { replaceProject: true });
        propertyTabs.show('edit');
        notice('已载入预设「' + record.name + '」', 'success');
      });
      const remove = createElement('button', { type: 'button', class: 'preset-remove', 'data-control-icon': 'delete', 'aria-label': '删除预设 ' + record.name });
      remove.addEventListener('click', async () => {
        if (!await global.SignUI.confirmDialog('确定要删除预设「' + record.name + '」吗？', '删除预设', '删除', 'delete')) return;
        const records = record.legacy ? readLegacyPresets() : App.state.presets;
        const removed = record.legacy
          ? records && writePresets(records.filter(item => 'legacy:' + item.id !== record.id))
          : records?.includes(record) && App.update(current => global.SignCore.removeProjectPreset(current, record.id), null, { replaceProject: true });
        if (removed) {
          presetCardCache.delete(cacheKey);
          renderPresets();
          workspace.querySelector('[data-transfer-library="presets"]').focus();
          notice('已删除预设「' + record.name + '」', 'success');
        }
      });
      const node = createElement('div', { class: 'platform-preset', 'data-preset-id': record.id }, [load, remove]);
      presetCardCache.set(cacheKey, { state: cacheState, name: record.name, node });
      return node;
    });
    const count = renderedPresets?.length || 0;
    if (cards.length > count) {
      const heading = createElement('div', { class: 'preset-group-heading' }, [
        createElement('span', { text: '旧版共用预设' }),
        createElement('small', { text: '载入后可另存到当前项目' }),
      ]);
      cards.splice(count, 0, heading);
    }
    const nodes = cards.length ? cards : [createElement('p', { class: 'preset-empty', text: '在「项目」中保存当前标识牌。' })];
    const templates = global.SignTemplates?.transfer?.() || [];
    if (templates.length) {
      const tplCards = templates.map(tpl => {
        const btn = createElement('button', { type: 'button', class: 'template-card', 'data-template-id': tpl.id }, [
          createElement('strong', { text: tpl.name }),
          createElement('small', { text: tpl.summary }),
        ]);
        btn.addEventListener('click', () => {
          App.update(current => global.SignCore.applyProjectPreset(current, tpl.build()), null, { replaceProject: true });
          propertyTabs.show('edit');
          notice('已套用模板「' + tpl.name + '」（可按 Ctrl+Z 撤销）', 'success');
        });
        return btn;
      });
      nodes.push(createElement('div', { class: 'template-section' }, [
        createElement('div', { class: 'template-section-title', text: '常用参考模板（一键套用）' }),
        createElement('div', { class: 'template-list' }, tplCards),
      ]));
    }
    presetList.replaceChildren(...nodes);
  }

  function selectLibrary(name) {
    const showPresets = name === 'presets';
    const changed = presetList.hidden === showPresets;
    const elements = element('transfer-element-library');
    elements.hidden = showPresets;
    presetList.hidden = !showPresets;
    for (const button of libraryButtons) button.setAttribute('aria-pressed', String(button.dataset.transferLibrary === name));
    if (showPresets) renderPresets();
    if (changed) global.EditorMotion.reveal(showPresets ? presetList : elements, showPresets ? 1 : -1);
  }

  async function savePreset() {
    const project = App.state;
    const name = await global.SignUI.promptDialog('为这个换乘标识预设起个名字：', '保存为预设', '', '如：贴柱式换乘牌');
    if (!name?.trim() || project !== App.state) return;
    if (App.update(current => global.SignCore.saveProjectPreset(current, name), null, { replaceProject: true })) {
      selectLibrary('presets');
      notice('预设「' + name.slice(0, 80) + '」已保存', 'success');
    }
  }

  const App = global.App = {
    state: state.create(),
    measure: global.SignCore.createCanvasMeasurer(),
    update(change, group, options) {
      if (App.projects?.busy && !options?.activateProject) return false;
      const next = change(App.state);
      if (options?.activateProject) {
        global.EditorContextMenu?.close({ restoreFocus: false });
        if (options.changedProject) previewZoom.resetForProject();
        else previewZoom.resetInteraction();
        history.undo = [];
        history.redo = [];
        previousGroup = selected = hoveredKey = undefined;
        propertyScroll.scrollTop = 0;
        App.state = next;
        render();
        return true;
      }
      if (next === App.state) return false;
      const samePresets = next.presets === App.state.presets;
      const compareProject = project => {
        if (!samePresets) return state.serialize(project);
        const { presets: _p, ...boardPart } = project;
        return JSON.stringify(boardPart);
      };
      if (compareProject(next) === compareProject(App.state)) return false;
      if (options?.replaceProject) {
        pushChange(history.undo, projectSnapshot());
        history.redo.length = 0;
      } else if (next.mode === App.state.mode) {
        const now = Date.now();
        if (!group || group !== previousGroup || now - groupTime >= 800) {
          pushChange(history.undo, boardSnapshot());
        }
        previousGroup = group;
        groupTime = now;
        const boundary = history.redo.findLastIndex(entry => entry.project);
        history.redo = history.redo.slice(boundary + 1).filter(entry => entry.mode !== next.mode);
      }
      if (options?.replaceProject || next.mode !== App.state.mode) {
        previousGroup = undefined;
        selected = undefined;
        propertyScroll.scrollTop = 0;
      }
      commit(next);
      return true;
    },
  };

  let autosave;
  const previewZoom = global.PreviewZoom.create({
    viewport: previewScroll,
    stage: previewScroll.firstElementChild,
    paper: vector.parentElement,
    graphic: vector,
    controls: element('transfer-zoom'),
    onChange: positionToolbar,
  });

  function projectSnapshot() {
    return { project: App.state, selection: selected?.key ?? null };
  }

  function boardSnapshot(mode = App.state.mode) {
    return { mode, board: App.state.boards[mode] };
  }

  function pushChange(entries, change) {
    entries.push(change);
    if (entries.filter(entry => entry.mode === change.mode).length <= historyLimit) return;
    const oldest = entries.findIndex(entry => entry.mode === change.mode);
    if (entries[oldest].project) entries.splice(0, oldest + 1);
    else entries.splice(oldest, 1);
  }

  function latestChange(entries) {
    for (let index = entries.length - 1; index >= 0; index--) {
      const entry = entries[index];
      // 跳过另一版式的后续修改会让修改记录留在错误的项目里。
      if (entry.project) return entries.length - 1;
      if (entry.mode === App.state.mode) return index;
    }
    return -1;
  }

  function selectedEditableGroup() {
    if (selected?.kind !== 'arrow' && selected?.kind !== 'label') return undefined;
    return currentGroups.find(group => group.identifier === selected.identifier && group.alignment);
  }

  const alignmentOptions = Object.entries(state.alignmentNames).map(([value, label]) => ({ value, label }));
  const alignmentControls = ['transfer-tool-alignment', 'transfer-group-alignment'].map(identifier => {
    const host = element(identifier);
    const control = global.SignUI.alignmentControl(alignmentOptions, () => selectedEditableGroup()?.alignment, alignment => {
      const group = selectedEditableGroup();
      if (group && App.update(project => state.changeAlignment(project, group.identifier, alignment))) {
        notice('本组已设为' + state.alignmentNames[alignment], 'success');
      }
    }, '本组对齐', 'transfer-group');
    host.append(control.node);
    return { host, control };
  });

  const arrowPositionControls = ['transfer-tool-arrow-position', 'transfer-group-arrow-position'].map(identifier => {
    const host = element(identifier);
    const select = createElement('select', { class: 'transfer-arrow-position', 'aria-label': '箭头位置' },
      Object.entries(state.arrowPositionNames).map(([value, name]) => createElement('option', { value, text: name })),
    );
    select.addEventListener('change', () => {
      const group = selectedEditableGroup();
      if (group && App.update(project => state.changeArrowPosition(project, group.identifier, select.value))) {
        notice('已将本组箭头移到' + (select.value === 'left' ? '左侧' : '右侧'), 'success');
      }
    });
    host.append(select);
    return { host, select };
  });

  function commit(next, _saved, selection = selected?.key) {
    App.state = next;
    autosave.schedule();
    render(selection);
  }

  function restore(fromName, toName) {
    previousGroup = undefined;
    const from = history[fromName];
    const index = latestChange(from);
    if (index < 0) return;
    const [entry] = from.splice(index, 1);
    if (entry.project) {
      pushChange(history[toName], projectSnapshot());
      propertyScroll.scrollTop = 0;
      commit(entry.project, undefined, entry.selection);
    } else {
      const switchesBoard = entry.mode !== App.state.mode;
      if (switchesBoard) propertyScroll.scrollTop = 0;
      pushChange(history[toName], boardSnapshot(entry.mode));
      const project = state.settings(App.state, { mode: entry.mode });
      commit(state.replaceBoard(project, entry.board), undefined, switchesBoard ? null : selected?.key);
    }
    notice(fromName === 'undo' ? '已撤销上一步' : '已重做上一步', 'information');
  }

  function changeSettings(changes) {
    return App.update(current => state.settings(current, changes));
  }

  function findLine(project, identifier) {
    return state.board(project).lines.find(line => line.identifier === identifier);
  }

  function selectedLine() {
    return selected?.kind === 'line' ? findLine(App.state, selected.identifier) : undefined;
  }

  function changeLine(changes, group) {
    const line = selectedLine();
    return line && App.update(current => state.changeLine(current, line.identifier, changes), group);
  }

  function changePattern(changes, group) {
    const line = selectedLine();
    if (!line) return;
    return App.update(current => {
      const previous = findLine(current, line.identifier);
      return state.changeLine(current, line.identifier, { linePattern: { ...previous.linePattern, ...changes } });
    }, group);
  }

  const syncPattern = patterns.init(element('line-pattern-section'), {
    read: selectedLine, update: changePattern, notice,
  });

  const colorPicker = palettePicker.create({
    scope: '线路色',
    value: state.board(App.state).lines[0].color,
    hexId: 'transfer-line-color-value',
    nativeId: 'transfer-line-color',
    getValue: () => selectedLine()?.color || state.board(App.state).lines[0].color,
    getCity: () => state.board(App.state).city,
    onCityChange: city => changeSettings({ city }),
    onChange: color => changeLine({ color }, 'line-color'),
  });
  element('transfer-line-color-picker').append(colorPicker);

  let framePalette;
  const frameColorPicker = palettePicker.create({
    scope: '灰框颜色',
    value: state.board(App.state).frameColor,
    hexId: 'transfer-frame-color-value',
    getValue: () => state.board(App.state).frameColor,
    getCity: () => framePalette ?? state.board(App.state).city,
    onCityChange: city => {
      framePalette = city;
      frameColorPicker.sync();
    },
    onChange: color => App.update(project => state.settings(project, { frameColor: color }), 'frame-color'),
  });
  element('transfer-frame-color-picker').append(frameColorPicker);

  function arrowIcon(direction) {
    const icon = global.SignDirections.icon(direction);
    const image = document.createElementNS(global.SignCore.SVG_NS, 'svg');
    image.setAttribute('viewBox', icon.vb);
    image.setAttribute('aria-hidden', 'true');
    image.innerHTML = icon.body.replaceAll('fill="black"', 'fill="currentColor"');
    return image;
  }

  for (const { direction, name: title } of global.SignDirections.items) {
    directionPicker.append(createElement('button', {
      type: 'button', class: 'palette-card direction-card', 'data-transfer-direction': direction,
      'aria-label': title, 'aria-pressed': 'false', title,
    }, [createElement('span', { class: 'card-icon' }, [arrowIcon(direction)])]));
  }

  function groupTitle(identifier) {
    if (currentGroups.length === 1) return '换乘方向';
    return identifier === 'upper' ? '上方一组' : '下方一组';
  }

  function lineTitle(line) {
    return line.number ? line.number + '号线' : line.line || line.englishName || '未填写线路';
  }

  function targetTitle(target) {
    if (target.kind === 'line') return lineTitle(state.displayLine(App.state, findLine(App.state, target.identifier)));
    if (currentGroups.length === 1) return target.kind === 'arrow' ? '箭头方向' : '换乘文字';
    return (target.identifier === 'upper' ? '上方' : '下方') + (target.kind === 'arrow' ? '箭头' : '换乘文字');
  }

  function lineButton(line) {
    return createElement('button', {
      type: 'button', class: 'transfer-line-button', 'data-select-transfer': 'line:' + line.identifier,
      'data-select-line': line.identifier,
    }, [
      createElement('span', { class: 'transfer-line-swatch', 'aria-hidden': 'true' }),
      createElement('span', { class: 'transfer-line-title' }),
      createElement('span', { class: 'transfer-line-more', 'aria-hidden': 'true', text: '›' }),
    ]);
  }

  function arrangementIcon(mode, value) {
    const svg = document.createElementNS(global.SignCore.SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 28 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('transfer-arrangement-icon');
    const bar = (y, opacity = 1) => `<rect x="4" y="${y}" width="20" height="3.2" rx="1.2" fill="currentColor" opacity="${opacity}"/>`;
    const sub = y => `<rect x="7" y="${y}" width="14" height="1.8" rx="0.9" fill="currentColor" opacity=".45"/>`;
    const layouts = {
      'guidance:1': bar(7, 1) + sub(13.5),
      'guidance:2': bar(4.5, 1) + bar(9.5, 0.72) + sub(15.5),
      'separate:1': bar(7.5, 1) + sub(13.5),
      'separate:1+1': bar(3, 1) + sub(8) + bar(13, 0.72) + sub(18),
      'separate:1+2': bar(2.5, 1) + sub(7) + bar(11.5, 0.72) + bar(15.8, 0.52) + sub(20.2),
      'separate:2+1': bar(2.5, 1) + bar(6.8, 0.72) + sub(11.2) + bar(15.5, 0.52) + sub(20.2),
    };
    svg.innerHTML = layouts[mode + ':' + value] || bar(9, 1);
    return svg;
  }

  function syncGroupList(mode, arrangement) {
    if (mode !== shownMode) {
      const names = mode === 'separate'
        ? { '1': '单线路', '1+1': '上 1 下 1', '1+2': '上 1 下 2', '2+1': '上 2 下 1' }
        : { '1': '一条线路', '2': '两条线路' };
      arrangementPicker.replaceChildren(...Object.entries(names).map(([value, name]) =>
        createElement('button', { type: 'button', 'data-transfer-arrangement': value }, [
          arrangementIcon(mode, value),
          createElement('span', { text: name }),
        ]),
      ));
    }
    if (mode !== shownMode || arrangement !== shownArrangement) {
      groupList.replaceChildren(...currentGroups.map(group =>
        createElement('div', { class: 'transfer-group' }, [
          createElement('div', { class: 'transfer-group-heading' }, [
            createElement('strong', { text: groupTitle(group.identifier) }),
            createElement('button', {
              type: 'button', class: 'transfer-group-arrow', 'data-select-transfer': 'arrow:' + group.identifier,
            }),
          ]),
          ...group.lines.map(lineButton),
        ]),
      ));
      shownMode = mode;
      shownArrangement = arrangement;
      shownLabelGroup = undefined;
      labelLines.replaceChildren();
    }

    for (const button of arrangementPicker.children) {
      button.setAttribute('aria-pressed', String(button.dataset.transferArrangement === arrangement));
    }
    for (const group of currentGroups) {
      const button = groupList.querySelector('[data-select-transfer="arrow:' + group.identifier + '"]');
      if (button.dataset.direction !== group.direction) {
        button.dataset.direction = group.direction;
        button.replaceChildren(arrowIcon(group.direction), createElement('span', { text: state.directions[group.direction] }));
        button.setAttribute('aria-label', targetTitle({ kind: 'arrow', identifier: group.identifier }) + '，' + state.directions[group.direction]);
      }
    }
  }

  function placeTransferOutline(box, key, reveal) {
    if (!box) return;
    if (!key) { box.hidden = true; return; }
    const target = vector.querySelector('[data-transfer-element="' + key + '"]');
    if (!target) { box.hidden = true; return; }
    const paperRect = paper.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (paperRect.width > 0 && targetRect.width > 0) {
      const left = targetRect.left - paperRect.left;
      const top = targetRect.top - paperRect.top;
      box.style.left = left + 'px';
      box.style.top = top + 'px';
      box.style.width = targetRect.width + 'px';
      box.style.height = targetRect.height + 'px';
      box.dataset.compact = String(targetRect.width < 28 || targetRect.height < 24);
    } else {
      const item = scene?.elements.find(entry => entry.key === key);
      if (!item) { box.hidden = true; return; }
      const pad = item.kind === 'line' ? 0 : 5;
      box.style.left = ((item.bounds.left - pad) / 768 * 100) + '%';
      box.style.top = ((item.bounds.top - pad) / 1024 * 100) + '%';
      box.style.width = ((item.bounds.width + pad * 2) / 768 * 100) + '%';
      box.style.height = ((item.bounds.height + pad * 2) / 1024 * 100) + '%';
      box.dataset.compact = 'false';
    }
    box.hidden = false;
    if (reveal) {
      delete box.dataset.selectionReveal;
      void box.offsetWidth;
      box.dataset.selectionReveal = 'true';
    }
  }

  function paintHoverOutline() {
    const selectedKey = selected?.key || null;
    placeTransferOutline(hoverOutline, hoveredKey && hoveredKey !== selectedKey ? hoveredKey : null, false);
  }

  function syncSelectionOutlines(reveal) {
    const selectedKey = selected?.key || null;
    placeTransferOutline(hoverOutline, hoveredKey && hoveredKey !== selectedKey ? hoveredKey : null, false);
    const shouldReveal = Boolean(reveal && selectedKey && selectedKey !== previousOutlineKey);
    previousOutlineKey = selectedKey;
    placeTransferOutline(selectionOutline, selectedKey, shouldReveal);
  }

  function positionToolbar() {
    syncSelectionOutlines(false);
    if (global.MobileLite?.isActive?.()) {
      global.EditorMotion.setToolbarVisible(toolbar, false);
      return;
    }
    const target = vector.querySelector('[aria-pressed="true"]');
    const bounds = target?.getBoundingClientRect();
    const frame = preview.getBoundingClientRect();
    const canvas = previewScroll.getBoundingClientRect();
    const right = canvas.left + previewScroll.clientWidth;
    const bottom = canvas.top + previewScroll.clientHeight;
    const visible = !!bounds && bounds.bottom > canvas.top && bounds.top < bottom && bounds.right > canvas.left && bounds.left < right;
    global.EditorMotion.setToolbarVisible(toolbar, visible);
    if (!visible) return;
    const toolbarWidth = toolbar.offsetWidth;
    const toolbarHeight = toolbar.offsetHeight;
    const centered = bounds.left - frame.left + (bounds.width - toolbarWidth) / 2;
    const above = bounds.top - frame.top - toolbarHeight - 8;
    const left = Math.max(8, Math.min(centered, right - frame.left - toolbarWidth - 8));
    const top = above >= canvas.top - frame.top ? above : bounds.bottom - frame.top + 8;
    const controlsSpace = parseFloat(getComputedStyle(previewScroll).paddingBottom);
    const boundedTop = Math.max(canvas.top - frame.top + 4, Math.min(top, bottom - controlsSpace - frame.top - toolbarHeight - 4));
    global.EditorMotion.placeToolbar(toolbar, left, boundedTop, selected.key);
  }

  function syncSelection() {
    settingsPanel.hidden = !!selected;
    backButton.hidden = !selected;
    for (const [kind, panel] of Object.entries(panels)) panel.hidden = selected?.kind !== kind;
    const title = selected ? targetTitle(selected) : '标识牌设置';
    if (heading.textContent !== title) {
      heading.textContent = title;
      heading.title = title;
    }
    for (const target of vector.querySelectorAll('[data-transfer-element]')) {
      target.setAttribute('aria-pressed', String(target.dataset.transferElement === selected?.key));
    }
    for (const button of groupList.querySelectorAll('[data-select-transfer]')) {
      button.setAttribute('aria-pressed', String(button.dataset.selectTransfer === selected?.key));
    }
    const group = selectedEditableGroup();
    groupPlacement.hidden = !group;
    for (const { host, control } of alignmentControls) {
      host.hidden = !group;
      if (group) control.sync();
    }
    for (const { host, select } of arrowPositionControls) {
      host.hidden = !group;
      if (group) select.value = group.arrowPosition;
    }
    propertyTabs.sync(selected?.kind || 'settings');
    const panelSelection = selected?.key || '';
    if (previousPanelSelection !== undefined && panelSelection !== previousPanelSelection) {
      const direction = !selected ? -1 : previousPanelSelection ? 0 : 1;
      global.EditorMotion.reveal(selected ? panels[selected.kind] : settingsPanel, direction);
      if (group) global.EditorMotion.reveal(groupPlacement, direction);
    }
    previousPanelSelection = panelSelection;
    if (!selected) {
      syncSelectionOutlines(false);
      global.EditorMotion.setToolbarVisible(toolbar, false);
      syncLineButtons();
      global.MobileLite?.sync?.();
      return;
    }

    const edit = element('transfer-tool-edit');
    const pattern = element('transfer-tool-pattern');
    const direction = selected.kind === 'arrow' ? state.board(App.state).directions[selected.identifier] : undefined;
    element('transfer-toolbar-title').textContent = title;
    pattern.hidden = selected.kind !== 'line';
    for (const button of turnButtons) button.hidden = !global.SignDirections.canTurn(direction);
    edit.textContent = selected.kind === 'arrow' ? '选方向' : '编辑线路';
    if (selected.kind === 'line') {
      const line = selectedLine();
      const display = state.displayLine(App.state, line);
      if (lineName.value !== line.name) lineName.value = line.name;
      if (lineEnglishName.value !== line.englishName) lineEnglishName.value = line.englishName;
      lineEnglishName.closest('.field').hidden = !!display.number;
      lineLargeName.closest('.field').hidden = !!display.number || !display.line;
      lineLargeName.setAttribute('aria-checked', String(line.largeName));
      colorPicker.sync();
      syncPattern(display);
      pattern.textContent = line.linePattern.enabled ? '关闭底纹' : '启用底纹';
      pattern.setAttribute('aria-pressed', String(line.linePattern.enabled));
    } else if (selected.kind === 'arrow') {
      for (const button of directionPicker.children) {
        button.setAttribute('aria-pressed', String(button.dataset.transferDirection === direction));
      }
    } else if (selected.identifier !== shownLabelGroup) {
      const group = currentGroups.find(group => group.identifier === selected.identifier);
      labelLines.replaceChildren(...group.lines.map(lineButton));
      shownLabelGroup = selected.identifier;
    }
    syncLineButtons();
    syncSelectionOutlines(true);
    positionToolbar();
    global.MobileLite?.sync?.();
  }

  function syncLineButtons() {
    for (const button of workspace.querySelectorAll('[data-select-line]')) {
      const line = state.displayLine(App.state, findLine(App.state, button.dataset.selectLine));
      button.querySelector('.transfer-line-swatch').style.backgroundColor = line.color;
      button.querySelector('.transfer-line-title').textContent = lineTitle(line);
    }
  }

  function select(key) {
    const next = scene.elements.find(target => target.key === key);
    if (next?.key === selected?.key) return;
    selected = next;
    previousGroup = undefined;
    propertyScroll.scrollTop = 0;
    syncSelection();
  }

  function readGraphicPositions() {
    const positions = new Map();
    for (const [key, graphic] of drawnGraphics) {
      const { bounds, node } = graphic;
      const style = getComputedStyle(node);
      const [x = 0, y = 0] = style.translate.split(' ').map(value => parseFloat(value) || 0);
      const [, scaleY = 1] = style.scale.split(' ').map(value => parseFloat(value) || 1);
      positions.set(key, { left: bounds.left + x, top: bounds.top + y, height: bounds.height * scaleY, content: graphic.content, opacity: Number(style.opacity) });
    }
    return positions;
  }

  function moveGraphics(positions, rearranged) {
    const moving = [];
    for (const [key, graphic] of drawnGraphics) {
      const { node, bounds, content, kind } = graphic;
      const previous = positions.get(key);
      if (!previous || previous.content !== content) {
        if (rearranged) global.EditorMotion.fadeIn(node);
        continue;
      }
      const x = previous.left - bounds.left;
      const y = previous.top - bounds.top;
      const scale = kind === 'line' ? previous.height / bounds.height : 1;
      if (Math.hypot(x, y) < .1 && Math.abs(scale - 1) < .001 && previous.opacity === 1) continue;
      if (kind === 'line') {
        node.style.transformBox = 'fill-box';
        node.style.transformOrigin = 'left top';
      }
      const animation = global.EditorMotion.play(node, [
        { translate: x + 'px ' + y + 'px', scale: '1 ' + scale, opacity: previous.opacity },
        { translate: '0px 0px', scale: '1 1', opacity: 1 },
      ], 'reveal');
      if (animation) moving.push(animation);
    }
    if (!moving.length) return;
    function followSelection() {
      positionToolbar();
      if (moving.some(animation => animation.pending || animation.playState === 'running')) toolbarFrame = requestAnimationFrame(followSelection);
    }
    toolbarFrame = requestAnimationFrame(followSelection);
  }

  function render(selection = selected?.key) {
    if (!presetList.hidden && renderedPresets !== App.state.presets) renderPresets();
    const project = App.state;
    const board = state.board(project);
    const groups = state.groups(project);
    const switched = drawnMode && drawnMode !== project.mode;
    const rearranged = drawnMode === project.mode && drawnArrangement !== board.arrangement;
    const placementChanged = drawnMode === project.mode && groups.some((group, index) => {
      const previous = currentGroups[index];
      return previous && (group.alignment !== previous.alignment || group.arrowPosition !== previous.arrowPosition);
    });
    const positions = (rearranged || placementChanged) && global.EditorMotion.timing(vector).duration ? readGraphicPositions() : null;
    const previous = scene;
    const finishCrossfade = switched ? global.EditorMotion.prepareGraphicCrossfade(vector, old => drawing.draw(old, previous, true)) : null;
    cancelAnimationFrame(toolbarFrame);
    drawnMode = project.mode;
    drawnArrangement = board.arrangement;
    currentGroups = groups;
    scene = drawing.layout(project, App.measure);
    global.EditorWorkflow.review('transfer', project);
    const focused = document.activeElement?.dataset.transferElement;
    drawnGraphics = drawing.draw(vector, scene);
    if (positions) moveGraphics(positions, rearranged);
    selected = scene.elements.find(target => target.key === selection);
    for (const target of scene.elements) {
      const control = vector.querySelector('[data-transfer-element="' + target.key + '"]');
      control.setAttribute('aria-label', targetTitle(target));
      if (focused === target.key) control.focus({ preventScroll: true });
    }
    element('transfer-preview-title').textContent = state.modeNames[project.mode];
    element('transfer-dimensions').textContent = scene.width + ' × ' + scene.height + ' 像素';
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.transferMode === project.mode));
    width.value = board.width;
    if (document.activeElement !== frameWidth) frameWidth.value = board.frameWidth;
    frameColorPicker.sync();
    const revision = global.SignPalettes.revision();
    if (revision !== paletteRevision || shownPalette !== board.city) {
      palettePicker.syncPaletteSelect(palette, board.city);
      paletteRevision = revision;
      shownPalette = board.city;
    }
    palette.value = board.city;
    syncGroupList(project.mode, board.arrangement);
    syncSelection();
    previewZoom.refresh(scene.width, scene.height);
    finishCrossfade?.();
    undoButton.disabled = latestChange(history.undo) < 0;
    redoButton.disabled = latestChange(history.redo) < 0;
  }

  function exportProject() {
    const storage = global.SignStorage;
    storage.exportProject(() => state.serialize(App.state), '换乘标识项目-' + storage.timestamp() + '.json', notice);
  }

  async function readProject(source) {
    const project = state.deserializeProject(source);
    const snapshots = [project, ...(project.presets || []).map(item => item.state)];
    const images = new Set(snapshots.flatMap(item => Object.values(item.boards).flatMap(board => board.lines.map(line => line.linePattern.image))));
    for (const image of images) await patterns.validateImage(image);
    return project;
  }

  async function prepareExport(project) {
    await App.ready;
    const layout = drawing.layout(project, App.measure);
    const fonts = await global.SignExporters.ensureUsedFontData(layout.usedFonts, { scene: layout });
    const vectorNode = drawing.exportNode ? drawing.exportNode(layout, fonts) : null;
    let cachedSource = null;
    return {
      layout,
      vectorNode,
      get source() {
        if (cachedSource === null) cachedSource = drawing.exportVector(layout, fonts);
        return cachedSource;
      },
    };
  }

  function exportBaseName(project) {
    const lineNames = state.groups(project)
      .flatMap(group => group.lines)
      .map(line => (line.name || line.line || line.englishName || '').trim())
      .filter(Boolean)
      .join('-');
    const raw = descriptions[project.mode] + (lineNames ? '-' + lineNames : '');
    const storage = global.SignStorage;
    return typeof storage.safeFilename === 'function' ? storage.safeFilename(raw, descriptions[project.mode]) : descriptions[project.mode];
  }

  async function exportSign(format) {
    const project = App.state;
    const scale = Number(pngScale.value);
    exportImage.disabled = exportVector.disabled = true;
    if (copyImage) copyImage.disabled = true;
    const dismissProgress = notice('正在导出…');
    try {
      const prepared = await prepareExport(project);
      const { layout } = prepared;
      const file = format === 'svg'
        ? new Blob([prepared.source], { type: 'image/svg+xml;charset=utf-8' })
        : await global.SignExporters.rasterizePNG(prepared.vectorNode || prepared.source, layout, scale);
      const storage = global.SignStorage;
      storage.download(file, exportBaseName(project) + '-' + storage.timestamp() + '.' + format);
      notice('已导出 ' + format.toUpperCase(), 'success');
    } catch (error) {
      notice('导出失败。' + error.message, 'error');
    } finally {
      dismissProgress();
      exportImage.disabled = exportVector.disabled = false;
      if (copyImage) copyImage.disabled = false;
    }
  }

  async function copySignPNG() {
    const project = App.state;
    const scale = Number(pngScale.value);
    exportImage.disabled = exportVector.disabled = true;
    if (copyImage) copyImage.disabled = true;
    const dismissProgress = notice('正在复制 PNG…');
    try {
      const blobPromise = prepareExport(project).then(prepared =>
        global.SignExporters.rasterizePNG(prepared.vectorNode || prepared.source, prepared.layout, scale),
      );
      await global.SignExporters.copyPNGToClipboard(blobPromise);
      notice('PNG 已复制到剪贴板', 'success');
    } catch (error) {
      notice('复制失败。' + error.message, 'error');
    } finally {
      dismissProgress();
      exportImage.disabled = exportVector.disabled = false;
      if (copyImage) copyImage.disabled = false;
    }
  }

  function setDirection(direction) {
    if (selected?.kind === 'arrow' && App.update(project => state.changeDirection(project, selected.identifier, direction))) {
      notice('已将箭头改为' + state.directions[direction], 'success');
    }
  }

  const modeSubtitles = { guidance: '共用箭头', separate: '分组换乘' };
  const modeHints = {
    guidance: '版式 A（共用箭头）：多条线路共用同一个方向箭头和换乘文字',
    separate: '版式 B（分组换乘）：可按上、下两组分别设置方向箭头与线路组合',
  };
  for (const button of modeButtons) {
    const mode = button.dataset.transferMode;
    button.replaceChildren(
      document.createTextNode(state.modeNames[mode]),
      createElement('span', { class: 'mode-tab-sub', text: modeSubtitles[mode] || '' }),
    );
    button.title = modeHints[mode] || state.modeNames[mode];
    button.addEventListener('click', () => {
      if (changeSettings({ mode })) notice('已切换到' + state.modeNames[mode], 'information');
    });
  }
  workspace.addEventListener('click', event => {
    const target = event.target.closest('[data-transfer-element], [data-select-transfer]');
    if (target) select(target.dataset.transferElement || target.dataset.selectTransfer);
    else if (previewScroll.contains(event.target)) select();
  });
  vector.addEventListener('pointermove', event => {
    const target = event.target.closest('[data-transfer-element]');
    const next = target ? target.dataset.transferElement : null;
    if (next !== hoveredKey) { hoveredKey = next; paintHoverOutline(); }
  });
  vector.addEventListener('pointerleave', () => {
    if (hoveredKey) { hoveredKey = null; paintHoverOutline(); }
  });
  vector.addEventListener('focusin', event => {
    const target = event.target.closest('[data-transfer-element]');
    const next = target ? target.dataset.transferElement : null;
    if (next !== hoveredKey) { hoveredKey = next; paintHoverOutline(); }
  });
  vector.addEventListener('focusout', () => {
    if (hoveredKey) { hoveredKey = null; paintHoverOutline(); }
  });
  arrangementPicker.addEventListener('click', event => {
    const button = event.target.closest('[data-transfer-arrangement]');
    if (button && changeSettings({ arrangement: button.dataset.transferArrangement })) {
      notice('已切换线路分组（' + button.textContent + '）', 'success');
    }
  });
  directionPicker.addEventListener('click', event => {
    const button = event.target.closest('[data-transfer-direction]');
    if (button) setDirection(button.dataset.transferDirection);
  });
  vector.addEventListener('keydown', event => {
    if (!event.target.dataset.transferElement || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    select(event.target.dataset.transferElement);
  });
  function isEditableTarget(target) {
    return Boolean(target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)));
  }
  document.addEventListener('keydown', event => {
    if (App.projects?.busy || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open], .modal-mask')) return;
    if (event.key === 'Escape') {
      if (selected) select();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !isEditableTarget(event.target)) {
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        restore(event.shiftKey ? 'redo' : 'undo', event.shiftKey ? 'undo' : 'redo');
      } else if (key === 'y' && !event.shiftKey) {
        event.preventDefault();
        restore('redo', 'undo');
      }
    }
  });
  backButton.addEventListener('click', () => { select(); heading.focus(); });
  element('transfer-tool-edit').addEventListener('click', () => {
    global.EditorPanels.expand('transfer-properties');
    propertyTabs.show('edit');
    const target = selected.kind === 'line' ? lineName : selected.kind === 'arrow'
      ? directionPicker.querySelector('[aria-pressed="true"]') : labelLines.firstElementChild;
    target.focus();
  });
  element('transfer-tool-pattern').addEventListener('click', () => {
    const line = selectedLine();
    if (!line) return;
    const enabled = !line.linePattern.enabled;
    if (changePattern({ enabled })) notice(enabled ? '已启用线路底纹' : '已关闭线路底纹', 'success');
    if (!line.linePattern.enabled) propertyTabs.show('appearance');
  });
  for (const button of turnButtons) {
    button.addEventListener('click', () => {
      if (selected?.kind !== 'arrow') return;
      const direction = state.board(App.state).directions[selected.identifier];
      const nextDirection = global.SignDirections.turn(direction, Number(button.dataset.turnStep));
      if (nextDirection) setDirection(nextDirection);
    });
  }
  lineName.addEventListener('input', () => changeLine({ name: lineName.value }, 'line-name'));
  lineEnglishName.addEventListener('input', () => changeLine({ englishName: lineEnglishName.value }, 'line-english-name'));
  element('transfer-line-pinyin')?.addEventListener('click', () => {
    const line = selectedLine();
    if (!line || !global.SignPinyin) return;
    const generated = global.SignPinyin.toEnglish(line.name);
    if (!generated) { notice('请先填写中文线路名', 'warning'); return; }
    lineEnglishName.value = generated;
    changeLine({ englishName: generated }, 'line-english-name');
  });
  global.SignExporters?.bindScalePreference?.(pngScale);
  lineLargeName.addEventListener('click', () => {
    const largeName = !selectedLine()?.largeName;
    if (changeLine({ largeName })) notice(largeName ? '已放大线路名' : '已恢复线路名字号', 'success');
  });
  propertyScroll.addEventListener('focusout', () => { previousGroup = undefined; });
  palette.addEventListener('change', () => changeSettings({ city: palette.value }));
  width.min = state.minimumWidth;
  width.max = state.maximumWidth;
  width.addEventListener('change', () => {
    const current = state.board(App.state);
    changeSettings({ width: Number.isFinite(width.valueAsNumber) ? width.valueAsNumber : current.width });
    width.value = state.board(App.state).width;
  });
  frameWidth.max = state.maximumFrameWidth;
  frameWidth.addEventListener('change', () => {
    if (Number.isFinite(frameWidth.valueAsNumber)) changeSettings({ frameWidth: frameWidth.valueAsNumber });
    frameWidth.value = state.board(App.state).frameWidth;
  });
  undoButton.addEventListener('click', () => restore('undo', 'redo'));
  redoButton.addEventListener('click', () => restore('redo', 'undo'));
  exportImage.addEventListener('click', () => exportSign('png'));
  if (copyImage) copyImage.addEventListener('click', copySignPNG);
  global.ImageUploadDialog.addButton(exportVector, async () => {
    const prepared = await prepareExport(App.state);
    return global.SignExporters.rasterizePNG(prepared.vectorNode || prepared.source, prepared.layout);
  });
  exportVector.addEventListener('click', () => exportSign('svg'));
  element('transfer-export-project').addEventListener('click', exportProject);
  element('transfer-import-project').addEventListener('click', () => projectFile.click());
  element('transfer-preset-actions').append(global.SignUI.presetSaveButton(savePreset, {
    id: 'transfer-save-preset', class: 'btn', title: '将两种版式保存为预设',
  }));
  for (const button of libraryButtons) button.addEventListener('click', () => selectLibrary(button.dataset.transferLibrary));
  global.addEventListener('storage', event => { if (event.key === presetKey && !presetList.hidden) renderPresets(); });
  global.SignStorage.bindProjectImport({
    input: projectFile,
    deserialize: async source => {
      const activation = App.projects?.activation;
      const project = await readProject(source);
      if (activation !== App.projects?.activation || App.projects?.busy) throw new Error('当前项目已切换，请重新选择文件');
      return project;
    },
    applyProject: project => App.update(() => project, null, { replaceProject: true }),
    notice,
  });
  global.addEventListener('sign-palettes-change', () => render());
  let transferScrollFrame = 0;
  previewScroll.addEventListener('scroll', () => {
    if (previewScroll.dataset.zoomTransition === 'true' || previewScroll.dataset.dragging === 'true') return;
    if (!transferScrollFrame) {
      transferScrollFrame = global.requestAnimationFrame(() => {
        transferScrollFrame = 0;
        positionToolbar();
      });
    }
  }, { passive: true });

  function registerContextMenus() {
    const Menu = global.EditorContextMenu;
    if (!Menu) return;

    function swapLines(firstId, secondId) {
      if (!firstId || !secondId || firstId === secondId) return;
      const changed = App.update(project => {
        const a = findLine(project, firstId);
        const b = findLine(project, secondId);
        if (!a || !b) return project;
        const fields = line => ({
          name: line.name,
          englishName: line.englishName,
          largeName: line.largeName,
          color: line.color,
          linePattern: global.SignCore.deepClone(line.linePattern),
        });
        const next = state.changeLine(project, firstId, fields(b));
        return state.changeLine(next, secondId, fields(a));
      });
      if (changed) notice('已互换两条线路', 'success');
    }

    function visibleLineIds() {
      return currentGroups.flatMap(group => group.lines.map(line => line.identifier));
    }

    function buildGroupPlacementStrips() {
      const group = selectedEditableGroup();
      if (!group) return [];
      const alignIcons = { left: 'align-left', center: 'align-center', right: 'align-right' };
      return [
        {
          type: 'strip',
          label: '本组对齐',
          keepOpen: true,
          items: Object.entries(state.alignmentNames).map(([value, label]) => ({
            id: 'tf-align-' + value,
            icon: alignIcons[value],
            title: label,
            ariaLabel: label,
            active: group.alignment === value,
            action: () => {
              const liveGroup = selectedEditableGroup();
              if (liveGroup && App.update(project => state.changeAlignment(project, liveGroup.identifier, value))) {
                notice('本组已设为' + label, 'success');
              }
            },
          })),
        },
        {
          type: 'strip',
          label: '箭头位置',
          keepOpen: true,
          items: [
            {
              id: 'tf-arrow-left',
              label: '箭头置左',
              active: group.arrowPosition === 'left',
              action: () => {
                const liveGroup = selectedEditableGroup();
                if (liveGroup && App.update(project => state.changeArrowPosition(project, liveGroup.identifier, 'left'))) {
                  notice('已将本组箭头移到左侧', 'success');
                }
              },
            },
            {
              id: 'tf-arrow-right',
              label: '箭头置右',
              active: group.arrowPosition === 'right',
              action: () => {
                const liveGroup = selectedEditableGroup();
                if (liveGroup && App.update(project => state.changeArrowPosition(project, liveGroup.identifier, 'right'))) {
                  notice('已将本组箭头移到右侧', 'success');
                }
              },
            },
          ],
        },
      ];
    }

    function buildElementMenu(key) {
      return () => {
        const target = scene?.elements.find(entry => entry.key === key);
        if (!target) return null;
        if (selected?.key !== key) select(key);
        const title = targetTitle(target);

        if (target.kind === 'line') {
          const line = findLine(App.state, target.identifier);
          if (!line) return null;
          const display = state.displayLine(App.state, line);
          const ids = visibleLineIds();
          const idx = ids.indexOf(line.identifier);
          const isTextLine = !display.number && Boolean(display.line);
          return {
            title,
            subtitle: '线路色带',
            swatch: display.color,
            items: [
              {
                id: 'tf-line-pattern-toggle',
                label: '线路底纹',
                checked: Boolean(line.linePattern.enabled),
                keepOpen: true,
                action: () => {
                  const current = selectedLine();
                  if (!current) return;
                  const enabled = !current.linePattern.enabled;
                  if (changePattern({ enabled })) notice(enabled ? '已启用线路底纹' : '已关闭线路底纹', 'success');
                },
              },
              isTextLine ? {
                id: 'tf-line-large-name',
                label: '放大线路名',
                checked: Boolean(line.largeName),
                keepOpen: true,
                action: () => {
                  const largeName = !selectedLine()?.largeName;
                  if (changeLine({ largeName })) notice(largeName ? '已放大线路名' : '已恢复线路名字号', 'success');
                },
              } : null,
              { type: 'separator' },
              ...global.EditorWorkflow.styleItems('transfer', line, values =>
                App.update(project => state.changeLine(project, line.identifier, values)),
              ),
              ids.length > 1 ? { type: 'separator' } : null,
              idx > 0 ? {
                id: 'tf-line-swap-prev',
                label: '与上一条线路互换',
                action: () => swapLines(line.identifier, ids[idx - 1]),
              } : null,
              idx >= 0 && idx < ids.length - 1 ? {
                id: 'tf-line-swap-next',
                label: '与下一条线路互换',
                action: () => swapLines(line.identifier, ids[idx + 1]),
              } : null,
              { type: 'separator' },
              {
                id: 'tf-deselect',
                label: '取消选择',
                shortcut: 'Esc',
                action: () => select(),
              },
            ],
          };
        }

        if (target.kind === 'arrow') {
          const direction = state.board(App.state).directions[target.identifier];
          const canTurn = global.SignDirections.canTurn(direction);
          const turnBy = step => {
            const cur = state.board(App.state).directions[target.identifier];
            const next = global.SignDirections.turn(cur, step);
            if (next) setDirection(next);
          };
          return {
            title,
            subtitle: state.directions[direction] || '方向',
            items: [
              canTurn ? {
                type: 'strip',
                label: '旋转箭头',
                keepOpen: true,
                items: [
                  { id: 'tf-arrow-ccw', label: '−45°', controlIcon: 'turn-counterclockwise', title: '逆时针转向 45°', action: () => turnBy(-1) },
                  { id: 'tf-arrow-180', label: '180°', title: '反向 180°', action: () => turnBy(4) },
                  { id: 'tf-arrow-cw', label: '+45°', controlIcon: 'turn-clockwise', title: '顺时针转向 45°', action: () => turnBy(1) },
                ],
              } : null,
              {
                type: 'strip',
                label: '常用方向',
                keepOpen: true,
                items: [
                  { id: 'tf-dir-left', label: '←', title: '向左', active: direction === 'left', action: () => setDirection('left') },
                  { id: 'tf-dir-up', label: '↑', title: '向上', active: direction === 'up', action: () => setDirection('up') },
                  { id: 'tf-dir-right', label: '→', title: '向右', active: direction === 'right', action: () => setDirection('right') },
                  { id: 'tf-dir-down', label: '↓', title: '向下', active: direction === 'down', action: () => setDirection('down') },
                ],
              },
              ...buildGroupPlacementStrips(),
              { type: 'separator' },
              {
                id: 'tf-deselect',
                label: '取消选择',
                shortcut: 'Esc',
                action: () => select(),
              },
            ],
          };
        }

        const group = currentGroups.find(item => item.identifier === target.identifier);
        return {
          title,
          subtitle: '换乘文字',
          items: [
            ...(group ? group.lines.map(line => {
              const display = state.displayLine(App.state, line);
              return {
                id: 'tf-label-line-' + line.identifier,
                label: '选中 ' + lineTitle(display),
                swatch: display.color,
                action: () => {
                  select('line:' + line.identifier);
                },
              };
            }) : []),
            ...buildGroupPlacementStrips(),
            { type: 'separator' },
            {
              id: 'tf-deselect',
              label: '取消选择',
              shortcut: 'Esc',
              action: () => select(),
            },
          ],
        };
      };
    }

    function buildArrangementStrip() {
      const mode = App.state.mode;
      const board = state.board(App.state);
      const arrangementNames = mode === 'separate'
        ? { '1': '单线', '1+1': '1+1', '1+2': '1+2', '2+1': '2+1' }
        : { '1': '一条线路', '2': '两条线路' };
      return {
        type: 'strip',
        label: '线路分组',
        keepOpen: true,
        items: Object.entries(arrangementNames).map(([value, label]) => ({
          id: 'tf-arr-' + value,
          label,
          active: board.arrangement === value,
          action: () => {
            if (changeSettings({ arrangement: value })) notice('已切换线路分组（' + label + '）', 'success');
          },
        })),
      };
    }

    // 1. 预设卡片
    Menu.register(({ target }) => {
      if (workspace.hidden) return null;
      const card = target.closest('#transfer-preset-list .platform-preset[data-preset-id]');
      if (!card) return null;
      const presetId = card.dataset.presetId;
      const record = (readPresets() || []).find(item => item.id === presetId);
      if (!record) return null;
      return {
        title: record.name,
        subtitle: '换乘预设',
        items: [
          {
            id: 'tf-preset-load',
            label: '载入此预设',
            controlIcon: 'preset',
            action: () => card.querySelector('.preset-load')?.click(),
          },
          { type: 'separator' },
          {
            id: 'tf-preset-delete',
            label: '删除预设…',
            controlIcon: 'delete',
            danger: true,
            action: () => card.querySelector('.preset-remove')?.click(),
          },
        ],
      };
    }, 55);

    // 2. 换乘元素（画布或左栏/右栏中的线路与箭头项）
    Menu.register(({ target }) => {
      if (workspace.hidden) return null;
      const el = target.closest('[data-transfer-element], [data-select-transfer]');
      if (!el || !workspace.contains(el)) return null;
      const key = el.dataset.transferElement || el.dataset.selectTransfer;
      if (!key) return null;
      select(key);
      return buildElementMenu(key);
    }, 52);

    // 3. 牌面空白处（去掉与页眉重复的版式切换器）
    Menu.register(({ target }) => {
      if (workspace.hidden || !paper.contains(target)) return null;
      return () => ({
        title: '换乘标识牌面',
        subtitle: state.modeNames[App.state.mode],
        items: [
          buildArrangementStrip(),
          { type: 'separator' },
          { id: 'tf-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: undoButton.disabled, action: () => restore('undo', 'redo') },
          { id: 'tf-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: redoButton.disabled, action: () => restore('redo', 'undo') },
          selected ? { id: 'tf-back', label: '返回标识牌设置', shortcut: 'Esc', action: () => select() } : null,
          { id: 'tf-save-preset', label: '存为换乘预设…', controlIcon: 'preset', action: () => savePreset() },
        ],
      });
    }, 45);

    // 4. 预览工具栏
    Menu.register(({ target }) => {
      if (workspace.hidden || !target.closest('#transfer-preview .preview-toolbar')) return null;
      return () => ({
        title: '换乘预览栏',
        subtitle: scene ? scene.width + ' × ' + scene.height : undefined,
        items: [
          { id: 'tf-tb-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: undoButton.disabled, action: () => restore('undo', 'redo') },
          { id: 'tf-tb-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: redoButton.disabled, action: () => restore('redo', 'undo') },
        ],
      });
    }, 25);

    // 5. 画布外空白处
    Menu.register(({ target }) => {
      if (workspace.hidden || !target.closest('#transfer-preview')) return null;
      return () => ({
        title: '换乘标识画布',
        subtitle: scene ? scene.width + ' × ' + scene.height : undefined,
        items: [
          ...Menu.buildZoomItems(previewZoom),
          { type: 'separator' },
          { id: 'tf-cv-undo', label: '撤销', controlIcon: 'undo', shortcut: 'Ctrl+Z', disabled: undoButton.disabled, action: () => restore('undo', 'redo') },
          { id: 'tf-cv-redo', label: '重做', controlIcon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: redoButton.disabled, action: () => restore('redo', 'undo') },
          selected ? { id: 'tf-cv-deselect', label: '取消选择', shortcut: 'Esc', action: () => select() } : null,
        ],
      });
    }, 20);
  }
  registerContextMenus();

  const loader = global.EditorLoader ? global.EditorLoader.createSession({
    editor: 'transfer',
    stages: [
      { id: 'fonts', label: '换乘标识字体', weight: 75, detail: '等待中' },
      { id: 'workspace', label: '版式与画布渲染', weight: 25, detail: '等待中' },
    ],
  }) : null;
  render();
  const transferFontSpecs = [
    { css: '400 20px MiSans', key: 'zh400', label: 'MiSans 常规' },
    { css: '400 20px Frutiger', key: 'num400', label: 'Frutiger 编号' },
  ];
  const transferSampleText = '换乘 号线 Transfer Line 0123456789/' +
    Object.values(App.state.boards || {}).flatMap(b => (b.lines || []).map(l => (l.name || '') + (l.englishName || ''))).join('');
  autosave = App.autosave = global.SignProjectDialog.init(App, {
    editor: 'transfer', graphic: vector, notice, exportProject,
    fileInput: element('transfer-project-import-file'), deserialize: readProject,
    library: global.SignProjects.createLibrary({
      databaseName: 'public-transfer-projects', legacyKey: storageKey, legacyName: '原有换乘项目',
      createDefault: state.create, serialize: state.serialize, deserialize: state.deserialize,
      describe: project => {
        const firstLine = state.groups(project)[0]?.lines[0];
        return {
          mode: project.mode,
          arrangement: state.board(project).arrangement,
          color: firstLine ? state.displayLine(project, firstLine).color : undefined,
        };
      },
    }),
    formatDetails: project => {
      const arrangementLabels = project.mode === 'separate'
        ? { '1': '单线路', '1+1': '1 + 1', '1+2': '1 + 2', '2+1': '2 + 1' }
        : { '1': '一条线路', '2': '两条线路' };
      const modeLabel = state.modeNames?.[project.mode] || descriptions[project.mode] || '';
      return modeLabel + ' · ' + (arrangementLabels[project.arrangement] || project.arrangement);
    },
    drawThumbnail: async (project, signal) => {
      await App.ready;
      signal.throwIfAborted();
      const graphic = document.createElementNS(global.SignCore.SVG_NS, 'svg');
      const layout = drawing.layout(project, App.measure);
      drawing.draw(graphic, layout, true);
      return { drawing: graphic, size: layout, usedFonts: layout.usedFonts, fontOptions: { scene: layout } };
    },
  });
  // 刷新或切换编辑器时，浏览器可能在数据库事务完成前关闭页面。
  const recoveryKey = 'transfer-project-pending';
  global.addEventListener('pagehide', () => {
    const manager = App.projects;
    if (!manager?.current || !manager.pending || element('transfer-save').dataset.saveState === 'conflict') return;
    try {
      const { id, revision } = manager.current;
      global.sessionStorage.setItem(recoveryKey, JSON.stringify({ id, revision, data: state.serialize(App.state) }));
    } catch {
      notice('无法暂存未保存的修改，请先备份项目', 'warning');
    }
  });
  async function recoverProject() {
    await autosave.ready;
    const manager = App.projects;
    if (!manager?.current) return;
    let source;
    try { source = global.sessionStorage.getItem(recoveryKey); } catch { return; }
    if (!source) return;
    workspace.inert = true;
    try {
      const saved = JSON.parse(source);
      if (!saved) return;
      const previous = await manager.read(saved.id);
      if (previous?.data !== saved.data) {
        const project = state.deserialize(saved.data);
        if (previous?.revision === saved.revision && manager.current.id === saved.id) {
          App.update(() => project, null, { activateProject: true });
          manager.schedule();
          await manager.flush();
        } else {
          await manager.create('恢复的换乘项目', project);
          notice('原项目已更改，已将未保存的内容恢复为副本', 'warning');
        }
      }
      global.sessionStorage.removeItem(recoveryKey);
    } catch {
      notice('未能恢复上次暂存的换乘项目，请检查浏览器存储空间', 'warning');
    } finally {
      workspace.inert = false;
    }
  }
  const fonts = (loader
    ? loader.loadFonts(transferFontSpecs, {
        sampleText: transferSampleText,
        stageId: 'fonts',
        onLateReady: () => {
          App.measure = global.SignCore.createCanvasMeasurer();
          render();
          notice('换乘标识字体已就绪，已按真实字形重新排版', 'success');
        },
      })
    : Promise.all([
        document.fonts.load('400 20px MiSans', transferSampleText),
        document.fonts.load('400 20px Frutiger', '0123456789/'),
      ]).then(() => true)
  );
  App.ready = Promise.all([fonts, recoverProject()]).then(([fontsReady]) => {
    if (loader) loader.setStage('workspace', 'active', 0.6, '重新测量并绘制', '正在渲染换乘标识…');
    App.measure = global.SignCore.createCanvasMeasurer();
    render();
    if (global.SignFontManager) {
      global.SignFontManager.watchFontUpdates(() => {
        App.measure = global.SignCore.createCanvasMeasurer();
        render();
      });
    }
    if (loader) {
      loader.setStage('workspace', 'done', 1, '界面已就绪');
      loader.finish('准备就绪');
    }
    if (!fontsReady) notice('部分字体加载较慢，将在后台继续重试；也可在「设置」导入本机字体', 'warning');
  }).catch(() => {
    loader?.finish('使用备用字体继续');
    notice('字体加载失败，预览使用备用字体', 'warning');
  });
  if (typeof global.dispatchEvent === 'function' && typeof global.Event === 'function') {
    global.dispatchEvent(new global.Event('editor-app-ready'));
  }
})(window);
