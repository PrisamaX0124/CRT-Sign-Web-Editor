/* Modified by PrisamaX0124, 2026-10-05: guidance sign and platform editor enhancements; see docs/fork-changes.md. */
/**
 * main.js — 启动装配
 *
 * 字体、项目和编辑器启动。
 */
(function (global) {
  'use strict';

  var FONT_TIMEOUT_MS = 12000;   // 字体分片加载的兜底放行时限
  var FONT_SLOW_HINT_MS = 4500;  // 超过此时长更新提示文案

  function initialFontLoadPlan(state) {
    var used = SignExporters.collectUsedFonts(state);
    used.zh400 = true;
    used.num400 = true;
    var specs = global.SignFontManager
      ? global.SignFontManager.specsForUsedFonts(used, SignCore.FONT_LOAD_SPECS)
      : SignCore.FONT_LOAD_SPECS;
    var chars = SignExporters.collectUsedCharacters(state);
    var sample = '人民广场出口入口号线换乘 Station Exit Line 0123456789' +
      Object.keys(chars).map(function (key) { return chars[key]; }).join('');
    return { specs: specs, sampleText: sample };
  }

  function wireStaticButtons() {
    document.getElementById('guidance-undo').addEventListener('click', App.undo);
    document.getElementById('guidance-redo').addEventListener('click', App.redo);
    document.getElementById('close-element-btn').addEventListener('click', function () {
      if (App.presetPreviewId) App.previewPreset(null);
      else App.select(null);
      document.getElementById('right-panel-title').focus({ preventScroll: true });
    });

    App.previewZoom = PreviewZoom.create({
      viewport: document.getElementById('canvas-scroll'),
      stage: document.getElementById('canvas-area'),
      paper: document.getElementById('canvas-wrap'),
      graphic: document.getElementById('sign-svg'),
      controls: document.getElementById('guidance-zoom'),
      addRow: document.getElementById('add-row-btn'),
      onChange: SignInteract.positionElementToolbar,
    });
  }

  function boot() {
    if (document.getElementById('app').hidden) return;
    var loader = global.EditorLoader.createSession({
      editor: 'guidance',
      stages: [
        { id: 'fonts', label: '标识牌字体', weight: 65, detail: '等待中' },
        { id: 'projects', label: '本地项目与存档', weight: 20, detail: '等待中' },
        { id: 'workspace', label: '排版与元素库', weight: 15, detail: '等待中' },
      ],
    });

    var initialState = SignStorage.loadAutosave() || SignState.createSign();
    var fontPlan = initialFontLoadPlan(initialState);

    App.state = initialState;
    App.prefs = SignStorage.loadPrefs();

    function serializeProject() { return SignState.serializeSign(App.state); }
    App.exportProject = function () {
      SignStorage.exportProject(serializeProject, 'sign-project-' + SignStorage.timestamp() + '.json', SignUI.toast);
    };
    const library = SignProjects.createLibrary({
      databaseName: 'public-guidance-projects',
      legacyKey: SignStorage.AUTOSAVE_KEY,
      legacyName: '原有导向项目',
      createDefault: SignState.createSign,
      serialize: SignState.serializeSign,
      deserialize: SignState.deserializeSign,
      projectMigration: {
        key: 'legacy-guidance-presets-v1',
        apply: SignPresets.migrateLegacy,
        onError: () => SignUI.toast('旧版预设暂未迁入，原数据仍在浏览器中', 'warning'),
      },
      describe: state => ({
        rowCount: state.rows.length,
        elementCount: state.rows.reduce((count, row) => count + row.elements.length, 0),
        presetCount: state.presets?.length || 0,
      }),
    });

    SignInteract.init();
    SignClipboard.init();
    wireStaticButtons();
    loader.setStage('projects', 'active', 0.25, '读取偏好与存档', '正在读取本地项目…');
    App.autosave = SignProjectDialog.init(App, {
      library,
      editor: 'guidance',
      graphic: document.getElementById('sign-svg'),
      fileInput: document.getElementById('guidance-project-file'),
      notice: SignUI.toast,
      exportProject: App.exportProject,
      deserialize: SignState.deserializeSign,
      limitSize: false,
      drawThumbnail: async (state, signal) => {
        await App.ready;
        signal.throwIfAborted();
        const drawing = document.createElementNS(SignCore.SVG_NS, 'svg');
        const size = SignRender.renderSignInto(drawing, state, App.measure, { clean: true });
        return {
          drawing,
          size,
          usedFonts: SignExporters.collectUsedFonts(state),
          fontOptions: { characters: SignExporters.collectUsedCharacters(state) },
        };
      },
      formatDetails: project => (project.rowCount ?? 0) + ' 行 · ' + (project.elementCount ?? 0) +
        ' 个元素 · ' + (project.presetCount ?? 0) + ' 个预设',
    });

    // 字体加载与本地项目初始化并行执行，缩短首屏等待时间。
    var fontsPromise = loader.loadFonts(fontPlan.specs, {
      sampleText: fontPlan.sampleText,
      timeoutMs: FONT_TIMEOUT_MS,
      slowHintMs: FONT_SLOW_HINT_MS,
      stageId: 'fonts',
      onLateReady: function () {
        if (!App.state) return;
        App.measure = SignCore.createCanvasMeasurer();
        App.renderAll();
        SignUI.toast('标识牌字体已就绪，已按真实字形重新排版', 'success');
      },
    });
    var projectPromise = App.autosave.ready.then(function () {
      loader.setStage('projects', 'done', 1, '已同步本地项目');
    });

    App.ready = Promise.all([fontsPromise, projectPromise]).then(function (results) {
      var fontsReady = results[0];
      loader.setStage('workspace', 'active', 0.5, '构建元素库与画布', '正在渲染标识牌…');
      App.measure = SignCore.createCanvasMeasurer();
      if (global.MobileLite?.isActive?.()) {
        // 手机 Lite 版默认不展开元素抽屉，首帧后再空闲构建元素库预览 SVG。
        if (typeof global.requestIdleCallback === 'function') {
          global.requestIdleCallback(function () { SignPanel.ensurePaletteBuilt?.(); }, { timeout: 600 });
        } else {
          global.setTimeout(function () { SignPanel.ensurePaletteBuilt?.(); }, 120);
        }
      } else {
        SignPanel.buildPalette();
      }
      App.renderAll();
      loader.setStage('workspace', 'done', 1, '界面已就绪');
      loader.finish('准备就绪');
      if (!fontsReady) SignUI.toast('部分字体加载较慢，将在后台继续重试；也可在「设置」导入本机字体', 'warning');
      if (global.SignFontManager) {
        global.SignFontManager.watchFontUpdates(function () {
          App.measure = SignCore.createCanvasMeasurer();
          App.renderAll();
        });
      }
      if (!fontsReady && document.fonts && document.fonts.status !== 'loaded') {
        document.fonts.ready.then(function () { App.measure = SignCore.createCanvasMeasurer(); App.renderAll(); });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
