(function (global) {
  'use strict';

  const core = global.SignCore;

  function metrics(state, measure) {
    const station = global.PlatformState.neighbors(state).current;
    const currentBranch = global.PlatformState.findStation ? global.PlatformState.findStation(state, state.currentId)?.branch : null;
    const lineColor = (currentBranch && currentBranch.color) || state.color;
    const output = state.sizes.information;
    const { width, height } = output;
    const center = width / 2;
    const narrow = state.informationVariant === 'narrow';
    // 短牌需要给站名留出空间，避免圆形标志占满整个牌面。
    const headerScale = narrow ? Math.min(1, height / 512) : 1;
    const nodes = [];
    const elements = [];
    const usedFonts = {};
    const textColor = core.contrastTextColor(state.background);
    const chinese = station.zh.trim();
    const english = station.en.trim();
    const scale = state.fontScale;

    function shape(tag, attributes, role) {
      nodes.push({ tag, attrs: { ...attributes, 'data-role': role } });
    }

    function ink(value, size, weight, family) {
      const edges = measure.ink(value, family, weight, size);
      const ascent = measure.ascent(value, family, weight, size);
      return { value, size, family, weight, ascent, left: edges.abl, width: edges.abl + edges.abr,
        height: ascent + measure.descent(value, family, weight, size) };
    }

    function fit(values, size, maxWidth, maxHeight, weight = 700, family = core.FONT_ZH) {
      let labels;
      for (let attempt = 0; attempt < 8; attempt++) {
        labels = values.map(value => ink(value, size, weight, family));
        const factor = Math.min(maxWidth / Math.max(...labels.map(label => label.width)),
          maxHeight / Math.max(...labels.map(label => label.height)));
        if (factor >= 1) break;
        size *= factor * 0.99;
      }
      return labels;
    }

    function text(label, horizontal, vertical, fill, role, rotated = false) {
      const x = horizontal - label.width / 2;
      const y = vertical - label.height / 2;
      const attrs = { x: x + label.left, y: y + label.ascent, fill, 'font-family': label.family,
        'font-weight': label.weight, 'font-size': label.size, 'data-role': role };
      if (rotated) attrs.transform = 'rotate(90 ' + horizontal + ' ' + vertical + ')';
      usedFonts[label.family === core.FONT_NUM ? 'num400' : 'zh' + label.weight] = true;
      const bounds = { x, y, width: label.width, height: label.height };
      nodes.push({ tag: 'text', attrs, text: label.value, bounds });
      return rotated ? { x: horizontal - label.height / 2, y: vertical - label.width / 2,
        width: label.height, height: label.width } : bounds;
    }

    function group(part, label, draw) {
      const key = 'information:' + state.informationVariant + ':' + part;
      const start = nodes.length;
      const boxes = draw();
      if (!boxes.length) return;
      const offset = state.adjustments[key] || { x: 0, y: 0 };
      const left = Math.min(...boxes.map(box => box.x));
      const top = Math.min(...boxes.map(box => box.y));
      const right = Math.max(...boxes.map(box => box.x + box.width));
      const bottom = Math.max(...boxes.map(box => box.y + box.height));
      for (const { attrs } of nodes.slice(start)) {
        attrs['data-element-key'] = key;
        attrs['data-station-id'] = station.id;
        if (offset.x || offset.y) attrs.transform = 'translate(' + offset.x + ' ' + offset.y + ') ' + (attrs.transform || '');
      }
      elements.push({ key, stationId: station.id, kind: 'station-name', label,
        box: { x: left + offset.x, y: top + offset.y, width: right - left, height: bottom - top } });
    }

    function englishLines() {
      if (!english) return [];
      const words = english.split(/\s+/);
      if (words.length === 1 || ink(english, 38 * scale, 600, core.FONT_EN).width <= 482) return [english];
      let best = [english];
      let shortest = Infinity;
      for (let index = 1; index < words.length; index++) {
        const lines = [words.slice(0, index).join(' '), words.slice(index).join(' ')];
        const widths = lines.map(line => ink(line, 38 * scale, 600, core.FONT_EN).width);
        if (widths[0] <= 482 && widths[1] <= 482) best = lines;
        else if (Math.max(...widths) < shortest && shortest > 482) best = lines;
        shortest = Math.min(shortest, Math.max(...widths));
      }
      return best;
    }

    function wallTitle() {
      const boxes = [];
      if (chinese) {
        const [name] = fit([chinese], 70 * scale, 482, 85);
        boxes.push(text(name, center, english ? 179 : 230, textColor, 'information-chinese'));
      }
      const lines = englishLines();
      if (lines.length) {
        const labels = fit(lines, 38 * scale, 482, lines.length === 2 ? 41 : 59, 600, core.FONT_EN);
        const first = chinese ? 265 : 230 - (lines.length - 1) * 24;
        labels.forEach((label, index) => boxes.push(text(label, center, first + index * 48, textColor, 'information-english')));
      }
      return boxes;
    }

    function narrowTitle() {
      const boxes = [];
      const characters = Array.from(chinese);
      const englishWidth = english ? ink(english, 40 * scale, 600, core.FONT_EN).width : 0;
      const gap = english && chinese ? 36 * headerScale : 0;
      const available = height - 210 * headerScale - gap;
      const lineHeight = 115 * scale;
      const ratio = Math.min(1, available / (characters.length * lineHeight + englishWidth || 1));
      const step = lineHeight * ratio;
      let top = 177 * headerScale;
      if (characters.length) {
        const labels = fit(characters, 108 * scale * ratio, 156, step * 0.88);
        for (const label of labels) {
          boxes.push(text(label, center, top + step * 0.44, textColor, 'information-chinese'));
          top += step;
        }
        top += gap - step * 0.12;
      }
      if (english) {
        const [name] = fit([english], 40 * scale * ratio, height - top - 24 * headerScale, 72, 600, core.FONT_EN);
        boxes.push(text(name, center, top + name.width / 2, textColor, 'information-english', true));
      }
      return boxes;
    }

    function badge() {
      const y = narrow ? 96 * headerScale : 472;
      const radius = narrow ? 72 * headerScale : 96;
      const inside = narrow ? 64 * headerScale : 86;
      const lower = narrow ? 58 * headerScale : 76;
      const divider = narrow ? y : y + 4;
      const line = state.line.trim().replace(/^(\d+)\s*号线$/, '$1');
      const code = station.code.trim();
      shape('circle', { cx: center, cy: y, r: radius, fill: '#FFFFFF' }, 'information-rim');
      shape('circle', { cx: center, cy: y, r: inside, fill: lineColor }, 'information-badge');
      shape('path', { d: 'M' + (center - lower) + ' ' + divider + 'a' + lower + ' ' + (narrow ? 58 * headerScale : 72) + ' 0 0 0 ' + (lower * 2) + ' 0Z', fill: '#FFFFFF' }, 'information-lower');
      function number(value, vertical, size, fill, role) {
        if (!value) return;
        const digits = /^\d+$/.test(value);
        const [label] = fit([value], size, inside * 1.39, size * 0.76, digits ? 400 : 700, digits ? core.FONT_NUM : core.FONT_ZH);
        text(label, center, vertical, fill, role);
      }
      number(line, y - (narrow ? 31 * headerScale : 39), narrow ? 65 * headerScale : 84, core.contrastTextColor(lineColor), 'information-line');
      number(code, y + (narrow ? 27 * headerScale : 37), narrow ? 52 * headerScale : 75, lineColor, 'information-code');
      return [{ x: center - radius, y: y - radius, width: radius * 2, height: radius * 2 }];
    }

    shape('rect', { x: 0, y: 0, width, height: narrow ? 96 * headerScale : 80, fill: lineColor }, 'information-band');
    if (!narrow) shape('rect', { x: 0, y: 472, width, height: 168, fill: lineColor }, 'information-band');
    group('title', '本站站名', narrow ? narrowTitle : wallTitle);
    group('badge', '线路号与站号', badge);
    return { width, height, output, background: state.background, frame: { x: 0, y: 0, scale: 1 },
      nodes, elements, stationIds: [station.id], usedFonts };
  }

  global.PlatformInformation = { metrics };
})(globalThis);
