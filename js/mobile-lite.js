(function (global) {
  'use strict';

  const MAX_WIDTH = 768;
  const DEFAULT_PNG_SCALE = 2;
  const TUTORIAL_KEY_PREFIX = 'public-editor-tutorial-mobile-';

  function isLiteWidth(width) {
    return Number(width) <= MAX_WIDTH;
  }

  function tutorialSlides(editor) {
    const editorLabels = {
      guidance: {
        name: '导向标识',
        editTitle: '积木轨道与一键贴左居中贴右',
        editDesc: '画布下方常驻积木轨道：点胶囊直接选中元素，点「＋」添加箭头、线路或站名；选中后可用底栏图标一键贴左、居中、贴右或左右调序。',
        editTips: ['积木轨道精准点选', '一键贴左 / 居中 / 贴右', '一步直点圆形色带'],
        editVisual: 'edit-guidance',
      },
      platform: {
        name: '站台标识',
        editTitle: '站点管理与四种版式',
        editDesc: '点底部「站点」可增删站点、调整站序或设为本站。顶部可切换全线吊板、本站吊板、本站信息和纵向线路图。',
        editTips: ['一键设为本站', '保留批量编辑站点', '一步直点圆形色带'],
        editVisual: 'edit-platform',
      },
      transfer: {
        name: '换乘标识',
        editTitle: '可视化分组与轻点直改',
        editDesc: '顶部切换版式 A 与版式 B；按图示选择线路分组，轻点画布色带、箭头或文字，即可一步改名、换色、开关底纹或旋转箭头。',
        editTips: ['可视化分组图示', '支持自定义色板', '底栏一键转向'],
        editVisual: 'edit-transfer',
      },
    };
    const current = editorLabels[editor] || editorLabels.guidance;
    return [
      {
        badge: '第 1 步 · 手机 Lite 版',
        title: '上方实时预览，下方单手操作',
        description: current.name + '已为你切换到手机竖屏 Lite 界面：画布常驻上方，工具与属性收纳在底部图标栏和紧凑抽屉中，改动实时可见。',
        tips: ['单手拇指操作', '紧凑抽屉不遮画布', '轻点拉手切换半屏/展开'],
        visual: 'layout',
      },
      {
        badge: '第 2 步 · 核心编辑',
        title: current.editTitle,
        description: current.editDesc,
        tips: current.editTips,
        visual: current.editVisual,
      },
      {
        badge: '第 3 步 · 画布手势',
        title: '双指缩放细节，一键适应屏幕',
        description: '在画布上双指捏合可自由放大查看细节，单指拖动即可平移；点击右下角「适应」或双击空白处可立刻回到完整视图。',
        tips: ['双指捏合缩放', '单指平移画布', '右下角一键适应'],
        visual: 'gestures',
      },
      {
        badge: '第 4 步 · 自动保存与导出',
        title: '默认 2× 高清 PNG 一键导出',
        description: '所有修改自动保存在本机浏览器。点击右上角「导出」即可保存默认 2× 倍率的高清 PNG；如需 SVG、批量打包或图床上传，请在电脑端打开。',
        tips: ['本地自动保存', '默认 2× 高清 PNG', '支持自定义色板'],
        visual: 'export',
      },
    ];
  }

  function slideIllustration(kind) {
    const frame = 'fill="var(--panel-bg)" stroke="var(--border-strong)" stroke-width="1.5"';
    if (kind === 'layout') {
      return `<svg viewBox="0 0 260 132" aria-hidden="true">
        <rect x="64" y="6" width="132" height="120" rx="14" ${frame}/>
        <rect x="72" y="14" width="116" height="12" rx="4" fill="var(--surface-soft)"/>
        <rect x="158" y="16" width="26" height="8" rx="4" fill="var(--accent)"/>
        <rect x="76" y="34" width="108" height="32" rx="5" fill="var(--selection)" opacity="0.16" stroke="var(--selection)" stroke-width="1.4"/>
        <rect x="84" y="44" width="18" height="12" rx="3" fill="var(--selection)"/>
        <rect x="108" y="45" width="52" height="4" rx="2" fill="var(--text)"/>
        <rect x="108" y="52" width="36" height="3" rx="1.5" fill="var(--text-dim)"/>
        <rect x="70" y="72" width="120" height="36" rx="8" fill="var(--surface-soft)" stroke="var(--border)" stroke-width="1.2"/>
        <rect x="116" y="77" width="28" height="3" rx="1.5" fill="var(--border-strong)"/>
        <rect x="80" y="86" width="46" height="14" rx="4" fill="var(--panel-bg)" stroke="var(--border)"/>
        <rect x="132" y="86" width="48" height="14" rx="4" fill="var(--panel-bg)" stroke="var(--border)"/>
        <rect x="72" y="112" width="116" height="10" rx="4" fill="var(--surface-soft)"/>
      </svg>`;
    }
    if (kind === 'edit-guidance') {
      return `<svg viewBox="0 0 260 132" aria-hidden="true">
        <rect x="24" y="16" width="212" height="38" rx="8" ${frame}/>
        <rect x="36" y="25" width="20" height="20" rx="5" fill="var(--selection)"/>
        <path d="M42 35h8m-3-4 4 4-4 4" fill="none" stroke="var(--accent-text)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="64" y="25" width="28" height="20" rx="5" fill="var(--accent)"/>
        <text x="78" y="39" text-anchor="middle" font-size="11" font-weight="700" fill="var(--accent-text)">1</text>
        <rect x="100" y="27" width="76" height="7" rx="3.5" fill="var(--text)"/>
        <rect x="100" y="38" width="50" height="5" rx="2.5" fill="var(--text-dim)"/>
        <rect x="24" y="68" width="212" height="44" rx="10" fill="var(--surface-soft)" stroke="var(--border)" stroke-width="1.2"/>
        <rect x="34" y="78" width="46" height="24" rx="7" fill="var(--panel-bg)" stroke="var(--selection)" stroke-width="1.6"/>
        <rect x="86" y="78" width="56" height="24" rx="7" fill="var(--panel-bg)" stroke="var(--border)"/>
        <rect x="148" y="78" width="46" height="24" rx="7" fill="var(--panel-bg)" stroke="var(--border)"/>
        <rect x="200" y="78" width="26" height="24" rx="7" fill="var(--accent)"/>
        <path d="M213 85v10m-5-5h10" fill="none" stroke="var(--accent-text)" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    }
    if (kind === 'edit-platform') {
      return `<svg viewBox="0 0 260 132" aria-hidden="true">
        <rect x="24" y="16" width="212" height="38" rx="8" ${frame}/>
        <line x1="42" y1="35" x2="218" y2="35" stroke="var(--selection)" stroke-width="4" stroke-linecap="round"/>
        <circle cx="66" cy="35" r="7" fill="var(--panel-bg)" stroke="var(--selection)" stroke-width="2.5"/>
        <circle cx="130" cy="35" r="9" fill="var(--accent)" stroke="var(--panel-bg)" stroke-width="2"/>
        <circle cx="194" cy="35" r="7" fill="var(--panel-bg)" stroke="var(--selection)" stroke-width="2.5"/>
        <rect x="44" y="66" width="172" height="22" rx="7" fill="var(--selection-soft)" stroke="var(--selection)" stroke-width="1.4"/>
        <circle cx="198" cy="77" r="6" fill="var(--accent)"/>
        <rect x="56" y="74" width="64" height="6" rx="3" fill="var(--text)"/>
        <rect x="44" y="94" width="172" height="22" rx="7" ${frame}/>
        <rect x="56" y="102" width="56" height="6" rx="3" fill="var(--text-dim)"/>
      </svg>`;
    }
    if (kind === 'edit-transfer') {
      return `<svg viewBox="0 0 260 132" aria-hidden="true">
        <rect x="74" y="12" width="112" height="108" rx="10" ${frame}/>
        <rect x="86" y="24" width="88" height="22" rx="5" fill="var(--selection)"/>
        <rect x="96" y="32" width="46" height="6" rx="3" fill="var(--accent-text)"/>
        <rect x="86" y="54" width="88" height="22" rx="5" fill="var(--accent)"/>
        <rect x="96" y="62" width="54" height="6" rx="3" fill="var(--accent-text)"/>
        <circle cx="102" cy="96" r="11" fill="var(--surface-soft)" stroke="var(--border-strong)"/>
        <path d="M98 96h8m-3-4 4 4-4 4" fill="none" stroke="var(--text)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="120" y="90" width="46" height="5" rx="2.5" fill="var(--text)"/>
        <rect x="120" y="99" width="32" height="4" rx="2" fill="var(--text-dim)"/>
      </svg>`;
    }
    if (kind === 'gestures') {
      return `<svg viewBox="0 0 260 132" aria-hidden="true">
        <rect x="34" y="22" width="192" height="84" rx="12" ${frame}/>
        <rect x="64" y="42" width="132" height="40" rx="6" fill="var(--selection-soft)" stroke="var(--selection)" stroke-width="1.6" stroke-dasharray="5 3"/>
        <path d="M98 62 76 48m0 0h11m-11 0v10" fill="none" stroke="var(--text)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M162 62 184 76m0 0h-11m11 0V66" fill="none" stroke="var(--text)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="166" y="88" width="52" height="14" rx="7" fill="var(--accent)"/>
        <text x="192" y="98" text-anchor="middle" font-size="8.5" font-weight="600" fill="var(--accent-text)">适应画布</text>
      </svg>`;
    }
    return `<svg viewBox="0 0 260 132" aria-hidden="true">
      <rect x="52" y="16" width="156" height="98" rx="14" ${frame}/>
      <rect x="68" y="30" width="124" height="26" rx="8" fill="var(--surface-soft)"/>
      <rect x="108" y="34" width="44" height="18" rx="5" fill="var(--panel-bg)" stroke="var(--border)"/>
      <text x="86" y="46" text-anchor="middle" font-size="10" fill="var(--text-dim)">1×</text>
      <text x="130" y="46" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text)">2×</text>
      <text x="174" y="46" text-anchor="middle" font-size="10" fill="var(--text-dim)">4×</text>
      <rect x="68" y="68" width="124" height="30" rx="9" fill="var(--accent)"/>
      <text x="130" y="87" text-anchor="middle" font-size="12" font-weight="600" fill="var(--accent-text)">导出 PNG（2×）</text>
    </svg>`;
  }

  function iconSvg(name) {
    const paths = {
      add: '<path d="M12 5v14M5 12h14"/>',
      rows: '<path d="M4 7h16M4 12h16M4 17h10"/>',
      board: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
      appearance: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16V4Z" fill="currentColor" opacity=".18"/>',
      stations: '<path d="M9 6h10M9 12h10M9 18h10"/><circle cx="5.5" cy="6" r="1.4" fill="currentColor"/><circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="5.5" cy="18" r="1.4" fill="currentColor"/>',
      line: '<path d="M4 12h16"/><circle cx="8" cy="12" r="2.5"/><circle cx="16" cy="12" r="2.5"/>',
      project: '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"/>',
      preset: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
      more: '<circle cx="6" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18" cy="12" r="1.5" fill="currentColor"/>',
      chevron: '<path d="m4 6 4 4 4-4"/>',
      expand: '<path d="m7 14 5-5 5 5"/>',
      collapse: '<path d="m7 10 5 5 5-5"/>',
      close: '<path d="M6 6l12 12M18 6 6 18"/>',
      edit: '<path d="M15.5 5.5 18.5 8.5 8.5 18.5H5.5v-3L15.5 5.5Z"/>',
      trash: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0 1 12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l1-12"/>',
      check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
      left: '<path d="M15 6 9 12l6 6"/>',
      right: '<path d="m9 6 6 6-6 6"/>',
      up: '<path d="m6 15 6-6 6 6"/>',
      down: '<path d="m6 9 6 6 6-6"/>',
      alignLeft: '<path d="M4 5v14M8 8h10M8 12h7M8 16h12"/>',
      alignCenter: '<path d="M12 4v16M6 8h12M8 12h8M5 16h14"/>',
      alignRight: '<path d="M20 5v14M6 8h10M9 12h7M4 16h12"/>',
      locate: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>',
      pattern: '<path d="M4 8 8 4m-4 12L16 4M8 20 20 8m-4 12 4-4"/>',
      turnCcw: '<path d="M6 9H11V4M6.5 9a7 7 0 1 1 1 8"/>',
      turnCw: '<path d="M18 9h-5V4m4.5 5a7 7 0 1 0-1 8"/>',
      download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/>',
      palette: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a1 1 0 0 1 0-2h3.5a5.5 5.5 0 0 0 5.5-5.5C21 5.4 17 3 12 3Z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="14.5" cy="7.5" r="1" fill="currentColor"/>',
      sliders: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
      book: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H12v16H6.5A2.5 2.5 0 0 0 4 21.5v-15Zm16 0A2.5 2.5 0 0 0 17.5 4H12v16h5.5a2.5 2.5 0 0 1 2.5 1.5v-15Z"/>',
      github: '<path fill="currentColor" stroke="none" d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49A10.02 10.02 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z"/>',
      chevronRight: '<path d="m9 6 6 6-6 6"/>',
      external: '<path d="M14 5h5v5M10 14 19 5M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    };
    const viewBox = name === 'chevron' ? '0 0 16 16' : '0 0 24 24';
    return `<svg viewBox="${viewBox}" aria-hidden="true">${paths[name] || ''}</svg>`;
  }

  function readStorage(key) {
    try { return global.localStorage?.getItem(key); } catch { return null; }
  }

  function writeStorage(key, value) {
    try { global.localStorage?.setItem(key, value); return true; } catch { return false; }
  }

  function tutorialSeen(editor) {
    return readStorage(TUTORIAL_KEY_PREFIX + editor) === 'seen';
  }

  function markTutorialSeen(editor) {
    return writeStorage(TUTORIAL_KEY_PREFIX + editor, 'seen');
  }

  function isActive() {
    if (typeof document === 'undefined' || !document.documentElement) return false;
    return document.documentElement.dataset.layout === 'mobile-lite';
  }

  const api = {
    MAX_WIDTH,
    DEFAULT_PNG_SCALE,
    isLiteWidth,
    isActive,
    tutorialSlides,
    tutorialSeen,
    markTutorialSeen,
    openTutorial() {},
    maybeOpenTutorial() {},
    openPanel() {},
    sync() {},
    closeSheets() {},
  };

  global.MobileLite = api;

  if (typeof document === 'undefined' || !global.matchMedia) return;

  function boot() {
    const body = document.body;
    if (!body || !body.dataset.editor) return;

    const editor = body.dataset.editor;
    const workspace = editor === 'guidance'
      ? document.getElementById('app')
      : editor === 'transfer'
        ? document.getElementById('transfer-editor')
        : document.querySelector('.platform-workspace');
    if (!workspace) return;

    const specs = {
      guidance: {
        shortTitle: '导向标识',
        leftId: 'left-panel',
        rightId: 'right-panel',
        undoId: 'guidance-undo',
        redoId: 'guidance-redo',
        exportPngId: 'guidance-export-png',
        copyPngId: 'guidance-copy-png',
        pngScaleId: 'guidance-png-scale',
        dimensionsId: 'guidance-preview-dimensions',
        viewportId: 'canvas-scroll',
        projectOpenId: 'guidance-project-open',
        tabs: [
          { id: 'rows', label: '行管理', icon: 'rows' },
          { id: 'board', label: '牌面', icon: 'board' },
          { id: 'projects', label: '我的项目', icon: 'project' },
        ],
      },
      transfer: {
        shortTitle: '换乘标识',
        leftId: 'transfer-content',
        rightId: 'transfer-properties',
        undoId: 'transfer-undo',
        redoId: 'transfer-redo',
        exportPngId: 'transfer-export-image',
        copyPngId: 'transfer-copy-png',
        pngScaleId: 'transfer-png-scale',
        dimensionsId: 'transfer-dimensions',
        viewportId: 'transfer-preview-scroll',
        projectOpenId: 'transfer-project-open',
        tabs: [
          { id: 'elements', label: '元素', icon: 'line' },
          { id: 'board', label: '牌面', icon: 'board' },
          { id: 'palettes', label: '色板', icon: 'palette' },
          { id: 'projects', label: '我的项目', icon: 'project' },
        ],
      },
      platform: {
        shortTitle: '站台标识',
        leftId: 'platform-content',
        rightId: 'platform-properties',
        undoId: 'undo',
        redoId: 'redo',
        exportPngId: 'export-png',
        copyPngId: 'copy-png',
        pngScaleId: 'png-scale',
        dimensionsId: 'preview-dimensions',
        viewportId: 'platform-preview-scroll',
        projectOpenId: 'platform-project-open',
        tabs: [
          { id: 'stations', label: '站点', icon: 'stations' },
          { id: 'board', label: '牌面', icon: 'board' },
          { id: 'projects', label: '我的项目', icon: 'project' },
        ],
      },
    };

    const config = specs[editor];
    if (!config) return;

    const leftPanel = document.getElementById(config.leftId);
    const rightPanel = document.getElementById(config.rightId);
    const centerPanel = workspace.querySelector('.editor-center');
    const viewport = document.getElementById(config.viewportId);
    const nativeUndo = document.getElementById(config.undoId);
    const nativeRedo = document.getElementById(config.redoId);
    const nativeExportPng = document.getElementById(config.exportPngId);
    const nativeCopyPng = document.getElementById(config.copyPngId);
    const nativePngScale = document.getElementById(config.pngScaleId);
    const dimensionsEl = document.getElementById(config.dimensionsId);
    const projectOpenBtn = config.projectOpenId ? document.getElementById(config.projectOpenId) : null;

    let activeSheet = null; // 'left' | 'right' | 'rows' | null
    let activeTabId = null;
    let sheetExpanded = false;
    let selectedScale = DEFAULT_PNG_SCALE;
    let activePopover = null; // 'export' | 'more' | 'switcher' | null
    let activeTrackRowIndex = 0;
    let syncRafId = 0;
    let trackStructureSignature = '';
    let trackContentSignature = '';
    let rowsSignature = '';
    let contextBarSignature = '';
    let lastDimsText = '';
    const sheetCloseTimers = new WeakMap();
    const sheetEnterTimers = new WeakMap();

    function prefersReducedMotion() {
      return document.documentElement.dataset.editorMotion === 'reduced'
        || Boolean(global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    }

    function clearClosingSheet(panel) {
      if (!panel) return;
      const timer = sheetCloseTimers.get(panel);
      if (timer) {
        clearTimeout(timer);
        sheetCloseTimers.delete(panel);
      }
      const enterTimer = sheetEnterTimers.get(panel);
      if (enterTimer) {
        clearTimeout(enterTimer);
        sheetEnterTimers.delete(panel);
      }
      panel.classList.remove('ml-sheet-closing', 'ml-sheet-entering');
      panel.style.removeProperty('--ml-closing-height');
    }

    const layoutQuery = global.matchMedia('(max-width: ' + MAX_WIDTH + 'px)');

    function syncColorPickerInert(scope) {
      const root = scope || document;
      const lite = isActive();
      for (const opt of root.querySelectorAll('.color-picker .cp-options')) {
        if (lite) {
          if (opt.dataset.desktopHidden === undefined) opt.dataset.desktopHidden = String(opt.hidden);
          opt.hidden = false;
          opt.inert = false;
        } else {
          const restoreHidden = opt.dataset.desktopHidden !== 'false';
          opt.hidden = restoreHidden;
          opt.inert = restoreHidden;
        }
      }
    }

    function applyLayoutAttribute() {
      const lite = layoutQuery.matches;
      document.documentElement.dataset.layout = lite ? 'mobile-lite' : 'desktop';
      document.documentElement.dataset.mlEditor = editor;
      if (!lite) {
        closePopover();
        closeSheets(true);
        for (const panel of [leftPanel, rightPanel, rowsSheet]) {
          if (!panel) continue;
          clearClosingSheet(panel);
          panel.classList.remove('ml-sheet-active', 'ml-sheet-expanded');
          if (panel === leftPanel || panel === rightPanel) {
            panel.inert = panel.classList.contains('collapsed');
          }
        }
        syncColorPickerInert();
      } else {
        for (const panel of [leftPanel, rightPanel]) {
          if (!panel) continue;
          panel.inert = !panel.classList.contains('ml-sheet-active');
        }
        syncColorPickerInert();
        syncAll();
      }
    }

    // ─── 1. 顶部极简栏 ───
    const switchIconSrc = document.querySelector('.editor-switch-icon')?.getAttribute('src') || '';
    const iconQuery = switchIconSrc.includes('?') ? switchIconSrc.slice(switchIconSrc.indexOf('?')) : '';
    const topbar = document.createElement('div');
    topbar.className = 'ml-topbar';
    topbar.innerHTML = `
      <div class="ml-topbar-left">
        <button type="button" class="ml-brand-btn" data-ml-action="switcher" aria-expanded="false" aria-label="切换编辑器，当前为${config.shortTitle}">
          <img class="ml-brand-icon" src="assets/editor-icons/${editor}.svg${iconQuery}" width="20" height="20" alt="" aria-hidden="true">
          <span class="ml-brand-label">${config.shortTitle}</span>
          <span class="ml-brand-badge">Lite</span>
          ${iconSvg('chevron')}
        </button>
      </div>
      <div class="ml-topbar-actions">
        <button type="button" class="ml-top-icon-btn" data-ml-action="undo" data-control-icon="undo" aria-label="撤销" disabled></button>
        <button type="button" class="ml-top-icon-btn" data-ml-action="redo" data-control-icon="redo" aria-label="重做" disabled></button>
        <button type="button" class="ml-export-trigger" data-ml-action="export">${iconSvg('download')}<span>导出</span></button>
        <button type="button" class="ml-top-icon-btn" data-ml-action="more" aria-label="更多操作">${iconSvg('more')}</button>
      </div>`;
    body.prepend(topbar);

    const switcherBtn = topbar.querySelector('[data-ml-action="switcher"]');
    const undoBtn = topbar.querySelector('[data-ml-action="undo"]');
    const redoBtn = topbar.querySelector('[data-ml-action="redo"]');
    const exportBtn = topbar.querySelector('[data-ml-action="export"]');
    const moreBtn = topbar.querySelector('[data-ml-action="more"]');

    undoBtn.addEventListener('click', () => nativeUndo?.click());
    redoBtn.addEventListener('click', () => nativeRedo?.click());

    // ─── 2. 编辑器切换菜单 ───
    const switcherMenu = document.createElement('nav');
    switcherMenu.className = 'ml-switcher-menu';
    switcherMenu.setAttribute('aria-label', '切换编辑器');
    switcherMenu.hidden = true;
    const desktopChoices = document.getElementById('editor-choices');
    if (desktopChoices) {
      for (const link of desktopChoices.querySelectorAll('a')) {
        const clone = link.cloneNode(true);
        if (clone.getAttribute('aria-current') === 'page') {
          clone.addEventListener('click', event => {
            event.preventDefault();
            closePopover();
          });
        }
        switcherMenu.append(clone);
      }
    }
    body.append(switcherMenu);

    // ─── 3. 画布右下角轻量缩放胶囊 ───
    const zoomPill = document.createElement('div');
    zoomPill.className = 'ml-zoom-pill';
    zoomPill.setAttribute('role', 'group');
    zoomPill.setAttribute('aria-label', '画布缩放');
    zoomPill.innerHTML = `
      <span class="ml-zoom-dims"></span>
      <span class="ml-zoom-sep" aria-hidden="true"></span>
      <button type="button" data-ml-zoom="fit" aria-label="适应画布">适应</button>
      <span class="ml-zoom-sep" aria-hidden="true"></span>
      <button type="button" data-ml-zoom="percent" aria-label="当前缩放比例，点击适应画布">100%</button>`;
    if (centerPanel) centerPanel.append(zoomPill);

    const zoomDimsEl = zoomPill.querySelector('.ml-zoom-dims');
    const zoomPercentBtn = zoomPill.querySelector('[data-ml-zoom="percent"]');
    const zoomFitBtn = zoomPill.querySelector('[data-ml-zoom="fit"]');

    function triggerCanvasFit() {
      const select = workspace.querySelector('.preview-zoom select');
      if (!select) return;
      select.value = 'fit';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    zoomFitBtn.addEventListener('click', triggerCanvasFit);
    zoomPercentBtn.addEventListener('click', triggerCanvasFit);

    if (viewport) {
      viewport.addEventListener('preview-zoom-change', event => {
        const percent = event.detail?.percent;
        if (percent) zoomPercentBtn.textContent = percent + '%';
      });
    }

    // ─── 4. 导向标识专属：常驻积木轨道 + 行管理抽屉 ───
    let trackBar = null;
    let trackRowsEl = null;
    let trackItemsEl = null;
    let trackAddBtn = null;
    let rowsSheet = null;
    let rowsBody = null;

    if (editor === 'guidance') {
      trackBar = document.createElement('div');
      trackBar.className = 'ml-track';
      trackBar.setAttribute('role', 'region');
      trackBar.setAttribute('aria-label', '当前行元素轨道');
      trackBar.innerHTML = `
        <div class="ml-track-rows" data-ml-track-rows></div>
        <div class="ml-track-items" data-ml-track-items></div>
        <button type="button" class="ml-track-add-btn" data-ml-track-add aria-expanded="false" aria-label="添加元素" title="添加元素">${iconSvg('add')}</button>`;
      trackRowsEl = trackBar.querySelector('[data-ml-track-rows]');
      trackItemsEl = trackBar.querySelector('[data-ml-track-items]');
      trackAddBtn = trackBar.querySelector('[data-ml-track-add]');
      trackAddBtn.addEventListener('click', () => {
        if (activeSheet === 'left' && activeTabId === 'add') {
          closeSheets();
          return;
        }
        document.getElementById('palette-tab-elements')?.click();
        openSheet('left', 'add');
      });
      workspace.append(trackBar);

      rowsSheet = document.createElement('aside');
      rowsSheet.id = 'ml-rows-sheet';
      rowsSheet.className = 'ml-rows-sheet';
      rowsSheet.setAttribute('aria-label', '行与元素管理');
      rowsSheet.innerHTML = `
        <div class="ml-rows-header">
          <span>按行调整顺序或增删行</span>
          <button type="button" class="btn btn-primary" data-ml-add-row>＋ 添加行</button>
        </div>
        <div class="ml-rows-body"></div>`;
      rowsBody = rowsSheet.querySelector('.ml-rows-body');
      rowsSheet.querySelector('[data-ml-add-row]').addEventListener('click', () => {
        if (global.App && global.SignState) {
          global.App.update(global.SignState.addRow);
          activeTrackRowIndex = global.App.state.rows.length - 1;
          global.SignUI?.toast?.('已添加新行', 'success');
        }
      });
      workspace.append(rowsSheet);
    }

    // ─── 5. 统一 40px 单行抽屉顶栏（合并原面板标题 + 拉手 + 图标按钮） ───
    function attachSheetBar(panel, defaultTitle) {
      if (!panel || panel.querySelector(':scope > .ml-sheet-bar')) return;
      const bar = document.createElement('div');
      bar.className = 'ml-sheet-bar';
      bar.innerHTML = `
        <span class="ml-sheet-title" data-ml-sheet-title>${defaultTitle}</span>
        <button type="button" class="ml-sheet-handle-btn" aria-label="切换抽屉高度">
          <span class="ml-sheet-handle-pill" aria-hidden="true"></span>
        </button>
        <div class="ml-sheet-bar-actions">
          <button type="button" class="ml-sheet-bar-btn" data-ml-sheet-expand aria-label="展开抽屉">${iconSvg('expand')}</button>
          <button type="button" class="ml-sheet-bar-btn" data-ml-sheet-close aria-label="收起抽屉">${iconSvg('close')}</button>
        </div>`;
      const handleBtn = bar.querySelector('.ml-sheet-handle-btn');
      const expandBtn = bar.querySelector('[data-ml-sheet-expand]');
      const closeBtn = bar.querySelector('[data-ml-sheet-close]');

      expandBtn.addEventListener('click', () => setSheetExpanded(!sheetExpanded));
      closeBtn.addEventListener('click', () => closeSheets());

      let dragStartY = null;
      let dragged = false;
      handleBtn.addEventListener('pointerdown', event => {
        dragStartY = event.clientY;
        dragged = false;
        handleBtn.setPointerCapture?.(event.pointerId);
      });
      handleBtn.addEventListener('pointermove', event => {
        if (dragStartY === null) return;
        const delta = event.clientY - dragStartY;
        if (Math.abs(delta) > 36) {
          dragged = true;
          if (delta > 36) {
            if (sheetExpanded) setSheetExpanded(false);
            else closeSheets();
          } else if (delta < -36) {
            setSheetExpanded(true);
          }
          dragStartY = null;
        }
      });
      handleBtn.addEventListener('pointerup', () => {
        if (dragStartY !== null && !dragged) setSheetExpanded(!sheetExpanded);
        dragStartY = null;
      });
      handleBtn.addEventListener('pointercancel', () => { dragStartY = null; });

      panel.prepend(bar);
    }

    attachSheetBar(leftPanel, editor === 'guidance' ? '添加元素' : editor === 'platform' ? '线路站点' : '线路与元素');
    attachSheetBar(rightPanel, '标识牌设置');
    attachSheetBar(rowsSheet, '行管理');

    function syncSheetTitles() {
      const rightTitleEl = rightPanel?.querySelector('[data-ml-sheet-title]');
      if (rightTitleEl) {
        const sourceId = editor === 'guidance' ? 'right-panel-title'
          : editor === 'platform' ? 'property-heading' : 'transfer-heading';
        const raw = document.getElementById(sourceId)?.textContent?.trim();
        rightTitleEl.textContent = raw || '属性设置';
      }
      const leftTitleEl = leftPanel?.querySelector('[data-ml-sheet-title]');
      if (leftTitleEl) {
        if (editor === 'platform') {
          const count = document.getElementById('station-count')?.textContent?.trim();
          leftTitleEl.textContent = count ? `站点列表 · ${count}` : '站点列表';
        } else if (editor === 'guidance') {
          leftTitleEl.textContent = activeTabId === 'presets' ? '项目预设' : '添加元素';
        } else {
          leftTitleEl.textContent = activeTabId === 'presets' ? '换乘预设' : '分组与元素';
        }
      }
    }

    function setSheetExpanded(expanded) {
      const next = Boolean(expanded);
      if (sheetExpanded === next) return;
      sheetExpanded = next;
      const reduced = prefersReducedMotion();
      for (const panel of [leftPanel, rightPanel, rowsSheet]) {
        if (!panel) continue;
        const active = panel.classList.contains('ml-sheet-active');
        const beforeHeight = active && !reduced ? panel.offsetHeight : 0;
        panel.classList.toggle('ml-sheet-expanded', sheetExpanded && active);
        if (active && !reduced && beforeHeight > 0 && typeof panel.animate === 'function') {
          const afterHeight = panel.offsetHeight;
          const delta = afterHeight - beforeHeight;
          if (Math.abs(delta) > 4) {
            // 单次提交目标高度并用纯 GPU 位移补帧，避免高度动画触发每帧 SVG 重排。
            panel.animate([
              { transform: `translate3d(0, ${delta}px, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ], { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
          }
        }
        const btn = panel.querySelector('[data-ml-sheet-expand]');
        if (btn) {
          btn.setAttribute('aria-label', sheetExpanded ? '恢复半屏高度' : '展开更高抽屉');
        }
      }
    }

    function syncTrackAddButton() {
      if (!trackAddBtn) return;
      const open = activeSheet === 'left' && activeTabId === 'add';
      trackAddBtn.setAttribute('aria-expanded', String(open));
      trackAddBtn.setAttribute('aria-label', open ? '收起元素库' : '添加元素');
      trackAddBtn.title = open ? '收起元素库' : '添加元素';
      // 轨道右侧的 ＋ 已旋转为 × 时，隐藏添加抽屉内部重复的 × 关闭按钮
      const leftCloseBtn = leftPanel?.querySelector('[data-ml-sheet-close]');
      if (leftCloseBtn) leftCloseBtn.hidden = open;
    }

    function openSheet(which, tabId) {
      closePopover();
      const target = which === 'left' ? leftPanel : which === 'right' ? rightPanel : rowsSheet;
      if (!target) return;
      if (activeSheet === which && activeTabId === tabId) {
        closeSheets();
        return;
      }
      activeSheet = which;
      activeTabId = tabId || which;
      body.classList.add('ml-has-sheet');
      for (const panel of [leftPanel, rightPanel, rowsSheet]) {
        if (!panel) continue;
        clearClosingSheet(panel);
        const active = panel === target;
        panel.classList.toggle('ml-sheet-active', active);
        panel.classList.toggle('ml-sheet-expanded', active && sheetExpanded);
        if (active && !prefersReducedMotion()) {
          panel.classList.add('ml-sheet-entering');
          const finishEnter = () => {
            const t = sheetEnterTimers.get(panel);
            if (t) { clearTimeout(t); sheetEnterTimers.delete(panel); }
            panel.classList.remove('ml-sheet-entering');
          };
          panel.addEventListener('animationend', finishEnter, { once: true });
          sheetEnterTimers.set(panel, setTimeout(finishEnter, 240));
        }
        if (panel === leftPanel || panel === rightPanel) {
          panel.inert = !active;
        }
      }
      if (which === 'left' && editor === 'guidance') {
        global.SignPanel?.ensurePaletteBuilt?.();
      }
      syncColorPickerInert(target);
      syncSheetTitles();
      syncBottomNavState();
      syncTrackAddButton();
      syncContextBar();
      if (which === 'rows') renderGuidanceRows();
    }

    function closeSheets(immediate = false) {
      const animateClose = !immediate && isActive() && !prefersReducedMotion();
      activeSheet = null;
      activeTabId = null;
      sheetExpanded = false;
      body.classList.remove('ml-has-sheet');
      for (const panel of [leftPanel, rightPanel, rowsSheet]) {
        if (!panel) continue;
        const wasActive = panel.classList.contains('ml-sheet-active');
        clearClosingSheet(panel);
        const closingHeight = animateClose && wasActive ? panel.offsetHeight : 0;
        panel.classList.remove('ml-sheet-active', 'ml-sheet-expanded');
        if (closingHeight > 0) {
          panel.style.setProperty('--ml-closing-height', closingHeight + 'px');
          panel.classList.add('ml-sheet-closing');
          const finish = () => clearClosingSheet(panel);
          panel.addEventListener('animationend', finish, { once: true });
          sheetCloseTimers.set(panel, setTimeout(finish, 220));
        }
        if (isActive() && (panel === leftPanel || panel === rightPanel)) {
          panel.inert = true;
        }
      }
      syncBottomNavState();
      syncTrackAddButton();
      syncContextBar();
    }

    // ─── 6. 底部自适应操作栏 ───
    const bottomBar = document.createElement('nav');
    bottomBar.className = 'ml-bottom-bar';
    bottomBar.setAttribute('aria-label', '底部工具栏');

    const navTabs = document.createElement('div');
    navTabs.className = 'ml-nav-tabs';
    const tabButtons = config.tabs.map(tab => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ml-nav-tab';
      btn.dataset.mlTab = tab.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = `${iconSvg(tab.icon)}<span>${tab.label}</span>`;
      btn.addEventListener('click', () => handleNavTab(tab.id));
      navTabs.append(btn);
      return btn;
    });

    const contextBar = document.createElement('div');
    contextBar.className = 'ml-context-bar';
    contextBar.hidden = true;

    bottomBar.append(navTabs, contextBar);
    body.append(bottomBar);

    function clickPropertyTab(tabName) {
      const btn = rightPanel?.querySelector(`.property-tabs [data-property-tab-button="${tabName}"]`);
      if (btn && !btn.hidden) btn.click();
    }

    function handleNavTab(tabId) {
      if (editor === 'guidance') {
        if (tabId === 'rows') {
          openSheet('rows', 'rows');
        } else if (tabId === 'board') {
          if (global.App?.selection?.elementId) global.App.select(null);
          if (activeSheet === 'right' && activeTabId === 'board') { closeSheets(); return; }
          activeSheet = null;
          openSheet('right', 'board');
          clickPropertyTab('edit');
        } else if (tabId === 'projects') {
          closeSheets();
          projectOpenBtn?.click();
        }
        return;
      }

      if (editor === 'platform') {
        if (tabId === 'stations') {
          workspace.querySelector('.library-tabs [data-library="stations"]')?.click();
          openSheet('left', 'stations');
        } else if (tabId === 'board') {
          if (global.App?.selectedKey) global.App.deselect();
          if (activeSheet === 'right' && activeTabId === 'board') { closeSheets(); return; }
          activeSheet = null;
          openSheet('right', 'board');
          clickPropertyTab('edit');
        } else if (tabId === 'projects') {
          closeSheets();
          projectOpenBtn?.click();
        }
        return;
      }

      if (editor === 'transfer') {
        if (tabId === 'projects') {
          closeSheets();
          projectOpenBtn?.click();
        } else if (tabId === 'elements') {
          openSheet('left', 'elements');
        } else if (tabId === 'palettes') {
          closeSheets();
          global.SignPaletteManager?.open?.({
            currentCity: global.App?.prefs?.paletteCity,
            onSelect: city => {
              if (global.App?.prefs) global.App.prefs.paletteCity = city;
            },
          });
        } else if (tabId === 'board') {
          const ret = document.getElementById('transfer-return');
          if (ret && !ret.hidden) ret.click();
          if (activeSheet === 'right' && activeTabId === 'board') { closeSheets(); return; }
          activeSheet = null;
          openSheet('right', 'board');
          clickPropertyTab('edit');
        }
      }
    }

    function syncBottomNavState() {
      for (const btn of tabButtons) {
        btn.setAttribute('aria-pressed', String(activeSheet !== null && activeTabId === btn.dataset.mlTab));
      }
    }

    // ─── 7. 轻量浮层：PNG 导出（默认 2×）与更多菜单 ───
    const backdrop = document.createElement('div');
    backdrop.className = 'ml-popover-backdrop';
    backdrop.hidden = true;
    backdrop.addEventListener('click', () => closePopover());

    const exportSheet = document.createElement('section');
    exportSheet.className = 'ml-export-sheet';
    exportSheet.setAttribute('role', 'dialog');
    exportSheet.setAttribute('aria-label', '导出 PNG 图片');
    exportSheet.hidden = true;
    exportSheet.innerHTML = `
      <div class="ml-sheet-title-row">
        <div>
          <h3>导出高清 PNG</h3>
          <p class="ml-export-meta" data-ml-export-size></p>
        </div>
        <button type="button" class="dialog-close ml-sheet-close" data-control-icon="close" aria-label="关闭导出"></button>
      </div>
      <button type="button" class="export-review" data-ml-review>导出前检查</button>
      <div class="ml-scale-group" role="group" aria-label="选择 PNG 倍率">
        <button type="button" data-ml-scale="1" aria-pressed="false">1× 标准</button>
        <button type="button" data-ml-scale="2" aria-pressed="true">2× 高清</button>
        <button type="button" data-ml-scale="4" aria-pressed="false">4× 超清</button>
      </div>
      <div class="ml-export-actions">
        <button type="button" class="btn btn-primary" data-ml-do-export>导出 PNG</button>
        <button type="button" class="btn" data-ml-do-copy>复制 PNG 到剪贴板</button>
      </div>`;

    const exportSizeEl = exportSheet.querySelector('[data-ml-export-size]');
    const scaleBtns = Array.from(exportSheet.querySelectorAll('[data-ml-scale]'));

    function parseDimensions() {
      const text = dimensionsEl?.textContent || '';
      const match = text.match(/(\d+)\s*[×x]\s*(\d+)/i);
      if (!match) return null;
      return { width: Number(match[1]), height: Number(match[2]) };
    }

    const reviewButton = exportSheet.querySelector('[data-ml-review]');
    const desktopReview = document.getElementById(editor + '-review');
    reviewButton.addEventListener('click', () => desktopReview?.click());

    function syncExportSheet() {
      const reviewCount = Number(desktopReview?.dataset.reviewCount || 0);
      if (global.EditorWorkflow?.syncTrigger) {
        global.EditorWorkflow.syncTrigger(reviewButton, reviewCount);
      } else {
        reviewButton.textContent = desktopReview?.textContent || '导出前检查';
        reviewButton.classList.toggle('has-warnings', desktopReview?.classList.contains('has-warnings'));
      }
      for (const btn of scaleBtns) {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.mlScale) === selectedScale));
      }
      const dims = parseDimensions();
      exportSizeEl.textContent = dims
        ? `输出尺寸：${dims.width * selectedScale} × ${dims.height * selectedScale} 像素`
        : `当前倍率：${selectedScale}×`;
    }

    for (const btn of scaleBtns) {
      btn.addEventListener('click', () => {
        selectedScale = Number(btn.dataset.mlScale) || DEFAULT_PNG_SCALE;
        syncExportSheet();
      });
    }

    exportSheet.querySelector('.ml-sheet-close').addEventListener('click', () => closePopover());
    exportSheet.querySelector('[data-ml-do-export]').addEventListener('click', () => {
      if (nativePngScale) {
        nativePngScale.value = String(selectedScale);
        nativePngScale.dispatchEvent(new Event('change', { bubbles: true }));
      }
      closePopover();
      nativeExportPng?.click();
    });
    exportSheet.querySelector('[data-ml-do-copy]').addEventListener('click', () => {
      if (nativePngScale) {
        nativePngScale.value = String(selectedScale);
        nativePngScale.dispatchEvent(new Event('change', { bubbles: true }));
      }
      closePopover();
      nativeCopyPng?.click();
    });

    const moreSheet = document.createElement('section');
    moreSheet.className = 'ml-more-sheet';
    moreSheet.setAttribute('role', 'dialog');
    moreSheet.setAttribute('aria-label', '更多选项');
    moreSheet.hidden = true;
    const quickCards = [
      projectOpenBtn ? `<button type="button" class="ml-more-card" data-ml-more="projects"><span class="ml-more-card-icon">${iconSvg('project')}</span><span>我的项目</span></button>` : '',
      `<button type="button" class="ml-more-card" data-ml-more="palettes"><span class="ml-more-card-icon">${iconSvg('palette')}</span><span>色板管理</span></button>`,
      editor === 'guidance' ? `<button type="button" class="ml-more-card" data-ml-more="presets"><span class="ml-more-card-icon">${iconSvg('preset')}</span><span>项目预设</span></button>` : '',
    ].filter(Boolean).join('');
    moreSheet.innerHTML = `
      <div class="ml-sheet-title-row">
        <h3>更多工具</h3>
        <button type="button" class="dialog-close ml-more-close" data-control-icon="close" aria-label="关闭菜单"></button>
      </div>
      <div class="ml-more-group">
        <span class="ml-more-group-title">常用工具</span>
        <div class="ml-more-grid">${quickCards}</div>
      </div>
      <div class="ml-more-group">
        <span class="ml-more-group-title">外观与引导</span>
        <div class="ml-more-list">
          <button type="button" class="ml-more-item" data-ml-more="settings">
            <span class="ml-more-icon">${iconSvg('sliders')}</span>
            <span class="ml-more-item-text"><strong>界面设置</strong><small>浅色 / 深色主题、画布背景与动效</small></span>
            <svg class="ml-more-trailing" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
          </button>
          <button type="button" class="ml-more-item" data-ml-more="tutorial">
            <span class="ml-more-icon">${iconSvg('book')}</span>
            <span class="ml-more-item-text"><strong>使用教程</strong><small>重看手机 Lite 版分步说明</small></span>
            <svg class="ml-more-trailing" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
          </button>
        </div>
      </div>
      <div class="ml-more-group">
        <span class="ml-more-group-title">关于</span>
        <div class="ml-more-list">
          <a class="ml-more-item" href="https://github.com/PrisamaX0124/CRT-Sign-Web-Editor" target="_blank" rel="noopener">
            <span class="ml-more-icon">${iconSvg('github')}</span>
            <span class="ml-more-item-text"><strong>GitHub 仓库</strong><small>查看源码与桌面完整版功能</small></span>
            <svg class="ml-more-trailing" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M10 14 19 5M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>
          </a>
        </div>
      </div>`;

    moreSheet.querySelector('.ml-more-close').addEventListener('click', () => closePopover());
    moreSheet.querySelector('[data-ml-more="projects"]')?.addEventListener('click', () => {
      closePopover();
      projectOpenBtn?.click();
    });
    moreSheet.querySelector('[data-ml-more="palettes"]')?.addEventListener('click', () => {
      closePopover();
      const getCity = () => {
        if (editor === 'guidance') return global.App?.prefs?.paletteCity || global.SignCore?.DEFAULT_CITY || 'chongqing';
        if (editor === 'platform') return global.App?.state?.city || 'chongqing';
        return global.App?.state?.palette || 'chongqing';
      };
      const onSelect = city => {
        if (editor === 'guidance' && global.App?.prefs) {
          global.App.prefs.paletteCity = city;
          global.SignStorage?.savePrefs?.(global.App.prefs);
          global.App.renderAll?.();
        } else if (editor === 'platform' && global.App && global.PlatformState) {
          global.App.update(st => global.PlatformState.settings(st, { city }));
        } else if (editor === 'transfer' && global.App && global.TransferState) {
          global.App.update(st => global.TransferState.settings(st, { palette: city }));
        }
      };
      global.SignPaletteManager?.open?.({ getCity, onSelect });
    });
    moreSheet.querySelector('[data-ml-more="presets"]')?.addEventListener('click', () => {
      closePopover();
      document.getElementById('palette-tab-presets')?.click();
      openSheet('left', 'presets');
    });
    moreSheet.querySelector('[data-ml-more="settings"]')?.addEventListener('click', () => {
      closePopover();
      document.querySelector('[data-editor-settings]')?.click();
    });
    moreSheet.querySelector('[data-ml-more="tutorial"]')?.addEventListener('click', () => {
      closePopover();
      openTutorial();
    });

    body.append(backdrop, exportSheet, moreSheet);

    function openPopover(kind) {
      if (activePopover === kind) {
        closePopover();
        return;
      }
      closePopover();
      activePopover = kind;
      backdrop.hidden = false;
      if (kind === 'export') {
        selectedScale = DEFAULT_PNG_SCALE;
        syncExportSheet();
        exportSheet.hidden = false;
      } else if (kind === 'more') {
        moreSheet.hidden = false;
      } else if (kind === 'switcher') {
        switcherMenu.hidden = false;
        switcherBtn.setAttribute('aria-expanded', 'true');
      }
    }

    function closePopover() {
      activePopover = null;
      backdrop.hidden = true;
      exportSheet.hidden = true;
      moreSheet.hidden = true;
      switcherMenu.hidden = true;
      switcherBtn.setAttribute('aria-expanded', 'false');
    }

    exportBtn.addEventListener('click', () => openPopover('export'));
    moreBtn.addEventListener('click', () => openPopover('more'));
    switcherBtn.addEventListener('click', () => openPopover('switcher'));

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && isActive() && activePopover) {
        event.preventDefault();
        closePopover();
      }
    });

    // ─── 8. 导向标识积木轨道与行管理视图 ───
    function guidanceElementCaption(el) {
      const names = global.SignPanel?.TYPE_NAMES || {};
      const typeLabel = names[el.type] || el.type;
      const p = el.props || {};
      if (el.type === 'bilingual-text' || el.type === 'small-bilingual-text') {
        return (p.textZh || p.textEn || typeLabel);
      }
      if (el.type === 'big-number') return p.text || typeLabel;
      if (el.type === 'number-line') {
        const nums = (p.lines || []).map(l => l.number).filter(Boolean).join('/');
        return nums ? nums + '号线' : typeLabel;
      }
      if (el.type === 'text-line') return p.text || typeLabel;
      if (el.type === 'entrance') return (p.code || '') + '口';
      if (el.type === 'exit') return (p.code || '') + '出口';
      if (el.type === 'icon') {
        const dir = global.SignDirections?.items?.find(item => item.icon === p.icon);
        return dir ? dir.name : typeLabel;
      }
      return typeLabel;
    }

    function guidanceElementDotColor(el) {
      const p = el.props || {};
      if (el.type === 'number-line' && p.lines?.[0]?.color) return p.lines[0].color;
      if (el.type === 'text-line' && p.color) return p.color;
      if (el.type === 'exit' && p.badgeColor) return p.badgeColor;
      if (p.backgroundColor) return p.backgroundColor;
      return null;
    }

    function renderGuidanceTrack() {
      if (editor !== 'guidance' || !trackRowsEl || !trackItemsEl || !global.App?.state) return;
      const state = global.App.state;
      const selectedId = global.App.selection?.elementId || null;
      if (selectedId && global.SignState) {
        const found = global.SignState.findElement(state, selectedId);
        if (found) activeTrackRowIndex = found.rowIndex;
      }
      activeTrackRowIndex = Math.max(0, Math.min(state.rows.length - 1, activeTrackRowIndex));

      const activeRow = state.rows[activeTrackRowIndex];
      const fixed = state.widthMode === 'fixed';
      const orderedItems = !activeRow || !activeRow.elements.length
        ? []
        : fixed
          ? [
              ...activeRow.elements.filter(el => (el.props.elementAlign || 'left') === 'left'),
              ...activeRow.elements.filter(el => el.props.elementAlign === 'center'),
              ...activeRow.elements.filter(el => el.props.elementAlign === 'right').slice().reverse(),
            ]
          : activeRow.elements;
      const structureSig = [
        state.rows.length,
        activeTrackRowIndex,
        state.widthMode || '',
        ...orderedItems.map(el => `${el.id}:${fixed ? (el.props.elementAlign || 'left') : ''}`),
      ].join('|');
      const contentSig = [
        structureSig,
        selectedId || '',
        ...orderedItems.map(el => `${guidanceElementCaption(el)}:${guidanceElementDotColor(el) || ''}`),
      ].join('|');
      if (contentSig === trackContentSignature) return;
      trackContentSignature = contentSig;

      if (structureSig === trackStructureSignature && orderedItems.length) {
        for (let idx = 0; idx < trackRowsEl.children.length; idx++) {
          trackRowsEl.children[idx].setAttribute('aria-pressed', String(idx === activeTrackRowIndex));
        }
        const chips = trackItemsEl.querySelectorAll('.ml-track-chip');
        if (chips.length === orderedItems.length) {
          for (let i = 0; i < orderedItems.length; i++) {
            const el = orderedItems[i];
            const chip = chips[i];
            chip.setAttribute('aria-pressed', String(el.id === selectedId));
            const dotColor = guidanceElementDotColor(el);
            let dot = chip.querySelector('.ml-track-dot');
            if (dotColor) {
              if (!dot) {
                dot = document.createElement('span');
                dot.className = 'ml-track-dot';
                chip.prepend(dot);
              }
              dot.style.background = dotColor;
            } else if (dot) {
              dot.remove();
            }
            const textEl = chip.querySelector('.ml-track-chip-text');
            const caption = guidanceElementCaption(el);
            if (textEl && textEl.textContent !== caption) textEl.textContent = caption;
          }
          return;
        }
      }
      trackStructureSignature = structureSig;

      if (state.rows.length > 1) {
        trackRowsEl.replaceChildren(...state.rows.map((row, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ml-track-row-btn';
          btn.textContent = String(idx + 1);
          btn.setAttribute('aria-label', `切换到第 ${idx + 1} 行`);
          btn.setAttribute('aria-pressed', String(idx === activeTrackRowIndex));
          btn.addEventListener('click', () => {
            activeTrackRowIndex = idx;
            renderGuidanceTrack();
          });
          return btn;
        }));
      } else {
        trackRowsEl.replaceChildren();
      }

      if (!activeRow || !activeRow.elements.length) {
        const empty = document.createElement('span');
        empty.className = 'ml-track-empty';
        empty.textContent = state.rows.length > 1 ? `第 ${activeTrackRowIndex + 1} 行为空 · 点右侧 ＋ 添加` : '空牌面 · 点右侧 ＋ 添加元素';
        trackItemsEl.replaceChildren(empty);
        return;
      }

      const lanes = fixed
        ? [
            { id: 'left', label: '左', items: activeRow.elements.filter(el => (el.props.elementAlign || 'left') === 'left') },
            { id: 'center', label: '中', items: activeRow.elements.filter(el => el.props.elementAlign === 'center') },
            { id: 'right', label: '右', items: activeRow.elements.filter(el => el.props.elementAlign === 'right').slice().reverse() },
          ]
        : [{ id: 'left', label: '', items: activeRow.elements }];
      const hasMultiLanes = fixed && lanes.filter(l => l.items.length > 0).length > 1;
      const nodes = [];
      for (const lane of lanes) {
        if (!lane.items.length) continue;
        if (hasMultiLanes && lane.label) {
          const tag = document.createElement('span');
          tag.className = 'ml-track-lane-tag';
          tag.textContent = lane.label;
          nodes.push(tag);
        }
        for (const el of lane.items) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'ml-track-chip';
          chip.setAttribute('aria-pressed', String(el.id === selectedId));
          const dotColor = guidanceElementDotColor(el);
          if (dotColor) {
            const dot = document.createElement('span');
            dot.className = 'ml-track-dot';
            dot.style.background = dotColor;
            chip.append(dot);
          }
          const text = document.createElement('span');
          text.className = 'ml-track-chip-text';
          text.textContent = guidanceElementCaption(el);
          chip.append(text);
          chip.addEventListener('click', () => {
            global.App.select(el.id);
            syncAll();
          });
          nodes.push(chip);
        }
      }
      trackItemsEl.replaceChildren(...nodes);
    }

    function renderGuidanceRows() {
      if (editor !== 'guidance' || !rowsBody || !global.App?.state) return;
      const state = global.App.state;
      const selectedId = global.App.selection?.elementId || null;
      const sig = [
        selectedId || '',
        ...state.rows.map(row => row.id + ':' + row.elements.map(el => el.id + '/' + guidanceElementCaption(el)).join(',')),
      ].join('|');
      if (sig === rowsSignature) return;
      rowsSignature = sig;
      rowsBody.replaceChildren(...state.rows.map((row, rowIndex) => {
        const card = document.createElement('section');
        card.className = 'ml-row-card';

        const head = document.createElement('div');
        head.className = 'ml-row-card-head';
        const title = document.createElement('span');
        title.className = 'ml-row-card-title';
        title.textContent = `第 ${rowIndex + 1} 行 · ${row.elements.length} 个元素`;

        const actions = document.createElement('div');
        actions.className = 'ml-row-card-actions';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'ml-row-action-btn';
        upBtn.textContent = '上移';
        upBtn.disabled = rowIndex === 0;
        upBtn.addEventListener('click', () => {
          global.App.update(st => global.SignState.moveRow(st, rowIndex, rowIndex - 1));
        });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'ml-row-action-btn';
        downBtn.textContent = '下移';
        downBtn.disabled = rowIndex === state.rows.length - 1;
        downBtn.addEventListener('click', () => {
          global.App.update(st => global.SignState.moveRow(st, rowIndex, rowIndex + 1));
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ml-row-action-btn';
        delBtn.dataset.danger = 'true';
        delBtn.textContent = '删行';
        delBtn.disabled = state.rows.length <= 1;
        delBtn.addEventListener('click', async () => {
          if (row.elements.length > 0 && global.SignUI?.confirmDialog) {
            const ok = await global.SignUI.confirmDialog(`确定删除第 ${rowIndex + 1} 行（含 ${row.elements.length} 个元素）吗？`, '删除行', '删除', 'delete');
            if (!ok) return;
          }
          global.App.update(st => global.SignState.deleteRow(st, row.id));
        });

        actions.append(upBtn, downBtn, delBtn);
        head.append(title, actions);

        const chips = document.createElement('div');
        chips.className = 'ml-row-chips';
        if (!row.elements.length) {
          const empty = document.createElement('p');
          empty.className = 'ml-row-empty';
          empty.textContent = '空行 — 点轨道右侧「＋」可添加元素';
          chips.append(empty);
        } else {
          for (const el of row.elements) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'ml-row-chip';
            chip.setAttribute('aria-pressed', String(el.id === selectedId));
            const label = document.createElement('span');
            label.textContent = guidanceElementCaption(el);
            chip.append(label);
            chip.addEventListener('click', () => {
              activeTrackRowIndex = rowIndex;
              global.App.select(el.id);
              syncAll();
            });
            chips.append(chip);
          }
        }

        card.append(head, chips);
        return card;
      }));
    }

    // ─── 9. 图标化选中元素上下文条 ───
    function makeCtxBtn(opts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ml-ctx-btn' + (opts.text ? '' : ' ml-ctx-icon-only');
      if (opts.role) btn.dataset.mlContext = opts.role;
      if (opts.primary) btn.dataset.primary = 'true';
      if (opts.danger) btn.dataset.danger = 'true';
      if (opts.disabled) btn.disabled = true;
      if (opts.ariaLabel) {
        btn.setAttribute('aria-label', opts.ariaLabel);
        btn.title = opts.ariaLabel;
      }
      btn.innerHTML = (opts.icon ? iconSvg(opts.icon) : '') + (opts.text ? `<span>${opts.text}</span>` : '');
      btn.addEventListener('click', opts.onClick);
      return btn;
    }

    function makeIconGroup(items, groupLabel) {
      const group = document.createElement('div');
      group.className = 'ml-ctx-group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', groupLabel);
      for (const item of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ml-ctx-icon-btn';
        btn.innerHTML = iconSvg(item.icon);
        btn.setAttribute('aria-label', item.label);
        btn.title = item.label;
        if (item.pressed !== undefined) btn.setAttribute('aria-pressed', String(item.pressed));
        if (item.disabled) btn.disabled = true;
        if (item.dataAttr) btn.setAttribute(item.dataAttr[0], item.dataAttr[1]);
        btn.addEventListener('click', item.onClick);
        group.append(btn);
      }
      return group;
    }

    function syncContextBar() {
      if (!isActive()) return;

      if (editor === 'guidance') {
        const selId = global.App?.selection?.elementId || null;
        const found = selId && global.App?.state && global.SignState?.findElement(global.App.state, selId);
        if (!found) {
          if (contextBarSignature !== 'g:none') {
            contextBarSignature = 'g:none';
            navTabs.hidden = false;
            contextBar.hidden = true;
          }
          return;
        }
        const { rowIndex, index, element } = found;
        const row = global.App.state.rows[rowIndex];
        const canLeft = global.SignRender?.canMoveVisualElement
          ? global.SignRender.canMoveVisualElement(global.App.state, global.App.layout, element.id, -1)
          : index > 0;
        const canRight = global.SignRender?.canMoveVisualElement
          ? global.SignRender.canMoveVisualElement(global.App.state, global.App.layout, element.id, 1)
          : Boolean(row && index < row.elements.length - 1);
        const currentAlign = element.props.elementAlign || 'left';
        const sig = `g:${element.id}:${activeSheet !== 'left'}:${global.App.state.widthMode}:${currentAlign}:${canLeft}:${canRight}`;
        if (sig === contextBarSignature) return;
        contextBarSignature = sig;
        if (activeSheet === 'right') syncColorPickerInert(rightPanel);

        navTabs.hidden = true;
        contextBar.hidden = false;
        const items = [
          makeCtxBtn({
            icon: 'edit', text: '编辑', role: 'edit', primary: activeSheet !== 'left', ariaLabel: '编辑元素属性',
            onClick: () => {
              activeSheet = null;
              openSheet('right', 'context-edit');
              clickPropertyTab('edit');
            },
          }),
        ];
        if (global.App.state.widthMode === 'fixed') {
          items.push(makeIconGroup([
            { icon: 'alignLeft', label: '元素贴左', pressed: currentAlign === 'left', dataAttr: ['data-ml-align', 'left'], onClick: () => global.App.setAlignment('elementAlign', 'left') },
            { icon: 'alignCenter', label: '元素居中', pressed: currentAlign === 'center', dataAttr: ['data-ml-align', 'center'], onClick: () => global.App.setAlignment('elementAlign', 'center') },
            { icon: 'alignRight', label: '元素贴右', pressed: currentAlign === 'right', dataAttr: ['data-ml-align', 'right'], onClick: () => global.App.setAlignment('elementAlign', 'right') },
          ], '元素对齐'));
        }
        items.push(makeIconGroup([
          {
            icon: 'left', label: '向左移动', disabled: !canLeft,
            onClick: () => global.App.update(st => global.SignRender?.moveVisualElementsBy
              ? global.SignRender.moveVisualElementsBy(st, global.App.layout, [element.id], -1)
              : global.SignState.moveElementBy(st, element.id, -1)),
          },
          {
            icon: 'right', label: '向右移动', disabled: !canRight,
            onClick: () => global.App.update(st => global.SignRender?.moveVisualElementsBy
              ? global.SignRender.moveVisualElementsBy(st, global.App.layout, [element.id], 1)
              : global.SignState.moveElementBy(st, element.id, 1)),
          },
        ], '调换顺序'));
        items.push(
          makeCtxBtn({
            icon: 'trash', role: 'delete', danger: true, ariaLabel: '删除元素',
            onClick: () => { global.App.deleteSelection(); closeSheets(); },
          }),
          makeCtxBtn({
            icon: 'check', role: 'done', ariaLabel: '完成编辑',
            onClick: () => { global.App.select(null); closeSheets(); },
          }),
        );
        contextBar.replaceChildren(...items);
        return;
      }

      if (editor === 'platform') {
        const key = global.App?.selectedKey || null;
        if (!key) {
          if (contextBarSignature !== 'p:none') {
            contextBarSignature = 'p:none';
            navTabs.hidden = false;
            contextBar.hidden = true;
          }
          return;
        }
        const stationIds = global.App?.selectedStationIds?.() || [];
        const singleStation = stationIds.length === 1;
        const isCurrent = singleStation && stationIds[0] === global.App.state.currentId;
        const foundStation = singleStation && global.PlatformState?.findStation ? global.PlatformState.findStation(global.App.state, stationIds[0]) : null;
        const stationCount = foundStation ? (foundStation.branch ? foundStation.branch.stations.length : global.App.state.stations.length) : (global.App?.state?.stations?.length || 0);
        const stationIdx = foundStation ? foundStation.index : (singleStation ? global.App.state.stations.findIndex(s => s.id === stationIds[0]) : -1);
        const isBranchStation = !!(foundStation && foundStation.branch);
        const sig = `p:${key}:${singleStation}:${isCurrent}:${stationIdx}:${stationCount}:${isBranchStation}`;
        if (sig === contextBarSignature) return;
        contextBarSignature = sig;
        if (activeSheet === 'right') syncColorPickerInert(rightPanel);

        navTabs.hidden = true;
        contextBar.hidden = false;
        const items = [
          makeCtxBtn({
            icon: 'edit', text: '编辑', role: 'edit', primary: true, ariaLabel: '编辑选中项',
            onClick: () => {
              activeSheet = null;
              openSheet('right', 'context-edit');
              clickPropertyTab('edit');
            },
          }),
        ];
        if (singleStation) {
          items.push(makeCtxBtn({
            icon: 'locate', text: isCurrent ? '本站' : '设本站', role: 'current', disabled: isCurrent, ariaLabel: isCurrent ? '已是本站' : '设为本站',
            onClick: () => document.getElementById('set-current')?.click(),
          }));
          items.push(makeIconGroup([
            { icon: 'up', label: '站点前移', disabled: stationIdx <= 0, onClick: () => document.getElementById('station-up')?.click() },
            { icon: 'down', label: '站点后移', disabled: stationIdx < 0 || stationIdx >= stationCount - 1, onClick: () => document.getElementById('station-down')?.click() },
          ], '调整站序'));
          items.push(makeCtxBtn({
            icon: 'trash', role: 'delete', danger: true, ariaLabel: '删除站点',
            disabled: !isBranchStation && (global.App?.state?.stations?.length || 0) <= 1,
            onClick: () => { document.getElementById('station-delete')?.click(); closeSheets(); },
          }));
        }
        items.push(makeCtxBtn({
          icon: 'check', role: 'done', ariaLabel: '完成编辑',
          onClick: () => { global.App.deselect(); closeSheets(); },
        }));
        contextBar.replaceChildren(...items);
        return;
      }

      if (editor === 'transfer') {
        const retBtn = document.getElementById('transfer-return');
        const hasSelection = retBtn && !retBtn.hidden;
        if (!hasSelection) {
          if (contextBarSignature !== 't:none') {
            contextBarSignature = 't:none';
            navTabs.hidden = false;
            contextBar.hidden = true;
          }
          return;
        }
        const patternTab = rightPanel?.querySelector('.property-tabs [data-property-tab-button="appearance"]');
        const hasPatternTab = Boolean(patternTab && !patternTab.hidden);
        const turnCcw = document.getElementById('transfer-tool-turn-counterclockwise');
        const turnCw = document.getElementById('transfer-tool-turn');
        const hasTurn = Boolean(turnCw && !turnCw.hidden);
        const sig = `t:${hasPatternTab}:${hasTurn}`;
        if (sig === contextBarSignature) return;
        contextBarSignature = sig;
        if (activeSheet === 'right') syncColorPickerInert(rightPanel);

        navTabs.hidden = true;
        contextBar.hidden = false;
        const items = [
          makeCtxBtn({
            icon: 'edit', text: '编辑', role: 'edit', primary: true, ariaLabel: '编辑属性',
            onClick: () => {
              activeSheet = null;
              openSheet('right', 'context-edit');
              clickPropertyTab('edit');
            },
          }),
        ];
        if (hasPatternTab) {
          items.push(makeCtxBtn({
            icon: 'pattern', text: '底纹', role: 'pattern', ariaLabel: '编辑底纹',
            onClick: () => {
              activeSheet = null;
              openSheet('right', 'context-appearance');
              clickPropertyTab('appearance');
            },
          }));
        }
        if (hasTurn) {
          items.push(makeIconGroup([
            { icon: 'turnCcw', label: '逆时针转向 45°', onClick: () => turnCcw?.click() },
            { icon: 'turnCw', label: '顺时针转向 45°', onClick: () => turnCw.click() },
          ], '调整箭头方向'));
        }
        items.push(makeCtxBtn({
          icon: 'check', role: 'done', ariaLabel: '完成编辑',
          onClick: () => { retBtn.click(); closeSheets(); },
        }));
        contextBar.replaceChildren(...items);
      }
    }

    function syncTopbarState() {
      if (nativeUndo && undoBtn.disabled !== nativeUndo.disabled) undoBtn.disabled = nativeUndo.disabled;
      if (nativeRedo && redoBtn.disabled !== nativeRedo.disabled) redoBtn.disabled = nativeRedo.disabled;
      if (dimensionsEl) {
        const dims = parseDimensions();
        const nextText = dims ? `${dims.width}×${dims.height}` : '';
        if (nextText !== lastDimsText) {
          lastDimsText = nextText;
          zoomDimsEl.textContent = nextText;
        }
      }
      if (activePopover === 'export') syncExportSheet();
    }

    function syncAll() {
      syncTopbarState();
      syncSheetTitles();
      syncContextBar();
      if (editor === 'guidance') {
        renderGuidanceTrack();
        if (activeSheet === 'rows') renderGuidanceRows();
      }
    }

    // 同一帧内合并所有 DOM 变动与交互事件，避免一次点击触发多次重复重绘。
    function scheduleSync() {
      if (!isActive() || syncRafId) return;
      syncRafId = global.requestAnimationFrame(() => {
        syncRafId = 0;
        if (isActive()) syncAll();
      });
    }

    const stateObserver = new MutationObserver(scheduleSync);
    for (const el of [nativeUndo, nativeRedo, dimensionsEl, document.getElementById('station-count'),
      document.getElementById('right-panel-title'), document.getElementById('property-heading'),
      document.getElementById('transfer-heading'), document.getElementById('transfer-return'),
      document.getElementById('transfer-tool-turn')]) {
      if (el) stateObserver.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    }

    document.addEventListener('click', scheduleSync, true);
    document.addEventListener('input', scheduleSync, true);
    document.addEventListener('change', scheduleSync, true);

    if (viewport) {
      viewport.addEventListener('click', event => {
        if (!isActive()) return;
        const onGraphic = event.target.closest?.('.element, [data-element-key], [data-station-id], [data-transfer-element], button');
        if (!onGraphic && activeSheet) closeSheets();
      });
    }

    // ─── 10. 手机首次引导：分步展示卡片流 ───
    const tutDialog = document.createElement('dialog');
    tutDialog.id = 'mobile-tutorial-dialog';
    tutDialog.setAttribute('aria-labelledby', 'ml-tut-title');
    tutDialog.innerHTML = `
      <div class="ml-tut-head">
        <span class="ml-tut-badge" data-ml-tut-badge></span>
        <button type="button" class="ml-tut-skip" data-ml-tutorial-skip>跳过</button>
      </div>
      <div class="ml-tut-stage">
        <div class="ml-tut-visual" data-ml-tut-visual></div>
        <h2 class="ml-tut-title" id="ml-tut-title" tabindex="-1"></h2>
        <p class="ml-tut-desc" data-ml-tut-desc></p>
        <ul class="ml-tut-tips" data-ml-tut-tips></ul>
      </div>
      <div class="ml-tut-foot">
        <div class="ml-tut-dots" role="tablist" aria-label="引导步骤"></div>
        <div class="ml-tut-actions">
          <button type="button" class="btn" data-ml-tutorial-prev hidden>上一步</button>
          <button type="button" class="btn btn-primary" data-ml-tutorial-next>下一步</button>
        </div>
      </div>`;
    body.append(tutDialog);

    const slides = tutorialSlides(editor);
    let slideIndex = 0;
    const tutBadge = tutDialog.querySelector('[data-ml-tut-badge]');
    const tutVisual = tutDialog.querySelector('[data-ml-tut-visual]');
    const tutTitle = tutDialog.querySelector('#ml-tut-title');
    const tutDesc = tutDialog.querySelector('[data-ml-tut-desc]');
    const tutTips = tutDialog.querySelector('[data-ml-tut-tips]');
    const tutDots = tutDialog.querySelector('.ml-tut-dots');
    const tutPrev = tutDialog.querySelector('[data-ml-tutorial-prev]');
    const tutNext = tutDialog.querySelector('[data-ml-tutorial-next]');
    const tutSkip = tutDialog.querySelector('[data-ml-tutorial-skip]');
    const tutStage = tutDialog.querySelector('.ml-tut-stage');

    const dotButtons = slides.map((s, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'ml-tut-dot';
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', `第 ${idx + 1} 步：${s.title}`);
      dot.addEventListener('click', () => showSlide(idx, true));
      tutDots.append(dot);
      return dot;
    });

    function showSlide(index, animate = false) {
      const previous = slideIndex;
      slideIndex = Math.max(0, Math.min(slides.length - 1, index));
      const slide = slides[slideIndex];
      tutBadge.textContent = slide.badge;
      tutVisual.innerHTML = slideIllustration(slide.visual);
      tutTitle.textContent = slide.title;
      tutDesc.textContent = slide.description;
      tutTips.replaceChildren(...slide.tips.map(text => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      }));
      dotButtons.forEach((dot, i) => dot.setAttribute('aria-selected', String(i === slideIndex)));
      tutPrev.hidden = slideIndex === 0;
      tutNext.textContent = slideIndex === slides.length - 1 ? '开始使用' : '下一步';
      if (animate && previous !== slideIndex && global.EditorMotion?.reveal) {
        global.EditorMotion.reveal(tutStage, slideIndex > previous ? 1 : -1);
      }
    }

    function finishTutorial() {
      markTutorialSeen(editor);
      if (tutDialog.open) tutDialog.close();
    }

    function openTutorial() {
      if (tutDialog.open || document.querySelector('dialog:modal, .modal-mask')) return;
      showSlide(0, false);
      tutDialog.showModal();
      tutTitle.focus({ preventScroll: true });
    }

    tutPrev.addEventListener('click', () => showSlide(slideIndex - 1, true));
    tutNext.addEventListener('click', () => {
      if (slideIndex >= slides.length - 1) finishTutorial();
      else showSlide(slideIndex + 1, true);
    });
    tutSkip.addEventListener('click', finishTutorial);
    tutDialog.addEventListener('cancel', event => {
      event.preventDefault();
      finishTutorial();
    });

    let swipeStartX = null;
    tutStage.addEventListener('touchstart', event => {
      if (event.touches.length === 1) swipeStartX = event.touches[0].clientX;
    }, { passive: true });
    tutStage.addEventListener('touchend', event => {
      if (swipeStartX === null || !event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - swipeStartX;
      swipeStartX = null;
      if (Math.abs(dx) < 42) return;
      if (dx < 0 && slideIndex < slides.length - 1) showSlide(slideIndex + 1, true);
      else if (dx > 0 && slideIndex > 0) showSlide(slideIndex - 1, true);
    }, { passive: true });

    function maybeOpenTutorial() {
      if (!isActive()) return false;
      if (global.EditorPreferences?.read?.().showTutorial && !tutorialSeen(editor)) {
        openTutorial();
        return true;
      }
      return false;
    }

    function openPanel(identifier) {
      if (!isActive()) return;
      if (identifier === config.rightId) {
        activeSheet = null;
        openSheet('right', 'context-edit');
      } else if (identifier === config.leftId) {
        activeSheet = null;
        openSheet('left', config.tabs[0]?.id || 'left');
      }
    }

    api.openTutorial = openTutorial;
    api.maybeOpenTutorial = maybeOpenTutorial;
    api.openPanel = openPanel;
    api.sync = scheduleSync;
    api.closeSheets = closeSheets;

    layoutQuery.addEventListener('change', applyLayoutAttribute);
    applyLayoutAttribute();

    (async () => {
      if (!global.App?.ready && editor === 'transfer') {
        await new Promise(resolve => {
          if (global.App?.ready) { resolve(); return; }
          const onReady = () => { global.removeEventListener('editor-app-ready', onReady); resolve(); };
          global.addEventListener('editor-app-ready', onReady);
          setTimeout(onReady, 5000);
        });
      }
      try { if (global.App?.ready) await global.App.ready; } catch { /* 忽略字体超时 */ }
      if (isActive()) {
        syncAll();
        if (global.top === global) maybeOpenTutorial();
      }
    })();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
