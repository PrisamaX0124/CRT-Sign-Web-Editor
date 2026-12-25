import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const readText = path => readFileSync(new URL(path, root), 'utf8');

function extractColors(svg) {
  return [...svg.matchAll(/#([0-9a-f]{6})\b/gi)].map(match => match[1].toUpperCase());
}

function isChromatic(hex) {
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  return Math.max(red, green, blue) - Math.min(red, green, blue) >= 30;
}

function extractBackgroundStops(svg) {
  const gradient = svg.match(/<linearGradient\b[^>]*id="[^"]*-bg"[^>]*>([\s\S]*?)<\/linearGradient>/i);
  if (!gradient) return [];
  return [...gradient[1].matchAll(/stop-color="#([0-9a-f]{6})"/gi)].map(match => match[1].toUpperCase());
}

function extractBorderStyle(svg) {
  const rect = svg.match(/<rect\b[^>]*x="0\.75"[^>]*>/i);
  if (!rect) return null;
  const stroke = rect[0].match(/stroke="([^"]+)"/i)?.[1]?.toUpperCase() || '';
  const opacity = rect[0].match(/stroke-opacity="([^"]+)"/i)?.[1] || '';
  return `${stroke}@${opacity}`;
}

function extractForegroundColors(svg) {
  const withoutDefs = svg.replace(/<defs>[\s\S]*?<\/defs>/i, '');
  const withoutFrame = withoutDefs.replace(/<rect\b[^>]*(?:width="32"|x="0\.75")[^>]*\/>/gi, '');
  return new Set(
    [...withoutFrame.matchAll(/(?:fill|stroke)="#([0-9a-f]{6})"/gi)].map(match => match[1].toUpperCase()),
  );
}

test('三个编辑器各自拥有独立的彩色圆角矢量图标', () => {
  const names = ['guidance', 'transfer', 'platform'];
  const contents = names.map(name => {
    const file = new URL(`assets/editor-icons/${name}.svg`, root);
    assert.equal(existsSync(file), true, `缺少图标文件 assets/editor-icons/${name}.svg`);
    const svg = readFileSync(file, 'utf8');
    assert.match(svg, /viewBox="0 0 32 32"/, `${name}.svg 应使用 32×32 坐标栅格`);
    assert.match(svg, /<rect[^>]*width="32"[^>]*height="32"[^>]*rx="8"/, `${name}.svg 外框应为圆角矩形`);
    const chromatic = extractColors(svg).filter(isChromatic);
    assert.ok(chromatic.length >= 2, `${name}.svg 不应为纯黑白色`);
    return svg.trim();
  });
  assert.equal(new Set(contents).size, 3, '三个编辑器的图标内容应互不相同');
});

function extractSheenStops(svg) {
  const gradient = svg.match(/<linearGradient\b[^>]*id="[^"]*-sheen"[^>]*>([\s\S]*?)<\/linearGradient>/i);
  if (!gradient) return [];
  return [...gradient[1].matchAll(/stop-opacity="([^"]+)"/gi)].map(match => match[1]);
}

