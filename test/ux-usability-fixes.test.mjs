import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

function readProjectFile(rel) {
  return readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');
}

function loadScripts(paths, extra = {}) {
  const context = { console, Math, Date, JSON, Object, Array, Set, Map, RegExp, Number, String, Boolean, Error, Promise, structuredClone, ...extra };
  context.globalThis = context;
  context.window = context;
  for (const rel of paths) {
    const filename = fileURLToPath(new URL('../' + rel, import.meta.url));
    runInNewContext(readFileSync(filename, 'utf8'), context, { filename });
  }
  return context;
}

test('导出前检查准确显示导向全部元素类型名称并区分出入口与出口编号提示', () => {
  const { EditorWorkflow } = loadScripts(['js/editor-workflow.js']);
  const details = EditorWorkflow.inspectDetails('guidance', {
    rows: [{
      id: 'r1',
      elements: [
        { id: 'e1', type: 'small-bilingual-text', props: { textZh: '换乘', textEn: '' } },
        { id: 'e2', type: 'big-number', props: { text: '' } },
        { id: 'e3', type: 'entrance', props: { code: '' } },
        { id: 'e4', type: 'exit', props: { code: '' } },
      ],
    }],
  });
  assert.equal(details.length, 4);
  assert.match(details[0].location, /小号双语文本/);
  assert.match(details[1].location, /大文本/);
  assert.match(details[2].location, /出入口/);
  assert.equal(details[2].detail, '缺少出入口编号');
  assert.match(details[3].location, /出口/);
  assert.equal(details[3].detail, '缺少出口编号');
});

test('导出前检查点击定位使用真实 DOM 属性选择器滚动到目标', () => {
  const queried = [];
  const scrolled = [];
  function makeNode(tag) {
    return {
      tag,
      dataset: {},
      children: [],
      attributes: {},
      classList: { toggle() {} },
      setAttribute(k, v) { this.attributes[k] = v; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = [...items]; },
      addEventListener() {},
      showModal() { this.open = true; },
      close() { this.open = false; this.onclose?.(); },
      remove() {},
    };
  }
  const guidanceBtn = makeNode('button');
  const platformBtn = makeNode('button');
  const body = { append(node) { this.dialog = node; } };
  const doc = {
    body,
    getElementById: id => id === 'guidance-review' ? guidanceBtn : id === 'platform-review' ? platformBtn : null,
    createElement: tag => makeNode(tag),
    querySelector(selector) {
      queried.push(selector);
      if (selector === '#sign-svg g.element[data-element-id="el-9"]' || selector === '#station-list [data-id="st-2"]') {
        return { scrollIntoView: () => scrolled.push(selector) };
      }
      return null;
    },
  };
  const ctx = loadScripts(['js/editor-workflow.js'], {
    document: doc,
    App: { select() {} },
    EditorPanels: { expand() {} },
  });

  ctx.EditorWorkflow.review('guidance', {
    rows: [{ id: 'r1', elements: [{ id: 'el-9', type: 'big-number', props: { text: '' } }] }],
  });
  guidanceBtn.onclick();
  body.dialog.children[1].children[0].children[0].children[0].onclick();
  assert(scrolled.includes('#sign-svg g.element[data-element-id="el-9"]'), '导向定位应命中 data-element-id，实际查询：' + queried.join(', '));

  ctx.EditorWorkflow.review('platform', {
    currentId: 'st-1',
    stations: [{ id: 'st-2', code: '', zh: '新站', en: 'New' }],
  });
  platformBtn.onclick();
  body.dialog.children[1].children[0].children[0].children[0].onclick();
  assert(scrolled.includes('#station-list [data-id="st-2"]'), '站台定位应命中 data-id，实际查询：' + queried.join(', '));
});

test('换乘标识导出文件名仅包含当前版式实际可见线路', () => {
  const src = readProjectFile('js/transfer/main.js');
  assert(!src.includes("board.arrangement === 'single'"), '换乘导出文件名不应使用不存在的 single 排列值');
  assert.match(src, /exportBaseName[\s\S]*state\.groups\(project\)/, '换乘导出文件名应从当前可见分组 state.groups(project) 提取线路');
});

