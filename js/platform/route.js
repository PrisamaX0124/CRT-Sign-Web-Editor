/** Route hanging sign geometry is measured in the reference's 1536 × 384 content rectangle. */
(function (global) {
  'use strict';
  var Core = global.SignCore, Ref = global.PlatformReference, Q = Math.SQRT1_2;
  function layout(state, output) {
    output = output || state.sizes.route;
    var W = output.width, H = output.height, u = H / 384, count = state.stations.length;
    var dir = state.direction;
    var current = state.stations.findIndex(function (s) { return s.id === state.currentId; });
    var reference = state.routeLayout === 'reference';
    var baseGuide = Ref.guides['-1'];
    var leadMargin = baseGuide[0] * u;
    var trailMargin = (1536 - baseGuide[9]) * u;
    function transferMargin(station) {
      if (!station.transfers.length) return 0;
      var margin = (station.transfers.length === 1 ? 196 : 220) * u;
      if (station.transfers.some(function (t) { return t.type === 'text'; })) {
        var total = station.transfers.length, columns = Math.min(3, total), badgeScale = total > 2 ? .65 : 1;
        // Reserve the rotated assembly's outermost corner, including multi-transfer rows.
        margin = Math.max(margin, (109.584045 + ((columns - 1) * 110 + 75 * Q) * badgeScale + 8) * u);
        if (total === 1) margin = Math.max(margin, 208 * u);
      }
      return margin;
    }
    var first, last;
    if (dir === -1) {
      first = Math.max(leadMargin, transferMargin(state.stations[0]));
      last = W - trailMargin;
    } else {
      first = trailMargin;
      last = W - Math.max(leadMargin, transferMargin(state.stations[count - 1]));
    }
    if (last <= first + 32 * u) {
      first = dir === -1 ? W * .25 : W * .15;
      last = dir === -1 ? W * .85 : W * .75;
    }
    var guide = dir === -1 ? baseGuide : baseGuide.slice().reverse().map(function (x) { return 1536 - x; });
    var positions = state.stations.map(function (_, i) {
      if (count === 1) return W / 2;
      if (!reference) return first + i * (last - first) / (count - 1);
      var t = i * 9 / (count - 1), j = Math.min(8, Math.floor(t)), f = t - j;
      return first + ((guide[j] + (guide[j + 1] - guide[j]) * f - guide[0]) / (guide[9] - guide[0])) * (last - first);
    });
    var pitch = count > 1 ? Math.min.apply(null, positions.slice(1).map(function (x, i) { return x - positions[i]; })) : W;
    var detail = Math.min(1, pitch / (96 * u));
    // One assembly unit drives the bar, marker, notch and transfer junction.
    // Compressing a dense line must never move the branch off its own notch.
    var unit = u * detail, y = 196 * u, barH = 45 * unit;
    // Responsive positions are visible circle centres, including the current
    // badge. Only the unedited reference keeps its original travel-side offset.
    var badgeX = positions[current] + (reference ? dir * 21.584045 * unit : 0);
    var anchors = positions.map(function (x, i) { return i === current ? badgeX - dir * 21.584045 * unit : x; });
    var badgeY = y - 11.100937 * unit, badgeRadius = 42 * unit, badgeStroke = 4 * unit;
    // x = cx + direction * (y-cy-sqrt(2)*R): a 45-degree tangent to the
    // visible outer white edge, on the active side of the current-stop circle.
    var offset = state.adjustments['route:' + state.currentId] || { x: 0, y: 0 };
    var boundaryTop = badgeX + offset.x + dir * (y - badgeY - offset.y - Math.SQRT2 * (badgeRadius + badgeStroke / 2));
    var boundaryBottom = boundaryTop + dir * barH, outerRadius = badgeRadius + badgeStroke / 2;
    var touchX = badgeX + offset.x - dir * Q * outerRadius, touchY = badgeY + offset.y + Q * outerRadius;
    var activeBoundary = [[boundaryTop, y], [boundaryBottom, y + barH]];
    // Hide the tangent's upper extension inside the badge instead of leaving
    // a colored corner beside its white rim. The visible lower edge stays 45°.
    if (touchY > y) {
      activeBoundary = [[touchX, y]];
      if (touchY < y + barH) activeBoundary.push([touchX, touchY], [boundaryBottom, y + barH]);
      else activeBoundary.push([touchX, y + barH]);
    }
    return {
      W: W, H: H, u: u, current: current, reference: reference, positions: positions, pitch: pitch, unit: unit, y: y, barH: barH, badgeX: badgeX, anchors: anchors,
      badgeY: badgeY, badgeRadius: badgeRadius, badgeStroke: badgeStroke, boundaryTop: boundaryTop, boundaryBottom: boundaryBottom, activeBoundary: activeBoundary
    };
  }
  function metrics(state, measure) {
    var output = state.sizes.route, geo = layout(state), W = geo.W, H = geo.H, u = geo.u, current = geo.current;
    var dir = state.direction;
    var positions = geo.positions, pitch = geo.pitch, unit = geo.unit, y = geo.y, barH = geo.barH, badgeX = geo.badgeX, anchors = geo.anchors;
    var nodes = [], elements = [], context;
    function mutedInk(factor) { return '#' + state.muted.slice(1).match(/../g).map(function (v) { return Math.round(parseInt(v, 16) * factor).toString(16).padStart(2, '0'); }).join(''); }
    var mutedNumber = mutedInk(.7), mutedName = mutedInk(.8);
    // Notch and transfer clearance top edge is 24*unit wide, mirrored around the circle centre.
    function junctionFor(x) { return { left: x - (dir === -1 ? 23.956045 : 24 - 23.956045) * unit, scale: unit }; }
    function node(tag, attrs, value, bounds, matrix) {
      if (context) { attrs['data-element-key'] = context.key; attrs['data-station-id'] = context.id; }
      var n = { tag: tag, attrs: attrs };
      if (value !== undefined) n.text = value;
      if (bounds) n.bounds = bounds;
      if (matrix) { attrs.transform = 'matrix(' + matrix.join(' ') + ')'; n.matrix = matrix; }
      nodes.push(n); return n;
    }
    function rect(x, top, w, h, fill, role) { node('rect', { x: x, y: top, width: w, height: h, fill: fill, 'data-role': role }); }
    function polygon(points, fill, role) { node('polygon', { points: points.map(function (p) { return p.join(','); }).join(' '), fill: fill, 'data-role': role }); }
    function circle(x, top, r, fill, stroke, sw, role) { node('circle', { cx: x, cy: top, r: r, fill: fill, stroke: stroke || 'none', 'stroke-width': sw || 0, 'data-role': role }); }
    function shapeBounds(n) {
      var a = n.attrs, b = n.bounds;
      if (!b) {
        if (n.tag === 'circle' || n.tag === 'ellipse') { var rx = a.rx || a.r, ry = a.ry || a.r, sw = (a['stroke-width'] || 0) / 2; b = { x: a.cx - rx - sw, y: a.cy - ry - sw, width: 2 * (rx + sw), height: 2 * (ry + sw) }; }
        else if (n.tag === 'rect') b = { x: a.x, y: a.y, width: a.width, height: a.height };
        else { var p = a.points.split(' ').map(function (s) { return s.split(',').map(Number); }), xs = p.map(function (v) { return v[0]; }), ys = p.map(function (v) { return v[1]; }); b = { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys), width: Math.max.apply(null, xs) - Math.min.apply(null, xs), height: Math.max.apply(null, ys) - Math.min.apply(null, ys) }; }
      }
      if (!n.matrix) return b;
      var m = n.matrix, p2 = [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(function (p) { return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]; }), xx = p2.map(function (p) { return p[0]; }), yy = p2.map(function (p) { return p[1]; });
      return { x: Math.min.apply(null, xx), y: Math.min.apply(null, yy), width: Math.max.apply(null, xx) - Math.min.apply(null, xx), height: Math.max.apply(null, yy) - Math.min.apply(null, yy) };
    }
    function begin(s) { context = { key: 'route:' + s.id, id: s.id, label: s.zh || s.code, start: nodes.length }; }
    function end() {
      var offset = state.adjustments[context.key] || { x: 0, y: 0 }, slice = nodes.slice(context.start), boxes = slice.map(shapeBounds);
      var x = Math.min.apply(null, boxes.map(function (b) { return b.x; })), top = Math.min.apply(null, boxes.map(function (b) { return b.y; }));
      var right = Math.max.apply(null, boxes.map(function (b) { return b.x + b.width; })), bottom = Math.max.apply(null, boxes.map(function (b) { return b.y + b.height; }));
      slice.forEach(function (n) { if (offset.x || offset.y) n.attrs.transform = 'translate(' + offset.x + ' ' + offset.y + ') ' + (n.attrs.transform || ''); });
      elements.push({ key: context.key, stationId: context.id, label: context.label, kind: 'route-station', box: { x: x + offset.x, y: top + offset.y, width: right - x, height: bottom - top } }); context = null;
    }
    function ink(value, family, weight, size) {
      var m = measure.ink(value, family, weight, size), a = measure.ascent(value, family, weight, size), d = measure.descent(value, family, weight, size);
      return { abl: m.abl, width: m.abl + m.abr, height: a + d, ascent: a, size: size };
    }
    function fitted(value, family, weight, size, maxWidth, maxHeight) {
      var m = ink(value, family, weight, size);
      for (var j = 0; j < 5; j++) { var k = Math.min(1, maxWidth / Math.max(.001, m.width), maxHeight / Math.max(.001, m.height)); if (k >= .9999) break; m = ink(value, family, weight, m.size * k * .999); }
      return m;
    }
    function text(value, left, top, m, family, weight, fill, role, matrix) {
      if (!value) return;
      node('text', { x: left + m.abl, y: top + m.ascent, fill: fill, 'font-family': family, 'font-weight': weight, 'font-size': m.size, 'data-role': role }, value, { x: left, y: top, width: m.width, height: m.height, maxWidth: m.width }, matrix);
    }
    function outlined(asset, fill, role, matrix, label) {
      var n = node('path', { d: asset.d, fill: fill, 'fill-rule': 'nonzero', 'data-role': role, 'aria-label': label }, undefined, asset.bounds, matrix); n.label = label;
      return n;
    }
    function numeral(value, x, top, scale, collection, role, fill, fontSize, maxWidth, maxHeight) {
      var asset = collection[value];
      if (asset) { outlined(asset, fill, role, [scale, 0, 0, scale, x - asset.center[0] * scale, top - asset.center[1] * scale], value); return; }
      if (role === 'station-code' && /^\d+$/.test(value)) {
        var digits = value.split('').map(function (c) { return Ref.numbers.stationDigits[c]; }), gap = 2;
        var width = digits.reduce(function (sum, d) { return sum + d.bounds.width; }, 0) + gap * (digits.length - 1);
        var k = Math.min(scale, maxWidth / width), left = x - width * k / 2, baseline = top + 8.404073 * k;
        digits.forEach(function (d) {
          outlined(d, fill, role, [k, 0, 0, k, left - d.bounds.x * k, baseline - 177.286 * k], value);
          left += (d.bounds.width + gap) * k;
        });
        return;
      }
      var family = /^\d+$/.test(value) ? Core.FONT_NUM : Core.FONT_ZH;
      var m = fitted(value, family, 400, fontSize, maxWidth, maxHeight); text(value, x - m.width / 2, top - m.height / 2, m, family, 400, fill, role);
    }
    function caption(s, x, isCurrent, paint) {
      var sample = Ref.stations.find(function (item) { return item.zh === s.zh; }), model = sample && (isCurrent ? sample.current : sample.normal);
      var originX = x - dir * (isCurrent ? 12 : 1.414605) * unit;
      var originY = y - (isCurrent ? 76 : 75.603) * unit;
      // Chinese and English have separate anchors, rotated -45° for left-bound
      // and +45° for right-bound travel so their ink boxes mirror horizontally.
      var offsets = isCurrent ? [[0, 0], [-dir * 29, 29]] : [[0, 0], [-dir * 25, 24.656]];
      ['zh', 'en'].forEach(function (lang, i) {
        var value = s[lang]; if (!value) return;
        var ox = originX + offsets[i][0] * unit, oy = originY + offsets[i][1] * unit;
        var weight = isCurrent ? 600 : 400, nominal = (lang === 'zh' ? (isCurrent ? 32 : 28) : (isCurrent ? 16 : 14)) * unit;
        var asset = model && model[lang], match = asset && (lang === 'zh' || s.en === sample.en);
        var bx = asset ? asset.bounds.x : (lang === 'zh' ? 1.6 : .7), by = asset ? asset.bounds.y : (lang === 'zh' ? 5.05 : 3.725);
        var bottom = asset ? asset.bounds.y + asset.bounds.height : (lang === 'zh' ? (isCurrent ? 35.53 : 31.071) : (isCurrent ? 17.305 : 15.868));
        var edgeClearance = dir === -1 ? W - ox - 2 * u : ox - 2 * u;
        var maxWidth = Math.max(.1, Math.min((oy - 2 * u) * Math.SQRT2 + (by - bx) * unit, edgeClearance * Math.SQRT2 - (bottom + bx) * unit));
        var maxHeight = Math.min((lang === 'zh' ? 32 : 16) * unit, pitch * .28);
        var zoom = Math.min(state.fontScale, 1);
        if (match) {
          zoom = Math.min(zoom, maxWidth / asset.bounds.width / unit, maxHeight / asset.bounds.height / unit);
          var scale = Math.max(.0001, zoom * unit), dy = bottom * unit - bottom * scale, dx = bx * unit - bx * scale;
          var span = dir === 1 ? (2 * asset.bounds.x + asset.bounds.width) * scale : 0;
          var tx = ox - dir * Q * (dx + dy) - Q * span;
          var ty = oy + Q * (-dx + dy) - Q * span;
          var label = outlined(asset, paint, 'name-' + lang, [Q * scale, dir * Q * scale, -dir * Q * scale, Q * scale, tx, ty], value);
          if (isCurrent) label.attrs['font-weight'] = weight;
          if (isCurrent && lang === 'en') {
            label.attrs.stroke = paint; label.attrs['stroke-width'] = .55; label.attrs['stroke-linejoin'] = 'round';
            label.bounds = { x: asset.bounds.x - .275, y: asset.bounds.y - .275, width: asset.bounds.width + .55, height: asset.bounds.height + .55 };
          }
        } else {
          var m = fitted(value, lang === 'zh' ? Core.FONT_ZH : Core.FONT_EN, weight, nominal * zoom, maxWidth, maxHeight);
          var localLeft = dir === -1 ? bx * unit : -bx * unit - m.width;
          text(value, localLeft, bottom * unit - m.height, m, lang === 'zh' ? Core.FONT_ZH : Core.FONT_EN, weight, paint, 'name-' + lang, [Q, dir * Q, -dir * Q, Q, ox, oy]);
        }
      });
    }
    function transfers(s, connector) {
      if (!s.transfers.length) return;
      var compact = s.transfers.length > 2, scale = connector.scale, circleScale = scale * (compact ? .7 : 1);
      var start = connector.left, primary = { x: start + (12 + dir * 97.628) * scale, y: y + 98 * scale };
      var named = s.transfers.some(function (t) { return t.type === 'text'; });
      if (named) {
        var columns = Math.min(3, s.transfers.length), rows = Math.ceil(s.transfers.length / 3), halfExtent = 75 * Q, pad = 4 * u;
        var availX = dir === -1 ? primary.x - pad : W - pad - primary.x;
        circleScale = Math.min(scale * (compact ? .65 : 1), availX / ((columns - 1) * 110 + halfExtent), (H - primary.y - pad) / ((rows - 1) * 78 + halfExtent));
        circleScale = Math.max(.0001, circleScale);
      }
      var r = 25 * circleScale;
      function skew(left, width, height, fill, role) {
        var dx = dir * height * Q * scale, dy = height * Q * scale;
        polygon([[left, y], [left + width * scale, y], [left + width * scale + dx, y + dy], [left + dx, y + dy]], fill, role);
      }
      skew(start, 24, 64, state.background, 'transfer-clearance');
      skew(start + 2 * scale, 20, 128, s.transfers[0].color, 'transfer-branch');
      s.transfers.forEach(function (t, i) {
        var cx = primary.x + (compact ? (-dir) * ((i % 3) * 55 - Math.floor(i / 3) * 40) : dir * i * 40) * circleScale;
        var cy = primary.y + (compact ? Math.floor(i / 3) * 55 : i * 40) * circleScale;
        if (named) { cx = primary.x + dir * (i % 3) * 110 * circleScale; cy = primary.y + Math.floor(i / 3) * 78 * circleScale; }
        if (t.type === 'text') {
          var rotation = dir === -1
            ? [Q, -Q, Q, Q, cx - Q * (cx + cy), cy + Q * (cx - cy)]
            : [Q, Q, -Q, Q, cx - Q * (cx - cy), cy - Q * (cx + cy)];
          node('rect', { x: cx - 2 * r, y: cy - r, width: 4 * r, height: 2 * r, rx: r / 3, fill: t.color, 'data-role': 'transfer-text-badge' }, undefined, { x: cx - 2 * r, y: cy - r, width: 4 * r, height: 2 * r }, rotation);
          var fg = Core.contrastTextColor(t.color);
          [['zh', t.nameZh, t.nameEn ? cy - r * .75 : cy - r * .45, r * .84, t.nameEn ? r * .88 : r * .9], ['en', t.nameEn, cy + r * .35, r * .5, r * .52]].forEach(function (p) {
            if (!p[1]) return;
            var m = fitted(p[1], Core.FONT_ZH, 400, p[3], r * 3.6, p[4]);
            text(p[1], cx - m.width / 2, p[2], m, Core.FONT_ZH, 400, fg, 'transfer-text-' + p[0], rotation);
          });
          return;
        }
        circle(cx, cy, r, t.color, null, 0, 'transfer-circle');
        numeral(t.number, cx, cy, circleScale, Ref.numbers.transfer, 'transfer-number', Core.contrastTextColor(t.color), 32 * circleScale, 40 * circleScale, 32 * circleScale);
      });
      // The multi-transfer reference deliberately hides both captions.
      if (s.transfers.length !== 1) return;
      var captionDx = 0, captionDy = 0;
      if (named) {
        // Keep the reference's caption size and ink gap beside the wider card.
        var extra = 2 * r - 25 * scale;
        captionDx = dir * Q * extra; captionDy = Q * extra;
        var en = Ref.transfer.en.bounds;
        var bottom = y + 161.284 * scale + Q * scale * (en.y + en.height - en.x) + captionDy;
        var lift = Math.max(0, bottom - (H - 4 * u));
        captionDx += dir * lift; captionDy -= lift;
      }
      [['zh', -70, 37.284], ['en', -61.999, 63.284]].forEach(function (p) {
        var asset = Ref.transfer[p[0]], span = 2 * asset.bounds.x + asset.bounds.width;
        var dx = dir === -1 ? p[1] : -p[1] - Q * span;
        var dy = dir === -1 ? p[2] : p[2] - Q * span;
        var ox = primary.x + dx * scale + captionDx, oy = primary.y + dy * scale + captionDy;
        outlined(asset, '#000000', 'transfer-caption', [Q * scale, dir * Q * scale, -dir * Q * scale, Q * scale, ox, oy], p[0] === 'zh' ? '换乘' : 'Transfer');
      });
    }
    rect(0, 0, W, H, state.background, 'background');
    var junction = badgeX + dir * 25 * unit;
    var left = (dir === -1 ? 32 : 86) * u, right = W - (dir === -1 ? 86 : 32) * u;
    // Keep the gray underlay and terminal slant mirrored by travel direction.
    // A non-transfer current stop needs a tangent instead of the transfer junction's rectangle.
    var tangent = !state.stations[current].transfers.length;
    var grayX = (dir === -1 ? 122 : 86) * u, grayRight = W - (dir === -1 ? 86 : 122) * u;
    rect(grayX, y, Math.max(0, grayRight - grayX), barH, state.muted, 'passed-line');
    if (dir === -1) {
      polygon([[left, y + barH], [left + barH, y], [left + 2 * barH, y], [left + barH, y + barH]], state.color, 'active-line');
      if (tangent) polygon([[left + barH, y]].concat(geo.activeBoundary, [[left + barH, y + barH]]), state.color, 'active-line-core');
      else rect(left + barH, y, Math.max(0, junction - left - barH), barH, state.color, 'active-line-core');
    } else {
      polygon([[right, y + barH], [right - barH, y], [right - 2 * barH, y], [right - barH, y + barH]], state.color, 'active-line');
      if (tangent) polygon([geo.activeBoundary[0], [right - barH, y], [right - barH, y + barH]].concat(geo.activeBoundary.slice(1).reverse()), state.color, 'active-line-core');
      else rect(junction, y, Math.max(0, right - barH - junction), barH, state.color, 'active-line-core');
    }
    state.stations.forEach(function (s, i) {
      var x = positions[i], isCurrent = i === current, active = (i - current) * dir >= 0, connector = junctionFor(anchors[i]);
      begin(s);
      if (!isCurrent) {
        var nx = connector.left, notchShift = dir * 32 * Q * unit;
        polygon([[nx, y], [nx + 24 * unit, y], [nx + 24 * unit + notchShift, y + 32 * Q * unit], [nx + notchShift, y + 32 * Q * unit]], state.background, 'station-notch');
      }
      transfers(s, connector);
      if (isCurrent) {
        x = badgeX; var cy = geo.badgeY, r = geo.badgeRadius, fg = Core.contrastTextColor(state.color);
        circle(x, cy, 40 * unit, state.color, null, 0, 'badge-fill');
        circle(x, cy, r, 'none', state.background, geo.badgeStroke, 'current-badge');
        polygon([[x - 37 * unit, cy + 1.100937 * unit], [x + 37 * unit, cy + 1.100937 * unit], [x + 37 * unit, cy + 3.100937 * unit], [x - 37 * unit, cy + 3.100937 * unit]], fg, 'badge-divider');
        if (!/^\d+$/.test(state.line)) {
          var bm = Core.badgeTextMetrics(state.line, measure, x, cy, 40 * unit);
          text(state.line, bm.x, bm.y, bm, Core.FONT_ZH, 400, fg, 'badge-line');
        }
        else if (state.line === '2') numeral(state.line, x, cy, unit, Ref.numbers.badge, 'badge-line', fg, 44 * unit, 64 * unit, 32 * unit);
        else numeral(state.line, x, cy - 17.518 * unit, unit, {}, 'badge-line', fg, 44 * unit, 64 * unit, 32 * unit);
        if (s.code === '06') numeral(s.code, x, cy, unit, Ref.numbers.badge, 'badge-code', fg, 36 * unit, 64 * unit, 26 * unit);
        else numeral(s.code, x, cy + 20.536 * unit, unit, {}, 'badge-code', fg, 36 * unit, 64 * unit, 26 * unit);
      } else {
        var cy = y - 31.118073 * unit;
        if (s.unopened) {
          // 现实中在站点编号圆标上贴灰色圆形贴纸盖掉数字，表示暂未开通。
          circle(x, cy, 22.6 * unit, mutedName, null, 0, 'station-unopened');
        } else {
          node('ellipse', { cx: x, cy: cy, rx: 21.585743 * unit, ry: 21 * unit, r: 21.585743 * unit, fill: state.background, stroke: active ? state.color : mutedNumber, 'stroke-width': 2 * unit, 'data-role': 'station-number' });
          numeral(s.code, x, cy, unit, Ref.numbers.station, 'station-code', active ? state.color : mutedNumber, 24 * unit, 34 * unit, 22 * unit);
        }
      }
      caption(s, x, isCurrent, isCurrent ? state.color : active ? '#000000' : mutedName); end();
    });
    var usedFonts = {}; nodes.forEach(function (n) { if (n.tag !== 'text') return; if (n.attrs['font-family'] === Core.FONT_NUM) { usedFonts.num400 = true; if (/[^\x00-\x7F]/.test(n.text)) usedFonts.zh400 = true; } else usedFonts['zh' + n.attrs['font-weight']] = true; });
    return { width: W, height: H, output: output, background: state.background, frame: { scale: 1, x: 0, y: 0 }, nodes: nodes, elements: elements, stationIds: state.stations.map(function (s) { return s.id; }), usedFonts: usedFonts };
  }
  global.PlatformRoute = { metrics: metrics, layout: layout };
})(typeof window !== 'undefined' ? window : globalThis);
