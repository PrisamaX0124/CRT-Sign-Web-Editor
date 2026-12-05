(function (window) {
  'use strict';

  const document = window.document;
  const preferences = window.EditorPreferences;
  const editor = document.body.dataset.editor;
  const tutorials = {
    guidance: {
      name: '导向标识',
      steps: [
        ['#left-panel .panel-header', '第 1 步：往牌面添加元素', '点左栏的箭头、数字线路、双语文本、分隔线或图标即可添加到当前行，也可以直接拖到指定位置。'],
        ['#guidance-zoom', '第 2 步：拖动微调与缩放画布', '直接左右拖动元素可自由对齐并吸附到参考线，拖到别的行可跨行换位；滚轮以鼠标为中心缩放，按住 Shift 滚轮横向平移。'],
        ['#right-panel .property-heading-row', '第 3 步：修改文字、配色与上传图标', '点选任意元素后，在右侧改双语文字、线路号（自动匹配城市配色）或上传自定义 PNG/SVG 徽标；点空白处返回整牌尺寸（支持按 0.5–1.5 格一键设行高）与灰框设置。'],
        ['#right-panel .image-export', '第 4 步：复制图片、导出或上传图床', '底部支持导出 1×/2×/4× PNG、矢量 SVG、一键复制 PNG 到剪贴板或直传图床；文件名会自动带当前项目名，随时可按 Ctrl+Z 撤销。'],
      ],
    },
    transfer: {
      name: '换乘标识',
      steps: [
        ['#transfer-modes', '第 1 步：切换版式 A / 版式 B', '版式 A 的线路共用一组箭头和文字；版式 B 支持单线、1+1、1+2、2+1 四种上下分组，两种版式各自独立保存。'],
        ['#transfer-content .panel-header', '第 2 步：选择分组与牌面元素', '在左侧切换线路分组，或直接点画布上的彩色线路条、箭头和双语换乘文字进行编辑。'],
        ['#transfer-properties .property-heading-row', '第 3 步：配置线路名、底纹与对齐', '在右侧输入数字（如 6）自动配色，或填文字线路与英文名；在「外观」中可为每条线路单独开关底纹或上传自定义纹样。按 Ctrl+Z 可撤销。'],
        ['#transfer-properties .image-export', '第 4 步：导出图片或保存预设', '底部可直接导出 PNG/SVG、复制 PNG 到剪贴板或上传图床；「项目」标签中可将两套版式一起存为预设或项目 JSON。'],
      ],
    },
    platform: {
      name: '站台标识',
      steps: [
        ['#platform-content .panel-header', '第 1 步：添加和排列站点', '左侧可逐站添加、拖动排序或「批量编辑」一次性粘贴全线站点；点击站点可编辑内容，点定位图标可设为本站。'],
        ['.editor-header .mode-tabs', '第 2 步：三种版式共用一套线路数据', '页眉中间可一键切换全线吊板、本站吊板和纵向线路图，无需重复录站。'],
        ['#platform-properties .property-heading-row', '第 3 步：编辑线路、换乘与底纹', '点选任意站点可改编号、双语站名与换乘线路；点空白处返回整牌设置线路色、方向与底纹。'],
        ['#platform-properties .image-export', '第 4 步：单张导出、复制或全线批量打包', '底部支持导出 PNG/SVG、一键复制 PNG、上传图床，还能点「批量生成」为整条线路的每个站点自动打包 ZIP。'],
      ],
    },
  };

  const tutorial = tutorials[editor];
  const trigger = document.querySelector('[data-open-tutorial]');
  const header = trigger.closest('.editor-header');
  const preview = document.querySelector('.editor-choices [aria-current] img');
  const welcome = document.createElement('dialog');
  welcome.className = 'tutorial-welcome';
  welcome.setAttribute('aria-labelledby', 'tutorial-title');
  welcome.innerHTML = `
    <div class="tutorial-art"><img alt=""></div>
    <div class="tutorial-intro">
      <h2 id="tutorial-title"></h2>
      <p>四步带你从零做出第一块轨道交通标识牌。</p>
      <div class="tutorial-actions">
        <button type="button" class="btn" data-tutorial-skip>暂不查看</button>
        <button type="button" class="btn btn-primary" data-tutorial-start autofocus>开始教程</button>
      </div>
    </div>`;
  welcome.querySelector('img').src = preview.src;
  welcome.querySelector('h2').textContent = tutorial.name + '入门';

  const bubble = document.createElement('div');
  bubble.className = 'tutorial-bubble';
  bubble.setAttribute('popover', 'manual');
  bubble.setAttribute('role', 'dialog');
  bubble.setAttribute('aria-labelledby', 'tutorial-step-title');
  bubble.setAttribute('aria-describedby', 'tutorial-step-description');
  bubble.innerHTML = `
    <div class="tutorial-bubble-heading">
      <span class="tutorial-progress"></span>
      <button type="button" class="icon-btn tutorial-close" aria-label="结束教程" title="结束教程">×</button>
    </div>
    <h2 id="tutorial-step-title" tabindex="-1"></h2>
    <p id="tutorial-step-description"></p>
    <div class="tutorial-actions">
      <button type="button" class="btn" data-tutorial-back>上一步</button>
      <button type="button" class="btn btn-primary" data-tutorial-next>下一步</button>
    </div>`;
  document.body.append(welcome, bubble);

  const progress = bubble.querySelector('.tutorial-progress');
  const stepTitle = bubble.querySelector('h2');
  const description = bubble.querySelector('p');
  const back = bubble.querySelector('[data-tutorial-back]');
  const next = bubble.querySelector('[data-tutorial-next]');
  let step = 0;
  let target;
  let guideOpen = false;
  const observer = new ResizeObserver(placeBubble);

  function placeBubble() {
    if (!guideOpen) return;
    const bounds = target.getBoundingClientRect();
    const frame = document.documentElement;
    const margin = 12;
    const gap = 10;
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    const below = bounds.bottom + gap;
    const above = bounds.top - gap - height;
    const placeBelow = below + height <= frame.clientHeight - margin || above < margin;
    const centerLeft = bounds.left + bounds.width / 2;
    const centerTop = bounds.top + bounds.height / 2;
    const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(value, maximum));
    let side = placeBelow ? 'below' : 'above';
    let left = clamp(centerLeft - width / 2, margin, frame.clientWidth - width - margin);
    let top = clamp(placeBelow ? below : above, margin, frame.clientHeight - height - margin);
    let pointer = clamp(centerLeft - left, 20, width - 20);
    if (target.closest('.editor-left') && bounds.right + gap + width <= frame.clientWidth - margin) {
      side = 'right';
      left = bounds.right + gap;
    } else if (target.closest('.editor-right') && bounds.left - gap - width >= margin) {
      side = 'left';
      left = bounds.left - gap - width;
    }
    if (side === 'right' || side === 'left') {
      top = clamp(centerTop - height / 2, margin, frame.clientHeight - height - margin);
      pointer = clamp(centerTop - top, 20, height - 20);
    }
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
    bubble.style.setProperty('--tutorial-pointer', pointer + 'px');
    bubble.dataset.side = side;
    if (!bubble.dataset.positioned) {
      bubble.getBoundingClientRect();
      bubble.dataset.positioned = 'true';
    }
  }

  function clearTarget() {
    observer.disconnect();
    target?.removeAttribute('data-tutorial-target');
  }

  function showStep(index) {
    clearTarget();
    step = index;
    const [selector, heading, text] = tutorial.steps[step];
    target = document.querySelector(selector);
    const panel = target.closest('.editor-left, .editor-right');
    if (panel) window.EditorPanels.expand(panel.id);
    target.setAttribute('data-tutorial-target', '');
    progress.textContent = '第 ' + (step + 1) + ' 步，共 ' + tutorial.steps.length + ' 步';
    stepTitle.textContent = heading;
    description.textContent = text;
    back.hidden = step === 0;
    next.textContent = step === tutorial.steps.length - 1 ? '完成' : '下一步';
    placeBubble();
    observer.observe(target);
    observer.observe(header);
    if (panel) observer.observe(panel);
    stepTitle.focus({ preventScroll: true });
  }

  function openWelcome() {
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

  function endGuide() {
    guideOpen = false;
    delete bubble.dataset.positioned;
    clearTarget();
    bubble.hidePopover();
    trigger.focus({ preventScroll: true });
  }

  trigger.addEventListener('click', () => guideOpen ? endGuide() : openWelcome());
  welcome.querySelector('[data-tutorial-skip]').addEventListener('click', dismissWelcome);
  welcome.addEventListener('cancel', event => { event.preventDefault(); dismissWelcome(); });
  welcome.querySelector('[data-tutorial-start]').addEventListener('click', () => {
    closeWelcome();
    guideOpen = true;
    bubble.showPopover();
    showStep(0);
  });
  bubble.querySelector('.tutorial-close').addEventListener('click', endGuide);
  back.addEventListener('click', () => showStep(step - 1));
  next.addEventListener('click', () => step === tutorial.steps.length - 1 ? endGuide() : showStep(step + 1));
  // 气泡中的复制、按键和点击应交给浏览器处理，以免改动选中的标识牌内容。
  for (const type of ['click', 'keydown', 'copy', 'cut', 'paste']) {
    bubble.addEventListener(type, event => event.stopPropagation());
  }
  window.addEventListener('resize', placeBubble);
  document.addEventListener('scroll', placeBubble, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !guideOpen || document.querySelector('dialog:modal, .modal-mask')) return;
    event.preventDefault();
    endGuide();
  }, true);

  document.addEventListener('DOMContentLoaded', async () => {
    if (window.top !== window) return;
    try { await window.App.ready; }
    catch { return; }
    if (preferences.read().showTutorial && !preferences.tutorialSeen(editor)) openWelcome();
  });
})(window);