test('导向右键菜单为文本线路读取 blockColor 并为创建副本与清除内边距配置图标', () => {
  const src = readProjectFile('js/interact.js');
  assert(!src.includes('el.props.barColor'), 'text-line 色条颜色属性应为 blockColor 而非 barColor');
  assert.match(src, /id:\s*'el-clear-padding'[\s\S]{0,120}(?:controlIcon|icon):/, '清除左右内边距菜单项应配置图标');
  assert.match(src, /id:\s*'el-duplicate'[\s\S]{0,120}(?:controlIcon|icon):/, '创建副本菜单项应配置图标');
});

test('SignUI 确认与输入弹窗具备对话框语义并支持按 Escape 键取消关闭', async () => {
  const listeners = new Map();
  function makeEl(tag) {
    const el = {
      tagName: tag.toUpperCase(),
      attributes: {},
      className: '',
      dataset: {},
      style: {},
      children: [],
      isConnected: true,
      inert: false,
      value: '',
      classList: {
        set: new Set(),
        add(c) { this.set.add(c); },
        remove(c) { this.set.delete(c); },
      },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
      remove() { this.isConnected = false; },
      focus() {},
      select() {},
      addEventListener(type, fn) {
        if (!this._listeners) this._listeners = new Map();
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      },
      querySelector(sel) {
        if (sel === '[data-act="ok"]') return this._find(n => n.attributes?.['data-act'] === 'ok');
        return null;
      },
      _find(pred) {
        if (pred(this)) return this;
        for (const c of this.children) {
          if (typeof c === 'object' && c._find) {
            const hit = c._find(pred);
            if (hit) return hit;
          }
        }
        return null;
      },
    };
    return el;
  }
  const modalRoot = makeEl('div');
  const doc = {
    activeElement: null,
    createElement: tag => makeEl(tag),
    createTextNode: text => ({ text }),
    getElementById: id => id === 'modal-root' ? modalRoot : null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
  };
  const ctx = loadScripts(['js/ui.js'], {
    document: doc,
    SignCore: { SVG_NS: 'http://www.w3.org/2000/svg' },
    EditorMotion: { afterMotion(_el, cb) { cb(); } },
  });

  const confirmPromise = ctx.SignUI.confirmDialog('确认删除？', '删除行');
  const confirmModal = modalRoot.children[0].children[0];
  assert.equal(confirmModal.getAttribute('role'), 'dialog');
  assert.equal(confirmModal.getAttribute('aria-modal'), 'true');
  for (const fn of [...(listeners.get('keydown') || [])]) {
    fn({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(await confirmPromise, false, 'confirmDialog 按 Escape 应取消并返回 false');
  assert.equal((listeners.get('keydown') || new Set()).size, 0, '关闭后应清理全局 keydown 监听');

  modalRoot.children = [];
  const promptPromise = ctx.SignUI.promptDialog('输入名称', '保存预设');
  const promptModal = modalRoot.children[0].children[0];
  assert.equal(promptModal.getAttribute('role'), 'dialog');
  assert.equal(promptModal.getAttribute('aria-modal'), 'true');
  for (const fn of [...(listeners.get('keydown') || [])]) {
    fn({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(await promptPromise, null, 'promptDialog 在非输入框焦点下按 Escape 也应取消并返回 null');
});

test('调色板管理弹窗文案更新为三个编辑器，换乘教程文案不再误称工具栏在下方', () => {
  const pmSrc = readProjectFile('js/palette-manager.js');
  assert(!pmSrc.includes('两个编辑器'), '自定义调色板管理不应再写过时的「两个编辑器」');
  assert(pmSrc.includes('三个编辑器'), '自定义调色板管理应明确说明「三个编辑器」共用');

  const tutSrc = readProjectFile('js/editor-tutorial.js');
  assert(!tutSrc.includes('并在下方弹出快捷工具栏'), '换乘教程不应误写工具栏固定在下方');
});

test('站台批量生成方向下拉不再出现反向行车方向(正向)绕口令且站点标签不生硬劈字', () => {
  const batchDialogSrc = readProjectFile('js/platform/batch-dialog.js');
  assert(!batchDialogSrc.includes('反向行车方向'), '方向下拉选项不应出现「反向行车方向（正向…）」自相矛盾表述');
  const css = readProjectFile('platform.css');
  assert(!/#batch-generation-stations\s+label\s*\{[^}]*overflow-wrap:\s*anywhere/.test(css), '站点复选框不应使用 overflow-wrap: anywhere 生硬断汉字');
});

test('导向属性面板在单行无行背景色时显示牌面灰框，选中空白占位无可见排版项时隐藏空排版区', () => {
  const panelSrc = readProjectFile('js/panel.js');
  assert(panelSrc.includes('牌面灰框'), '单行且未单独设色时外观区标题应显示「牌面灰框」而非空头「行背景与灰框」');
  assert.match(panelSrc, /syncLayoutVisibility|layout\.hidden\s*=/, '元素属性面板应同步隐藏没有任何可见控件的空排版 section');
});

test('C-1 / C-2: 选色板色块提供短线路编号标识，且三端默认配色统一为重庆', () => {
  const { SignCore } = loadScripts(['js/core.js']);
  assert.equal(SignCore.DEFAULT_CITY, 'chongqing');
  const cq = SignCore.citySwatches('chongqing');
  assert.equal(cq[0].short, '1');
  assert.equal(cq.find(s => s.name === '环线')?.short, '环');
  assert.equal(cq.find(s => s.name === '出口黄')?.short, '出');
  const cd = SignCore.citySwatches('chengdu');
  assert.equal(cd.find(s => s.name.startsWith('S1线'))?.short, 'S1');
  assert.equal(cd.find(s => s.name === '蓉2号线')?.short, '蓉2');
  const storageSrc = readProjectFile('js/storage.js');
  const uiSrc = readProjectFile('js/ui.js');
  assert.match(storageSrc, /paletteCity:\s*'chongqing'/);
  assert.match(uiSrc, /paletteCity:\s*'chongqing'/);
});

test('C-8: 纯本地离线拼音模块准确转换常见轨道站名、多音字和导向短语', () => {
  const { SignPinyin } = loadScripts(['js/pinyin.js']);
  assert.equal(SignPinyin.toEnglish('人民广场'), "People's Square");
  assert.equal(SignPinyin.toEnglish('沙坪坝'), 'Shapingba');
  assert.equal(SignPinyin.toEnglish('重庆西站'), 'Chongqing West Station');
  assert.equal(SignPinyin.toEnglish('较场口'), 'Jiaochangkou');
  assert.equal(SignPinyin.toEnglish('环线'), 'Loop Line');
  assert.equal(SignPinyin.toEnglish('1号线'), 'Line 1');
  assert.equal(SignPinyin.toEnglish('小龙坎'), 'Xiaolongkan');
  assert.equal(SignPinyin.toEnglish(''), '');
});

test('C-6: 三套编辑器内置参考模板均可正常构建合法状态对象', () => {
  const ctx = loadScripts([
    'js/core.js', 'js/palettes.js', 'js/icons.js', 'js/directions.js',
    'js/state.js', 'assets/platform-patterns.js', 'js/platform/patterns.js',
    'js/transfer/state.js', 'js/platform/reference.js', 'js/platform/vertical-reference.js',
    'js/platform/state.js', 'js/templates.js',
  ]);
  const guidanceTpls = ctx.SignTemplates.guidance();
  const transferTpls = ctx.SignTemplates.transfer();
  const platformTpls = ctx.SignTemplates.platform();
  assert(guidanceTpls.length >= 4, '导向标识应提供至少 4 套参考模板');
  assert(transferTpls.length >= 3, '换乘标识应提供至少 3 套参考模板');
  assert(platformTpls.length >= 3, '站台标识应提供至少 3 套参考模板');
  for (const tpl of guidanceTpls) {
    const sign = tpl.build();
    assert(Array.isArray(sign.rows) && sign.rows.some(r => r.elements.length > 0), tpl.name + ' 应生成非空导向牌');
  }
  for (const tpl of transferTpls) {
    const tr = tpl.build();
    assert.equal(tr.kind, 'transfer-sign');
    assert(ctx.TransferState.groups(tr).length >= 1);
  }
  for (const tpl of platformTpls) {
    const pf = tpl.build();
    assert(Array.isArray(pf.stations) && pf.stations.length >= 4);
  }
});

test('G-1~G-7 / T-1~T-5 / P-1~P-6 / 视觉去噪: 关键易用性优化与圆角收敛到位', () => {
  const css = readProjectFile('style.css');
  assert.match(css, /\.panel-section\s*\{[^}]*border-radius:\s*0;/, '右栏属性分节应去除套壳圆角');
  assert.match(css, /\.row-band\s+\.row-actions\s*\{[^}]*left:\s*calc\(100%\s*\+\s*\d+px\)/, '导向行操作按钮应移出牌面右侧避免遮挡元素');
  assert.match(css, /\.toast\s*\{[^}]*pointer-events:\s*auto;\s*cursor:\s*pointer;/, 'Toast 应支持点击立即关闭');

  const indexHtml = readProjectFile('index.html');
  assert.match(indexHtml, /id="guidance-png-scale"[\s\S]*?<option value="2" selected>2×<\/option>/, '导向默认导出倍率应统一为 2×');
  assert.match(indexHtml, /id="transfer-png-scale"[\s\S]*?<option value="2" selected>2×<\/option>/, '换乘默认导出倍率应统一为 2×');
  assert(indexHtml.includes('id="transfer-line-pinyin"'), '换乘文字线路应提供拼音生成入口');
  assert(indexHtml.includes('js/pinyin.js') && indexHtml.includes('js/templates.js'));

  const transferMain = readProjectFile('js/transfer/main.js');
  assert(transferMain.includes('共用箭头') && transferMain.includes('分组换乘'), '换乘版式按钮应附直白业务副标');
  assert(transferMain.includes('上 1 下 1') && transferMain.includes('上 1 下 2') && transferMain.includes('上 2 下 1'), '换乘分组按钮应改用直白上下描述');

  const platformHtml = readProjectFile('platform.html');
  assert(platformHtml.includes('id="vertical-variant-seg"'), '站台纵向线路图应升级为图示分段按钮组');
  assert(platformHtml.includes('id="hanging-height-presets"'), '站台吊板短边应提供地铁/单轨一键芯片');
  assert(platformHtml.includes('id="element-offset-details"'), '站台位置微调应默认折叠以释放一屏空间');
  assert(platformHtml.includes('id="batch-insert-sample"'), '站台批量编辑应提供插入示例行入口');
  assert(platformHtml.includes('id="station-en-pinyin"'), '站台英文站名应提供拼音生成入口');

  const platformClipboard = readProjectFile('js/platform/clipboard.js');
  assert.match(platformClipboard, /historyWrap\.hidden\s*=\s*!entries\.length/, '无剪贴板历史时应自动隐藏粘贴历史下拉');

  assert(!css.includes('.panel-advanced > summary::before'), '折叠条不应再叠加重复的左侧箭头');
  assert.match(css, /\.cp-swatches\s+\.cp-swatch,\s*\.custom-color\s*\{[^}]*border-radius:\s*50%;/, '色板色块应保持正圆形');
  assert.match(css, /\.row-height-presets\s*\{[^}]*display:\s*flex;/, '行高与吊板短边预设应采用等宽一体式分段轨道');
  const pmSrc = readProjectFile('js/palette-manager.js');
  assert(pmSrc.includes('pm-rows-header'), '调色板列表应使用顶部统一表头避免每行重复标签');
  const panelSrc = readProjectFile('js/panel.js');
  assert(panelSrc.includes('field-switch-block'), '线路名下沉说明文字应独立成行，不挤在开关行内');
});