test('三个编辑器的图标与 Favicon 采用统一暗底、光泽、内描边及纯白主图形配点睛色风格', () => {
  const names = ['guidance', 'transfer', 'platform'];
  const icons = names.map(name => ({
    name,
    svg: readText(`assets/editor-icons/${name}.svg`),
  }));

  const bgStops = icons.map(({ svg }) => extractBackgroundStops(svg).join('->'));
  assert.deepEqual(
    [...new Set(bgStops)],
    ['283956->162134'],
    `三个编辑器图标应沿用换乘图标统一的深冷暗底渐变 #283956->#162134，当前为: ${bgStops.join(', ')}`,
  );

  const sheens = icons.map(({ svg }) => extractSheenStops(svg).join('->'));
  assert.equal(new Set(sheens).size, 1, `三个编辑器图标应共用同一套顶部光泽，当前为: ${sheens.join(', ')}`);

  const borders = icons.map(({ svg }) => extractBorderStyle(svg));
  assert.deepEqual(
    [...new Set(borders)],
    ['#FFFFFF@0.16'],
    `三个编辑器图标应共用同一套内描边样式，当前为: ${borders.join(', ')}`,
  );

  const accentSets = [];
  for (const { name, svg } of icons) {
    const fgColors = extractForegroundColors(svg);
    assert.ok(fgColors.has('FFFFFF'), `${name}.svg 主图形应使用统一的纯白前景色 #FFFFFF`);
    const accents = [...fgColors].filter(hex => hex !== 'FFFFFF' && isChromatic(hex));
    assert.ok(accents.length >= 1, `${name}.svg 应保留至少一种鲜明点睛标识色`);
    accentSets.push(accents.sort().join('+'));
  }
  assert.equal(new Set(accentSets).size, 3, '三个编辑器图标的点睛标识色组合应各有区分');
});

test('三个编辑器页面均在页眉切换器左侧显示对应图标并配置页面图标', () => {
  const indexHtml = readText('index.html');
  const platformHtml = readText('platform.html');
  const mobileJs = readText('js/mobile-lite.js');

  assert.match(
    indexHtml,
    /<link\b[^>]*id="editor-favicon"[^>]*rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="assets\/editor-icons\/guidance\.svg\?v=[^"]+"[^>]*data-transfer-href="assets\/editor-icons\/transfer\.svg\?v=[^"]+"/,
    'index.html 应声明导向图标 favicon 并保留换乘图标切换地址',
  );
  assert.match(
    indexHtml,
    /<button[^>]*class="editor-switch"[^>]*>\s*<img[^>]*class="editor-switch-icon"[^>]*src="assets\/editor-icons\/guidance\.svg\?v=[^"]+"[^>]*>\s*<span>导向标识编辑器<\/span>/,
    'index.html 的切换器左侧应显示导向图标',
  );
  assert.match(
    indexHtml,
    /get\('editor'\)\s*===\s*'transfer'[\s\S]*editor-switch-icon/,
    'index.html 在换乘模式下应将切换器左侧图标切为换乘图标',
  );

  assert.match(
    platformHtml,
    /<link\b[^>]*rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="assets\/editor-icons\/platform\.svg\?v=[^"]+"/,
    'platform.html 应声明站台图标 favicon',
  );
  assert.match(
    platformHtml,
    /<button[^>]*class="editor-switch"[^>]*>\s*<img[^>]*class="editor-switch-icon"[^>]*src="assets\/editor-icons\/platform\.svg\?v=[^"]+"[^>]*>\s*<span>站台标识编辑器<\/span>/,
    'platform.html 的切换器左侧应显示站台图标',
  );

  assert.match(
    mobileJs,
    /class="ml-brand-icon"[^>]*assets\/editor-icons\/\$\{editor\}\.svg/,
    '手机 Lite 顶栏切换器左侧应显示当前编辑器图标',
  );
});

test('根目录和测试目录下的所有网页都配置了有效的页面图标', () => {
  const rootPages = readdirSync(root).filter(name => name.endsWith('.html'));
  const testPages = readdirSync(new URL('test/', root))
    .filter(name => name.endsWith('.html'))
    .map(name => `test/${name}`);
  const allPages = [...rootPages, ...testPages];
  assert.ok(allPages.length >= 25, '应覆盖根目录和测试目录的全部网页');

  for (const page of allPages) {
    const html = readText(page);
    const match = html.match(/<link\b[^>]*rel="icon"[^>]*href="([^"]+)"/i);
    assert.ok(match, `${page} 缺少 <link rel="icon">`);
    const cleanHref = match[1].split('?')[0];
    const resolved = new URL(cleanHref, new URL(page, root));
    assert.equal(existsSync(resolved), true, `${page} 引用的图标文件不存在: ${cleanHref}`);
  }
});
