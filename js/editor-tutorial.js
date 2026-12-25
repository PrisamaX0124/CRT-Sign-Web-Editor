(function (window) {
  'use strict';

  const document = window.document;
  const preferences = window.EditorPreferences;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const AUTO_ADVANCE_MS = 850;
  const CHECK_INTERVAL_MS = 180;

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(value, maximum));
  }

  function clampTargetRect(rect, viewportWidth, viewportHeight, containerRect) {
    const minLeft = containerRect ? Math.max(0, containerRect.left) : 0;
    const minTop = containerRect ? Math.max(0, containerRect.top) : 0;
    const maxRight = containerRect ? Math.min(viewportWidth, containerRect.right) : viewportWidth;
    const maxBottom = containerRect ? Math.min(viewportHeight, containerRect.bottom) : viewportHeight;
    const left = clamp(rect.left, minLeft, maxRight);
    const top = clamp(rect.top, minTop, maxBottom);
    const right = clamp(rect.right, left, maxRight);
    const bottom = clamp(rect.bottom, top, maxBottom);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function buildSpotlightPath(viewportWidth, viewportHeight, rect, padding = 6, radius = 10) {
    const outer = `M 0 0 H ${viewportWidth} V ${viewportHeight} H 0 Z`;
    if (!rect || rect.width <= 0 || rect.height <= 0) return outer;
    const x = clamp(rect.left - padding, 2, viewportWidth - 2);
    const y = clamp(rect.top - padding, 2, viewportHeight - 2);
    const right = clamp(rect.right + padding, x, viewportWidth - 2);
    const bottom = clamp(rect.bottom + padding, y, viewportHeight - 2);
    const w = Math.max(0, right - x);
    const h = Math.max(0, bottom - y);
    const r = Math.min(radius, w / 2, h / 2);
    return `${outer} M ${x + r} ${y} H ${x + w - r} a ${r} ${r} 0 0 1 ${r} ${r} V ${y + h - r} a ${r} ${r} 0 0 1 ${-r} ${r} H ${x + r} a ${r} ${r} 0 0 1 ${-r} ${-r} V ${y + r} a ${r} ${r} 0 0 1 ${r} ${-r} Z`;
  }

  function computeBubblePosition({ bounds, bubbleWidth, bubbleHeight, viewportWidth, viewportHeight, preferredSide, avoidRect }) {
    const margin = 12;
    const gap = 14;
    const avoidGap = 12;
    const centerLeft = bounds.left + bounds.width / 2;
    const centerTop = bounds.top + bounds.height / 2;
    const fitsRight = bounds.right + gap + bubbleWidth <= viewportWidth - margin;
    const fitsLeft = bounds.left - gap - bubbleWidth >= margin;
    const fitsBelow = bounds.bottom + gap + bubbleHeight <= viewportHeight - margin;
    const fitsAbove = bounds.top - gap - bubbleHeight >= margin;

    let side;
    if (preferredSide === 'right' && fitsRight) side = 'right';
    else if (preferredSide === 'left' && fitsLeft) side = 'left';
    else if (preferredSide === 'below' && fitsBelow) side = 'below';
    else if (preferredSide === 'above' && fitsAbove) side = 'above';
    else if (fitsBelow) side = 'below';
    else if (fitsAbove) side = 'above';
    else if (fitsRight) side = 'right';
    else if (fitsLeft) side = 'left';
    else side = bounds.top > viewportHeight - bounds.bottom ? 'above' : 'below';

    let left;
    let top;
    let pointer;
    if (side === 'right' || side === 'left') {
      left = side === 'right' ? bounds.right + gap : bounds.left - gap - bubbleWidth;
      left = clamp(left, margin, viewportWidth - bubbleWidth - margin);
      top = clamp(centerTop - bubbleHeight / 2, margin, viewportHeight - bubbleHeight - margin);
      if (avoidRect && avoidRect.width > 0 && avoidRect.height > 0) {
        const overlapsX = left < avoidRect.right + avoidGap && left + bubbleWidth > avoidRect.left - avoidGap;
        const overlapsY = top < avoidRect.bottom + avoidGap && top + bubbleHeight > avoidRect.top - avoidGap;
        if (overlapsX && overlapsY) {
          const aboveFits = avoidRect.top - avoidGap - bubbleHeight >= margin;
          const belowTop = avoidRect.bottom + avoidGap;
          const belowFits = belowTop + bubbleHeight <= viewportHeight - margin;
          if (aboveFits) {
            const maxAbove = avoidRect.top - avoidGap - bubbleHeight;
            const preferredTop = Math.max(margin, bounds.top + 12);
            top = clamp(Math.min(maxAbove, preferredTop), margin, maxAbove);
          } else if (belowFits) {
            top = clamp(belowTop, belowTop, viewportHeight - bubbleHeight - margin);
          } else {
            const aboveSpace = avoidRect.top - margin;
            const belowSpace = viewportHeight - margin - avoidRect.bottom;
            top = aboveSpace >= belowSpace ? margin : viewportHeight - bubbleHeight - margin;
          }
        }
      }
      const anchorY = bounds.height > bubbleHeight
        ? clamp(top + bubbleHeight / 2, bounds.top + 24, Math.max(bounds.top + 24, bounds.bottom - 24))
        : centerTop;
      pointer = clamp(anchorY - top, 24, Math.max(24, bubbleHeight - 24));
    } else {
      left = clamp(centerLeft - bubbleWidth / 2, margin, viewportWidth - bubbleWidth - margin);
      top = side === 'below' ? bounds.bottom + gap : bounds.top - gap - bubbleHeight;
      top = clamp(top, margin, viewportHeight - bubbleHeight - margin);
      pointer = clamp(centerLeft - left, 24, Math.max(24, bubbleWidth - 24));
    }
    return { side, left, top, pointer };
  }

  function countGuidanceElements() {
    const rows = window.App?.state?.rows;
    if (!Array.isArray(rows)) return 0;
    return rows.reduce((sum, row) => sum + (row.elements?.length || 0), 0);
  }

  function lastGuidanceElementId() {
    const rows = window.App?.state?.rows || [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const elements = rows[i].elements;
      if (elements && elements.length) return elements[elements.length - 1].id;
    }
    return null;
  }

  function transferSelectionKey() {
    const active = document.querySelector('#transfer-sign [data-transfer-element][aria-pressed="true"]')
      || document.querySelector('#transfer-groups [data-select-transfer][aria-pressed="true"]');
    return active ? (active.dataset.transferElement || active.dataset.selectTransfer || 'selected') : '';
  }

  function activePropertyTab(panelSelector) {
    const active = document.querySelector(panelSelector + ' [data-property-tab-button][aria-selected="true"]');
    return active ? active.dataset.propertyTabButton : '';
  }

  function ensureEditPropertyTab(panelSelector) {
    const editTab = document.querySelector(panelSelector + ' [data-property-tab-button="edit"]');
    if (editTab && !editTab.hidden && editTab.getAttribute('aria-selected') !== 'true') editTab.click();
  }

  const tutorials = {
    guidance: {
      name: '导向标识',
      subtitle: '跟着动手操作 5 步，快速掌握元素拼装、自由对齐、属性编辑与高清导出。',
      steps: [
        {
          id: 'add-element',
          shortLabel: '添加元素',
          selector: '#palette',
          preferredSide: 'right',
          title: '添加第一个元素',
          description: '导向标识由多块元素横向拼装而成，点击或拖入画布即可落位。',
          interactive: true,
          autoAdvance: true,
          task: '点击左侧任意元素卡片（或拖到牌面上），添加第一个元素',
          doneText: '做得好！元素已放到牌面上。',
          prepare() {
            window.EditorPanels?.expand('left-panel');
            const tab = document.getElementById('palette-tab-elements');
            if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
            const palette = document.getElementById('palette');
            if (palette) palette.scrollTop = 0;
          },
          snapshot: () => countGuidanceElements(),
          check: before => countGuidanceElements() > before,
        },
        {
          id: 'select-element',
          shortLabel: '选中调整',
          selector: () => {
            const nodes = document.querySelectorAll('#sign-svg [data-element-id]');
            return nodes.length ? nodes[nodes.length - 1] : document.querySelector('#canvas-wrap');
          },
          preferredSide: 'below',
          title: '点选元素与自由拖动',
          description: '选中后可左右自由拖动，靠近中线或其他元素时会自动吸附参考线。',
          interactive: true,
          autoAdvance: true,
          task: () => {
            if (!countGuidanceElements()) return '先点击下方「放入示例元素」，再点选牌面上的元素';
            return window.App?.selection?.elementId
              ? '拖动已选中的元素，或点击牌面上的其他元素'
              : '点击高亮的牌面元素选中它（也可顺手左右拖动试试）';
          },
          doneText: '已选中元素！接下来去右侧修改内容与样式。',
          helper: () => {
            if (countGuidanceElements()) return null;
            return {
              label: '放入示例元素',
              action() {
                if (!window.App || !window.SignState) return;
                const sample = window.SignState.createElement('bilingual-text', { textZh: '人民广场', textEn: 'People\'s Square' });
                window.App.update(sign => window.SignState.addElement(sign, sign.rows[sign.rows.length - 1].id, sample));
              },
            };
          },
          snapshot: () => ({ selected: window.App?.selection?.elementId || null, state: window.App?.state }),
          check: before => {
            const selected = window.App?.selection?.elementId || null;
            return (Boolean(selected) && selected !== before.selected)
              || (Boolean(selected) && window.App?.state !== before.state);
          },
        },
        {
          id: 'edit-properties',
          shortLabel: '编辑属性',
          selector: '#right-panel-body',
          preferredSide: 'left',
          title: '修改文字、配色与尺寸',
          description: '选中元素时修改文字、线路号或图标；点画布空白处返回整牌行高与灰框设置。',
          interactive: true,
          autoAdvance: false,
          task: '试着修改右侧的文字、线路号、颜色或行高，牌面会实时更新',
          doneText: '牌面已实时更新！可继续微调，满意后点「下一步」。',
          prepare() {
            window.EditorPanels?.expand('right-panel');
            if (!window.App?.selection?.elementId) {
              const id = lastGuidanceElementId();
              if (id) window.App.select(id);
            }
            ensureEditPropertyTab('#right-panel');
          },
          snapshot: () => window.App?.state,
          check: before => window.App?.state !== before,
        },
        {
          id: 'rows-and-view',
          shortLabel: '增行缩放',
          selector: '#add-row-btn',
          preferredSide: 'above',
          title: '多行排版与缩放视图',
          description: '多行导向牌支持跨行拖放元素和整行排序；滚轮可缩放画布，Shift + 滚轮横移。',
          interactive: true,
          autoAdvance: true,
          task: '点击「＋ 添加行」新增一行（或用右下角控件调整画布缩放）',
          doneText: '新行已就绪！随时可以把元素拖到不同行排版。',
          snapshot: () => ({
            rows: window.App?.state?.rows?.length || 0,
            zoom: document.querySelector('#guidance-zoom select')?.value || '',
          }),
          check: before => (window.App?.state?.rows?.length || 0) > before.rows
            || (document.querySelector('#guidance-zoom select')?.value || '') !== before.zoom,
        },
        {
          id: 'export-guidance',
          shortLabel: '导出成品',
          selector: '#right-panel .image-export',
          preferredSide: 'left',
          title: '导出成品与随时撤销',
          description: '支持多倍率 PNG、一键复制、矢量 SVG 与图床上传，所有改动会自动保存。',
          interactive: false,
          tips: ['PNG 1×/2×/4×', '一键复制 PNG', '矢量 SVG', 'Ctrl+Z 撤销'],
          prepare() {
            window.EditorPanels?.expand('right-panel');
          },
        },
      ],
    },
    transfer: {
      name: '换乘标识',
      subtitle: '跟着动手操作 5 步，掌握双版式切换、线路分组、底纹配色与预设保存。',
      steps: [
        {
          id: 'switch-mode',
          shortLabel: '切换版式',
          selector: '#transfer-modes',
          preferredSide: 'below',
          title: '体验两套独立版式',
          description: '版式 A 共用一组箭头与文字，版式 B 支持上下分组，两套版式各自独立保存。',
          interactive: true,
          autoAdvance: true,
          task: () => window.App?.state?.mode === 'separate'
            ? '点击页眉中的「版式 A」切换看看共用箭头版式'
            : '点击页眉中的「版式 B」看看上下分组版式',
          doneText: '已切换版式！两套版式数据独立保存，互不覆盖。',
          snapshot: () => window.App?.state?.mode,
          check: before => window.App?.state?.mode !== before,
        },
        {
          id: 'switch-arrangement',
          shortLabel: '线路分组',
          selector: '#transfer-arrangements',
          preferredSide: 'right',
          title: '一键变换线路分组',
          description: '按换乘方向选择单线或上下组合，牌面会自动重排色带、斜杠与换乘文字。',
          interactive: true,
          autoAdvance: true,
          task: '点击左侧任意另一个分组按钮，观察牌面自动重排',
          doneText: '分组已切换！牌面已按新结构重新排版。',
          prepare() {
            window.EditorPanels?.expand('transfer-content');
            const tab = document.querySelector('[data-transfer-library="elements"]');
            if (tab && tab.getAttribute('aria-pressed') !== 'true') tab.click();
          },
          snapshot: () => {
            const state = window.App?.state;
            return state ? state.boards?.[state.mode]?.arrangement : '';
          },
          check: before => {
            const state = window.App?.state;
            return (state ? state.boards?.[state.mode]?.arrangement : '') !== before;
          },
        },
        {
          id: 'select-transfer-item',
          shortLabel: '点选元素',
          selector: '.transfer-paper',
          preferredSide: 'below',
          title: '直接点选牌面元素',
          description: '画布上的彩色线路条、箭头和双语文字都能直接点选，并在附近弹出快捷工具栏。',
          interactive: true,
          autoAdvance: true,
          task: '点击牌面上的彩色线路条或箭头（也可点左侧元素列表）',
          doneText: '已选中牌面元素！接下来在右侧改改线路号或底纹。',
          snapshot: () => transferSelectionKey(),
          check: before => {
            const current = transferSelectionKey();
            return Boolean(current) && current !== before;
          },
        },
        {
          id: 'edit-transfer-line',
          shortLabel: '线路与底纹',
          selector: '#transfer-property-scroll',
          preferredSide: 'left',
          title: '自动配色与线路底纹',
          description: '输入数字自动匹配城市配色，也可以输入文字线路，或在「外观」开启线路底纹。',
          interactive: true,
          autoAdvance: false,
          task: '修改线路编号/名称或方向，也可以切到「外观」试试底纹',
          doneText: '牌面已实时更新！满意后点「下一步」继续。',
          prepare() {
            window.EditorPanels?.expand('transfer-properties');
            if (!transferSelectionKey()) {
              document.querySelector('#transfer-groups [data-select-line]')?.click();
            }
            ensureEditPropertyTab('#transfer-properties');
          },
          snapshot: () => ({
            state: window.App?.state,
            tab: activePropertyTab('#transfer-properties'),
          }),
          check: before => window.App?.state !== before.state
            || activePropertyTab('#transfer-properties') !== before.tab,
        },
        {
          id: 'export-transfer',
          shortLabel: '导出与预设',
          selector: '#transfer-properties .image-export',
          preferredSide: 'left',
          title: '导出图片与保存预设',
          description: '底部可导出 PNG/SVG、复制或上传图床；「项目」中可将两套版式一起存为预设。',
          interactive: false,
          tips: ['PNG 1×/2×/4×', '一键复制 PNG', '双版式预设', 'Ctrl+Z 撤销'],
          prepare() {
            window.EditorPanels?.expand('transfer-properties');
          },
        },
      ],
    },
    platform: {
      name: '站台标识',
      subtitle: '试着添加站点、切换版式，再批量导出全线标识牌。',
      steps: [
        {
          id: 'add-station',
          shortLabel: '添加站点',
          selector: '.station-list-actions',
          preferredSide: 'right',
          title: '添加站点，搭建线路',
          description: '可逐站添加，或点「批量编辑」一次性粘贴整条线路的中英文站名与换乘。',
          interactive: true,
          autoAdvance: true,
          task: '点击「＋ 添加站点」新增一站（拖动列表卡片可调站序）',
          doneText: '已添加站点。接下来试试切换版式。',
          prepare() {
            window.EditorPanels?.expand('platform-content');
            const tab = document.querySelector('[data-library="stations"]');
            if (tab && tab.getAttribute('aria-pressed') !== 'true') tab.click();
          },
          snapshot: () => window.App?.state?.stations?.length || 0,
          check: before => (window.App?.state?.stations?.length || 0) > before,
        },
        {
          id: 'switch-platform-mode',
          shortLabel: '切换版式',
          selector: '.editor-header .mode-tabs',
          preferredSide: 'below',
          title: '四种版式共用同一份站点资料',
          description: '选择「本站信息」后，可切换横向和纵向，纵向可调高度。',
          interactive: true,
          autoAdvance: true,
          task: '点顶部的其他版式',
          doneText: '版式已切换！所有站点和换乘信息都已自动同步。',
          snapshot: () => window.App?.state?.mode,
          check: before => window.App?.state?.mode !== before,
        },
        {
          id: 'select-station',
          shortLabel: '选择与本站',
          selector: '#station-list',
          preferredSide: 'right',
          title: '选择站点与设为「本站」',
          description: '单击站点可在右侧改名和加换乘，点卡片右侧的定位图标可将该站设为「本站」。',
          interactive: true,
          autoAdvance: true,
          task: '点击列表中的站点选中它，或点定位图标切换「本站」',
          doneText: '已定位站点！接下来去右侧改改站名或添加换乘线路。',
          prepare() {
            window.EditorPanels?.expand('platform-content');
            const tab = document.querySelector('[data-library="stations"]');
            if (tab && tab.getAttribute('aria-pressed') !== 'true') tab.click();
          },
          snapshot: () => ({
            selected: window.App?.selectedKey || null,
            current: window.App?.state?.currentId || null,
          }),
          check: before => (Boolean(window.App?.selectedKey) && window.App.selectedKey !== before.selected)
            || window.App?.state?.currentId !== before.current,
        },
        {
          id: 'edit-station',
          shortLabel: '站名与换乘',
          selector: '#property-scroll',
          preferredSide: 'left',
          title: '编辑站名与换乘线路',
          description: '支持编辑中英文站名、编号，并可添加最多 6 条数字或文字换乘线路。',
          interactive: true,
          autoAdvance: false,
          task: '试着修改中英文站名，或在「换乘线路」输入线路号点击添加',
          doneText: '站台牌面已实时更新！满意后点「下一步」继续。',
          prepare() {
            window.EditorPanels?.expand('platform-properties');
            if (!window.App?.selectedKey && window.App?.state?.currentId) {
              window.App.select(window.App.state.currentId);
            }
            ensureEditPropertyTab('#platform-properties');
          },
          snapshot: () => window.App?.state,
          check: before => window.App?.state !== before,
        },
        {
          id: 'export-platform',
          shortLabel: '导出与批量',
          selector: '#platform-properties .image-export',
          preferredSide: 'left',
          title: '单张导出与全线批量打包',
          description: '支持 PNG/SVG 导出、一键复制与上传图床；点「批量生成」可整线打包 ZIP。',
          interactive: false,
          tips: ['PNG 1×/2×/4×', '一键复制 PNG', '全线批量打包 ZIP', 'Ctrl+Z 撤销'],
          prepare() {
            window.EditorPanels?.expand('platform-properties');
          },
        },
      ],
    },
  };

  window.EditorTutorial = {
    getCurriculum(editorName) {
      return tutorials[editorName] || null;
    },
    clampTargetRect,
    buildSpotlightPath,
    computeBubblePosition,
  };

  const editor = document.body?.dataset?.editor;
  const tutorial = tutorials[editor];
  const trigger = document.querySelector?.('[data-open-tutorial]');
  if (!tutorial || !trigger) return;

  const header = trigger.closest('.editor-header');
  const preview = document.querySelector('.editor-choices [aria-current] img');

  const welcome = document.createElement('dialog');
  welcome.className = 'tutorial-welcome';
  welcome.setAttribute('aria-labelledby', 'tutorial-title');
  const roadmapHtml = tutorial.steps.map((item, idx) =>
    `<li><span class="tutorial-roadmap-index">${idx + 1}</span><span>${item.shortLabel}</span></li>`,
  ).join('');
  welcome.innerHTML = `
    <div class="tutorial-art"><img alt=""></div>
    <div class="tutorial-intro">
      <span class="tutorial-eyebrow">互动上手指南 · 共 ${tutorial.steps.length} 步</span>
      <h2 id="tutorial-title"></h2>
      <p class="tutorial-subtitle"></p>
      <ol class="tutorial-roadmap" aria-label="教程步骤预览">${roadmapHtml}</ol>
      <p class="tutorial-safety-note">每步都会高亮真实控件引导动手操作，完成后可一键还原练习改动。</p>
      <div class="tutorial-actions">
        <button type="button" class="btn" data-tutorial-skip>暂不查看</button>
        <button type="button" class="btn btn-primary" data-tutorial-start autofocus>开始动手教程</button>
      </div>
    </div>`;
  if (preview) welcome.querySelector('img').src = preview.src;
  welcome.querySelector('h2').textContent = tutorial.name + '入门';
  welcome.querySelector('.tutorial-subtitle').textContent = tutorial.subtitle;

  const avoidSelectors = {
    guidance: '#canvas-wrap',
    transfer: '.transfer-paper',
    platform: '#platform-paper',
  };

  // 使用 HTML 容器承载 SVG 遮罩，确保 hidden 属性在所有浏览器下都真正隐藏遮罩层。
  const spotlight = document.createElement('div');
  spotlight.className = 'tutorial-spotlight';
  spotlight.setAttribute('aria-hidden', 'true');
  spotlight.hidden = true;
  const spotlightSvg = document.createElementNS(SVG_NS, 'svg');
  spotlightSvg.setAttribute('class', 'tutorial-spotlight-svg');
  const spotlightPath = document.createElementNS(SVG_NS, 'path');
  spotlightPath.setAttribute('fill-rule', 'evenodd');
  spotlightSvg.append(spotlightPath);
  spotlight.append(spotlightSvg);

  const ring = document.createElement('div');
  ring.className = 'tutorial-target-ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.hidden = true;

  const bubble = document.createElement('div');
  bubble.className = 'tutorial-bubble';
  bubble.setAttribute('popover', 'manual');
  bubble.setAttribute('role', 'dialog');
  bubble.setAttribute('aria-labelledby', 'tutorial-step-title');
  bubble.setAttribute('aria-describedby', 'tutorial-step-description');
  bubble.innerHTML = `
    <div class="tutorial-bubble-heading">
      <div class="tutorial-meta">
        <span class="tutorial-progress"></span>
        <div class="tutorial-dots" role="group" aria-label="步骤进度"></div>
      </div>
      <button type="button" class="icon-btn tutorial-close" aria-label="结束教程" title="结束教程">×</button>
    </div>
    <h2 id="tutorial-step-title" tabindex="-1"></h2>
    <p id="tutorial-step-description"></p>
    <div class="tutorial-task" data-task-state="pending" hidden>
      <div class="tutorial-task-head">
        <span class="tutorial-task-badge" aria-hidden="true"></span>
        <strong class="tutorial-task-label"></strong>
      </div>
      <p class="tutorial-task-text"></p>
      <button type="button" class="btn tutorial-helper-btn" hidden></button>
    </div>
    <ul class="tutorial-tips" hidden></ul>
    <div class="tutorial-actions">
      <button type="button" class="btn" data-tutorial-back>上一步</button>
      <button type="button" class="btn tutorial-restore-btn" data-tutorial-restore hidden>还原练习改动</button>
      <button type="button" class="btn btn-primary" data-tutorial-next>下一步</button>
    </div>`;
  document.body.append(spotlight, ring, welcome, bubble);

  const progress = bubble.querySelector('.tutorial-progress');
  const dotsHost = bubble.querySelector('.tutorial-dots');
  const stepTitle = bubble.querySelector('h2');
  const description = bubble.querySelector('#tutorial-step-description');
  const taskBox = bubble.querySelector('.tutorial-task');
  const taskLabel = bubble.querySelector('.tutorial-task-label');
  const taskText = bubble.querySelector('.tutorial-task-text');
  const helperButton = bubble.querySelector('.tutorial-helper-btn');
  const tipsList = bubble.querySelector('.tutorial-tips');
  const back = bubble.querySelector('[data-tutorial-back]');
  const restoreButton = bubble.querySelector('[data-tutorial-restore]');
  const next = bubble.querySelector('[data-tutorial-next]');

  const dotButtons = tutorial.steps.map((item, idx) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'tutorial-step-dot';
    dot.setAttribute('aria-label', `跳到第 ${idx + 1} 步：${item.shortLabel}`);
    dot.title = `${idx + 1}. ${item.shortLabel}`;
    dot.addEventListener('click', () => showStep(idx, true));
    dotsHost.append(dot);
    return dot;
  });

  let step = 0;
  let target = null;
  let guideOpen = false;
  let preTutorialState = null;
  let stepSnapshot = null;
  let stepDone = false;
  let helperAction = null;
  let autoAdvanceTimer = 0;
  let justAdvancedAt = 0;
  let checkTimer = 0;
  let checkFrame = 0;
  const completedSteps = new Set();
  const observer = new ResizeObserver(placeOverlays);

  function resolveText(value) {
    return typeof value === 'function' ? value() : value;
  }

  function resolveTarget(definition) {
    if (typeof definition.selector === 'function') return definition.selector();
    return document.querySelector(definition.selector);
  }

  function isReducedMotion() {
    return document.documentElement.dataset.editorMotion === 'reduced'
      || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  }

  function visibleContainerRect(element) {
    const panel = element.closest('.editor-left, .editor-right, .editor-center');
    return panel ? panel.getBoundingClientRect() : null;
  }

  function canvasAvoidRect(activeTarget) {
    const selector = avoidSelectors[editor];
    const graphic = selector ? document.querySelector(selector) : null;
    const rects = [];
    if (graphic && graphic.getClientRects().length
      && activeTarget !== graphic && !graphic.contains(activeTarget) && !activeTarget.contains(graphic)) {
      rects.push(graphic.getBoundingClientRect());
    }
    const toolbar = document.querySelector('.floating-toolbar:not([hidden])');
    if (toolbar && toolbar.getClientRects().length
      && activeTarget !== toolbar && !toolbar.contains(activeTarget)) {
      rects.push(toolbar.getBoundingClientRect());
    }
    if (!rects.length) return null;
    if (rects.length === 1) return rects[0];
    const left = Math.min(...rects.map(r => r.left));
    const top = Math.min(...rects.map(r => r.top));
    const right = Math.max(...rects.map(r => r.right));
    const bottom = Math.max(...rects.map(r => r.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function placeOverlays() {
    if (!guideOpen) return;
    const definition = tutorial.steps[step];
    if (!target || !target.isConnected || target.getBoundingClientRect().width === 0) {
      const refreshed = resolveTarget(definition);
      if (refreshed && refreshed !== target) {
        target?.removeAttribute('data-tutorial-target');
        target = refreshed;
        target.setAttribute('data-tutorial-target', '');
        observer.observe(target);
      }
    }
    if (!target) return;

    const frame = document.documentElement;
    const viewportWidth = frame.clientWidth;
    const viewportHeight = frame.clientHeight;
    const rawBounds = target.getBoundingClientRect();
    const bounds = clampTargetRect(rawBounds, viewportWidth, viewportHeight, visibleContainerRect(target));

    spotlightSvg.setAttribute('viewBox', `0 0 ${viewportWidth} ${viewportHeight}`);
    spotlightPath.setAttribute('d', buildSpotlightPath(viewportWidth, viewportHeight, bounds, 6, 10));

    const pad = 6;
    ring.style.left = clamp(bounds.left - pad, 2, viewportWidth - 2) + 'px';
    ring.style.top = clamp(bounds.top - pad, 2, viewportHeight - 2) + 'px';
    ring.style.width = Math.max(0, Math.min(viewportWidth - 4, bounds.width + pad * 2)) + 'px';
    ring.style.height = Math.max(0, Math.min(viewportHeight - 4, bounds.height + pad * 2)) + 'px';

    const preferredSide = definition.preferredSide
      || (target.closest('.editor-left') ? 'right' : target.closest('.editor-right') ? 'left' : undefined);
    const position = computeBubblePosition({
      bounds,
      bubbleWidth: bubble.offsetWidth,
      bubbleHeight: bubble.offsetHeight,
      viewportWidth,
      viewportHeight,
      preferredSide,
      avoidRect: canvasAvoidRect(target),
    });
    bubble.style.left = position.left + 'px';
    bubble.style.top = position.top + 'px';
    bubble.style.setProperty('--tutorial-pointer', position.pointer + 'px');
    bubble.dataset.side = position.side;
    if (!bubble.dataset.positioned) {
      bubble.getBoundingClientRect();
      bubble.dataset.positioned = 'true';
    }
  }

  function clearStepTimers() {
    if (autoAdvanceTimer) {
      window.clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = 0;
    }
    if (checkTimer) {
      window.clearInterval(checkTimer);
      checkTimer = 0;
    }
    if (checkFrame) {
      window.cancelAnimationFrame(checkFrame);
      checkFrame = 0;
    }
  }

  function clearTarget() {
    observer.disconnect();
    target?.removeAttribute('data-tutorial-target');
    target = null;
  }

  function syncDots() {
    dotButtons.forEach((dot, idx) => {
      dot.classList.toggle('is-current', idx === step);
      dot.classList.toggle('is-done', completedSteps.has(idx));
      if (idx === step) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });
  }

  function syncRestoreButton() {
    const isLast = step === tutorial.steps.length - 1;
    const hasEdits = Boolean(preTutorialState && window.App?.state && window.App.state !== preTutorialState);
    restoreButton.hidden = !(isLast && hasEdits);
  }

  function syncTaskUi(definition) {
    if (!definition.interactive) {
      taskBox.hidden = true;
      ring.dataset.state = 'info';
      next.classList.add('btn-primary');
      next.textContent = step === tutorial.steps.length - 1 ? '完成教程' : '下一步';
      return;
    }
    taskBox.hidden = false;
    taskBox.dataset.taskState = stepDone ? 'done' : 'pending';
    ring.dataset.state = stepDone ? 'done' : 'pending';
    taskLabel.textContent = stepDone ? '已完成' : '动手试试';
    taskText.textContent = stepDone ? resolveText(definition.doneText) : resolveText(definition.task);

    const helper = !stepDone && typeof definition.helper === 'function' ? definition.helper() : null;
    helperAction = helper ? helper.action : null;
    helperButton.hidden = !helper;
    if (helper) helperButton.textContent = helper.label;

    const isLast = step === tutorial.steps.length - 1;
    if (stepDone) {
      next.classList.add('btn-primary');
      next.textContent = isLast ? '完成教程' : '下一步';
    } else {
      next.classList.remove('btn-primary');
      next.textContent = isLast ? '完成教程' : '跳过此步';
    }
  }

  function completeCurrentStep() {
    if (!guideOpen || stepDone) return;
    const definition = tutorial.steps[step];
    stepDone = true;
    completedSteps.add(step);
    clearStepTimers();
    syncDots();
    syncTaskUi(definition);
    syncRestoreButton();
    placeOverlays();
    if (definition.autoAdvance && step < tutorial.steps.length - 1) {
      const targetStep = step + 1;
      const delay = isReducedMotion() ? 240 : AUTO_ADVANCE_MS;
      autoAdvanceTimer = window.setTimeout(() => {
        autoAdvanceTimer = 0;
        if (guideOpen && step === targetStep - 1) {
          justAdvancedAt = Date.now();
          showStep(targetStep, false);
        }
      }, delay);
    }
  }

  function evaluateStepProgress() {
    if (!guideOpen) return;
    const definition = tutorial.steps[step];
    syncRestoreButton();
    if (!definition.interactive || stepDone) return;
    if (definition.check(stepSnapshot)) {
      completeCurrentStep();
    } else {
      syncTaskUi(definition);
      placeOverlays();
    }
  }

  function scheduleCheck() {
    if (!guideOpen || checkFrame) return;
    checkFrame = window.requestAnimationFrame(() => {
      checkFrame = 0;
      evaluateStepProgress();
    });
  }

  function showStep(index, focusHeading = true) {
    clearStepTimers();
    clearTarget();
    step = clamp(index, 0, tutorial.steps.length - 1);
    const definition = tutorial.steps[step];
    definition.prepare?.();

    target = resolveTarget(definition);
    if (!target) return;
    const panel = target.closest('.editor-left, .editor-right');
    if (panel) window.EditorPanels?.expand(panel.id);
    target.setAttribute('data-tutorial-target', '');

    stepDone = completedSteps.has(step) && definition.interactive === true;
    stepSnapshot = definition.interactive ? definition.snapshot() : null;

    progress.textContent = `第 ${step + 1} 步，共 ${tutorial.steps.length} 步`;
    stepTitle.textContent = definition.title;
    description.textContent = definition.description;
    back.hidden = step === 0;

    if (Array.isArray(definition.tips) && definition.tips.length) {
      tipsList.replaceChildren(...definition.tips.map(tip => {
        const item = document.createElement('li');
        item.textContent = tip;
        return item;
      }));
      tipsList.hidden = false;
    } else {
      tipsList.hidden = true;
    }

    syncDots();
    syncTaskUi(definition);
    syncRestoreButton();

    spotlight.hidden = false;
    ring.hidden = false;
    placeOverlays();

    observer.observe(target);
    if (header) observer.observe(header);
    if (panel) observer.observe(panel);

    if (definition.interactive && !stepDone) {
      checkTimer = window.setInterval(evaluateStepProgress, CHECK_INTERVAL_MS);
    }

    if (focusHeading) {
      stepTitle.focus({ preventScroll: true });
    }
  }

  function openWelcome() {
    if (window.MobileLite?.isActive?.()) {
      window.MobileLite.openTutorial();
      return;
    }
    if (welcome.open || guideOpen || document.querySelector('dialog:modal, .modal-mask')) return;
    welcome.showModal();
  }

  function closeWelcome() {
    preferences.markTutorialSeen(editor);
    welcome.close();
  }

  function dismissWelcome() {
    closeWelcome();
    trigger.focus({ preventScroll: true });
  }

  function endGuide(completed = false) {
    guideOpen = false;
    clearStepTimers();
    delete bubble.dataset.positioned;
    clearTarget();
    spotlightPath.setAttribute('d', '');
    spotlight.hidden = true;
    ring.hidden = true;
    if (bubble.matches(':popover-open')) bubble.hidePopover();
    if (completed) window.EditorNotifications?.show?.(tutorial.name + '入门教程已完成', 'success');
    trigger.focus({ preventScroll: true });
  }

  bubble.addEventListener('toggle', event => {
    if (event.newState === 'closed' && guideOpen) endGuide(false);
  });

  trigger.addEventListener('click', () => guideOpen ? endGuide(false) : openWelcome());
  welcome.querySelector('[data-tutorial-skip]').addEventListener('click', dismissWelcome);
  welcome.addEventListener('cancel', event => { event.preventDefault(); dismissWelcome(); });
  welcome.querySelector('[data-tutorial-start]').addEventListener('click', () => {
    closeWelcome();
    preTutorialState = window.App?.state || null;
    completedSteps.clear();
    guideOpen = true;
    const launch = () => {
      if (!guideOpen) return;
      bubble.showPopover();
      showStep(0, true);
    };
    if (isReducedMotion()) launch();
    else window.requestAnimationFrame(launch);
  });

  bubble.querySelector('.tutorial-close').addEventListener('click', () => endGuide(false));
  back.addEventListener('click', () => showStep(step - 1, true));
  next.addEventListener('click', () => {
    // 刚自动推进后的 450ms 内忽略手快补点「下一步」，避免连跳两步。
    if (!stepDone && Date.now() - justAdvancedAt < 450) return;
    if (step === tutorial.steps.length - 1) endGuide(true);
    else showStep(step + 1, true);
  });
  helperButton.addEventListener('click', () => {
    if (typeof helperAction !== 'function') return;
    helperAction();
    stepSnapshot = tutorial.steps[step].snapshot();
    clearTarget();
    const refreshed = resolveTarget(tutorial.steps[step]);
    if (refreshed) {
      target = refreshed;
      target.setAttribute('data-tutorial-target', '');
      observer.observe(target);
    }
    syncTaskUi(tutorial.steps[step]);
    placeOverlays();
  });
  restoreButton.addEventListener('click', () => {
    if (!preTutorialState || !window.App?.update) return;
    const saved = preTutorialState;
    window.App.update(() => saved, null, { replaceProject: true });
    preTutorialState = window.App.state;
    syncRestoreButton();
    window.EditorNotifications?.show?.('已还原到教程前的牌面', 'information');
  });

  // 气泡中的复制、按键和点击应交给浏览器处理，以免改动选中的标识牌内容。
  for (const type of ['click', 'keydown', 'copy', 'cut', 'paste']) {
    bubble.addEventListener(type, event => event.stopPropagation());
  }

  for (const type of ['click', 'input', 'change', 'pointerup', 'keyup']) {
    document.addEventListener(type, event => {
      if (!guideOpen || bubble.contains(event.target)) return;
      scheduleCheck();
    }, true);
  }

  window.addEventListener('resize', placeOverlays);
  document.addEventListener('scroll', placeOverlays, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !guideOpen || document.querySelector('dialog:modal, .modal-mask')) return;
    event.preventDefault();
    endGuide(false);
  }, true);

  document.addEventListener('DOMContentLoaded', async () => {
    if (window.top !== window) return;
    if (!window.App?.ready) {
      await new Promise(resolve => window.addEventListener('editor-app-ready', resolve, { once: true }));
    }
    try { await window.App.ready; }
    catch { return; }
    if (window.MobileLite?.isActive?.()) return;
    if (preferences.read().showTutorial && !preferences.tutorialSeen(editor)) openWelcome();
  });
})(window);
