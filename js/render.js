/* Modified by PrisamaX0124, 2026-10-05: guidance sign and platform editor enhancements; see docs/fork-changes.md. */
/**
 * render.js — SVG 渲染引擎（ADR-0001）
 *
 * 每个元素类型 = 一个 metrics 函数（纯几何，Node 可测）+ 一个绘制函数。
 * metrics 输入 (element, rowHeight, measure)，输出宽度与全部绘制坐标；
 * 绘制函数消费 metrics 生成 SVG DOM 片段。二者共用同一套公式，保证布局所见即所得。
 *
 * 关键比例均移植自 sign_jr.py（PRD 指定参考实现）：
 *   双语文本字号  size × 506/800（中）/ × 285/800（英）
 *   大文本/编号   size × 1.3，使用Frutiger，无字形时回退MiSans
 *   线路色条宽    size × 10/28
 *   箭头          双 45° 梯形箭头头 + 矩形箭柄（柄厚 = thickness/√2）
 */
(function (global) {
  'use strict';

  var Core = global.SignCore;
  var HAS_DOM = typeof document !== 'undefined' && document.createElementNS;

  // ─── 布局常量（相对内容尺寸 s 的比例）──────────────────────

  var ZH_FONT_RATIO = 506 / 800;   // 0.6325  中文字号，保留参考实现的比例
  var EN_FONT_RATIO = 285 / 800;   // 0.35625 英文字号，保留参考实现的比例
  var NUM_FONT_RATIO = 1.3;        // 大文本/编号字号
  var STRIPE_RATIO = 10 / 28;      // 线路色条宽
  var LABEL_BOX_RATIO = 0.75;      // 组合元素尾部双语标签的内容盒高
  var EN_ALIGN_OFFSET = 1 / 30;    // 英文左右对齐时的额外缩进

  // ─── 墨区锚定与参考实现的解剖常数 ──────────────────────────
  // 首行墨区顶距内容顶的引导（全文本类统一 → 同顶内边距时墨区顶齐平，基线按各自上伸部推导）
  var INK_TOP_LEADING = 0.036;
  // 下列字体解剖值仅用于参考比例校验；当前基线由 measure.ascent/descent 得出。
  var CJK_FACE = 0.92;   // 思源黑体字面高（墨区上伸+下伸，实测 站）
  var CJK_ASC = 0.84;    // 思源黑体墨区上伸
  var CJK_DESC = 0.08;   // 思源黑体墨区下伸
  var ZH_EN_GAP = 0.123; // 中文墨区底 → 英文 cap 顶（实测现布局）
  var EN_ASC = 0.74;     // Helvetica 墨区上伸（含上伸部）
  var EN_CAP = 0.72;     // Helvetica cap 高
  var EN_DESC = 0.21;    // Helvetica 下伸
  var NUM_ASC = 0.70;    // Frutiger 数字/大写墨区上伸

  // ─── 通用盒模型 ────────────────────────────────────────────

  /** 比例 padding → 像素，并给出内容盒 */
  function contentBox(padding, rowHeight) {
    var t = padding.top * rowHeight;
    var r = padding.right * rowHeight;
    var b = padding.bottom * rowHeight;
    var l = padding.left * rowHeight;
    return { t: t, r: r, b: b, l: l, top: t, size: rowHeight - t - b };
  }

  // ─── 箭头几何（sign_jr.Arrow 坐标移植 + 斜向旋转）─────────

  /**
   * 轴向箭头（left/right/up/down）三块形状，箭盒为 size²：
   *   head: 两个四边形（polygon 点数组），shaft: 四点多边形
   * 箭头头为两条 45° 平行四边形笔画（视觉笔画宽 = thickness/√2），箭柄等厚衔接。
   */
  function axisArrowGeometry(size, thickness, direction) {
    var c = size / 2;
    var k = thickness / (2 * Math.SQRT2); // 箭柄半厚 = thickness/√2 / 2
    var head1, head2, shaft;
    if (direction === 'left') {
      head1 = [[0, c], [thickness, c], [thickness + c, 0], [c, 0]];
      head2 = [[0, c], [thickness, c], [thickness + c, size], [c, size]];
      shaft = [
        [thickness / 2, c - k], [size, c - k], [size, c + k], [thickness / 2, c + k],
      ];
    } else if (direction === 'right') {
      head1 = [[size, c], [size - thickness, c], [size - thickness - c, 0], [size - c, 0]];
      head2 = [[size, c], [size - thickness, c], [size - thickness - c, size], [size - c, size]];
      shaft = [
        [0, c - k], [size - thickness / 2, c - k], [size - thickness / 2, c + k], [0, c + k],
      ];
    } else if (direction === 'up') {
      head1 = [[c, 0], [c, thickness], [0, thickness + c], [0, c]];
      head2 = [[c, 0], [c, thickness], [size, thickness + c], [size, c]];
      shaft = [
        [c - k, thickness / 2], [c + k, thickness / 2], [c + k, size], [c - k, size],
      ];
    } else { // down
      head1 = [[c, size], [c, size - thickness], [0, size - thickness - c], [0, size - c]];
      head2 = [[c, size], [c, size - thickness], [size, size - thickness - c], [size, size - c]];
      shaft = [
        [c - k, 0], [c + k, 0], [c + k, size - thickness / 2], [c - k, size - thickness / 2],
      ];
    }
    return { head1: head1, head2: head2, shaft: shaft };
  }

  var DIAGONAL_ARROW = {
    'left-up': { base: 'left', phi: 45, corner: [0, 0] },
    'right-up': { base: 'right', phi: -45, corner: [1, 0] },
    'right-down': { base: 'right', phi: 45, corner: [1, 1] },
    'left-down': { base: 'left', phi: -45, corner: [0, 1] },
  };

  function arrowGeometry(size, thickness, direction) {
    var diagonal = DIAGONAL_ARROW[direction];
    if (!diagonal) return axisArrowGeometry(size, thickness, direction);
    // 旧存档里的斜向箭头也需要留出与方向图标相近的边距。
    var scale = 0.85;
    var innerSize = size * scale;
    var inset = (size - innerSize) / 2;
    var length = innerSize * Math.SQRT2 - thickness * scale;
    var geometry = axisArrowGeometry(length, thickness * scale, diagonal.base);
    var angle = diagonal.phi * Math.PI / 180;
    var cosine = Math.cos(angle), sine = Math.sin(angle);
    var center = length / 2;
    var tip = diagonal.base === 'left' ? [0, center] : [length, center];
    function rotateFromCenter(point) {
      var horizontal = point[0] - center, vertical = point[1] - center;
      return [horizontal * cosine - vertical * sine, horizontal * sine + vertical * cosine];
    }
    var rotatedTip = rotateFromCenter(tip);
    var left = inset + diagonal.corner[0] * innerSize - rotatedTip[0];
    var top = inset + diagonal.corner[1] * innerSize - rotatedTip[1];
    function placePoint(point) {
      var rotated = rotateFromCenter(point);
      return [rotated[0] + left, rotated[1] + top];
    }
    return {
      head1: geometry.head1.map(placePoint),
      head2: geometry.head2.map(placePoint),
      shaft: geometry.shaft.map(placePoint),
    };
  }

  // ─── 双语标签（组合元素内部复用：号线/出入口/出口/线）─────

  /**
   * 双语标签测量。boxSize 为本标签自身的内容尺寸（非行高）。
   * cs 为宿主元素的内容尺寸：标签墨区顶 = 内容顶 + INK_TOP_LEADING×cs（与其他文本类统一）。
   * 返回 { width, zhSize, enSize, zhBase, enBase, zhAbl, zhAbr, enAbl, enAbr }
   */
  function bilingualMetrics(textZh, textEn, boxSize, measure, bold, cs) {
    var weight = bold ? 700 : 400;
    var content = cs || boxSize;
    var zhSize = boxSize * ZH_FONT_RATIO;
    var enSize = boxSize * EN_FONT_RATIO;
    var zhW = measure(textZh, Core.FONT_ZH, weight, zhSize);
    var enW = measure(textEn, Core.FONT_EN, weight, enSize);
    var zhInk = measure.ink(textZh, Core.FONT_ZH, weight, zhSize);
    var enInk = measure.ink(textEn, Core.FONT_EN, weight, enSize);
    // 垂直解剖锚定：zh 墨区顶 = 内容顶 + 顶部引导；en 墨区顶 = zh 墨区底 + 间隙
    var zhAscent = measure.ascent(textZh, Core.FONT_ZH, weight, zhSize);
    var zhDescent = measure.descent(textZh, Core.FONT_ZH, weight, zhSize);
    var enAscent = measure.ascent(textEn, Core.FONT_EN, weight, enSize);
    var zhBase = INK_TOP_LEADING * content + zhAscent;
    var enBase = zhBase + zhDescent + ZH_EN_GAP * content + enAscent;
    return {
      width: Math.max(zhW, enW),
      zhSize: zhSize,
      enSize: enSize,
      zhW: zhW,
      enW: enW,
      zhBase: zhBase,
      enBase: enBase,
      zhAbl: zhInk.abl, zhAbr: zhInk.abr,
      enAbl: enInk.abl, enAbr: enInk.abr,
      weight: weight,
      zhAscent: zhAscent,
      zhDescent: zhDescent,
      enAscent: enAscent,
    };
  }

  // ─── 各元素 metrics（纯函数：宽度 + 绘制坐标）──────────────

  function arrowMetrics(el, h, m) {
    var p = contentBox(el.props.padding, h);
    var s = p.size;
    var th = Core.clamp(el.props.thicknessRatio, 0.05, 0.95) * s;
    var geo = arrowGeometry(s, th, el.props.direction);
    return { pad: p, size: s, geo: geo, width: s + p.l + p.r, offset: { x: p.l, y: p.t } };
  }

  function bilingualTextMetrics(el, h, m) {
    return standaloneBilingualMetrics(el, h, m, 1);
  }

  // 小号双语文本复用出口/出入口标签的 0.75 倍内容盒字号，
  // 但保留独立文本元素自己的内边距、对齐和颜色。
  function smallBilingualTextMetrics(el, h, m) {
    return standaloneBilingualMetrics(el, h, m, LABEL_BOX_RATIO);
  }

  function standaloneBilingualMetrics(el, h, m, boxRatio) {
    var p = contentBox(el.props.padding, h);
    var bi = bilingualMetrics(el.props.textZh, el.props.textEn, p.size * boxRatio, m, el.props.bold, p.size);
    // 大号两行文字按完整墨区居中。真实字面高（含英文下伸部）可能超过内容盒，
    // 顶部引导线会使整组文字偏下；小号仍沿用组合标签的顶对齐。
    if (boxRatio === 1) {
      var tops = [], bottoms = [];
      if (el.props.textZh.trim()) {
        tops.push(bi.zhBase - bi.zhAscent);
        bottoms.push(bi.zhBase + bi.zhDescent);
      }
      if (el.props.textEn.trim()) {
        tops.push(bi.enBase - bi.enAscent);
        bottoms.push(bi.enBase + m.descent(el.props.textEn, Core.FONT_EN, bi.weight, bi.enSize));
      }
      if (tops.length) {
        var shift = (p.size - Math.max.apply(null, bottoms) - Math.min.apply(null, tops)) / 2;
        bi.zhBase += shift;
        bi.enBase += shift;
      }
    }
    bi.pad = p;
    bi.textW = bi.width;
    bi.width = bi.width + p.l + p.r;
    return bi;
  }

  function bigNumberMetrics(el, h, m) {
    var p = contentBox(el.props.padding, h);
    var size = p.size * NUM_FONT_RATIO;
    var text = String(el.props.text == null ? '' : el.props.text);
    // 垂直解剖锚定：数字墨区顶（cap 顶）= 内容顶 + 顶部引导（与双语文本墨区顶统一）
    var font = Core.FONT_NUM;
    var base = p.t + INK_TOP_LEADING * p.size + m.ascent(text, font, 400, size);
    var t = inkTextLayout(text, p.size, size, m, font, 'lsb');
    // 光学居中：首末字形的字距边距不对称（「1」左空大、「2」右空小），
    // 整体平移使左右墨区间距相等——独立文本元素的边界即视觉边界
    var optical = (t.firstInkLeft - (t.textW - t.lastInkRight)) / 2;
    return {
      pad: p, font: font, fontSize: size, textW: t.textW,
      digits: t.chars.map(function (d) { return { ch: d.ch, x: d.x - optical }; }),
      base: base,
      width: t.textW + p.l + p.r,
    };
  }

  /**
   * 数字组墨区布局：所有间距按字形墨区（而非等宽字距）计算，视觉节奏一致。
   * - 首位墨区左缘锚定在基准墨边距 M（参考数字「3」在单位数槽位中的自然墨边距，
   *   即 (s − adv₃)/2 + lsb₃），任意线路号与色条（或标签）的视觉间距一致——
   *   「1」墨区窄，不再因字距居中而显得离色条更远；
   * - 相邻数字的墨区间距固定为 g = lsb₃ + rsb₃（「1」不再需要特殊削减规则）；
   * - 槽位 advance = 末位墨区右缘 + M，右侧留白与左侧对称。
   * 单位数字同样两侧各留 M（即"只有一位数字的运行"）——「1」与色条、与「号线」
   * 标签的间距不随位数变化。返回 { digits:[{ch,x}], advance }，
   * x 相对色条右缘（或编号盒左缘），配合 text-anchor=middle。
   */
  function digitLayout(num, s, fontSize, m, font) {
    font = font || Core.FONT_NUM;
    var chars = num.split('');
    if (chars.length < 2) {
      if (chars.length === 0) return { digits: [], advance: s, margin: 0 };
      // 单位数字 = 只有一位数字的运行：墨区左右两侧各留基准墨边距 M（按「3」校准），
      // 与多位的首位/末位完全一致——「1」与色条、与「号线」标签的间距不随位数变化
      // （旧的光学居中使「1」的两侧间距与两位数不一致）
      var ink = m.ink(chars[0], font, 400, fontSize);
      var ref = m.ink('3', font, 400, fontSize);
      var margin = (s - ref.adv) / 2 - ref.abl;
      var inkW = ink.abr + ink.abl;
      return {
        digits: [{ ch: chars[0], x: margin + ink.adv / 2 + ink.abl }],
        advance: margin * 2 + inkW,
        margin: margin,
      };
    }
    var ref = m.ink('3', font, 400, fontSize);
    var margin = (s - ref.adv) / 2 - ref.abl;   // (s−adv₃)/2 + lsb₃
    var gap = (-ref.abl) + (ref.adv - ref.abr); // lsb₃ + rsb₃
    var inkLeft = margin;
    var digits = chars.map(function (ch) {
      var ink = m.ink(ch, font, 400, fontSize);
      var x = inkLeft + ink.adv / 2 + ink.abl;  // 墨左缘 → anchor=middle 绘制点
      inkLeft += (ink.abr + ink.abl) + gap;     // 墨宽 + 固定墨区间距
      return { ch: ch, x: x };
    });
    return { digits: digits, advance: inkLeft - gap + margin, margin: margin };
  }

  /**
   * 墨区文本排版（大文本策略，全文本类元素共用）：
   * 多位文本逐字按墨区间距 g 紧排；单字符按自身前进宽居中。
   * edge='lsb'：首位墨区锚定自身字距边距 lsb、末位保留字距右缘——独立文本
   *   （大文本/编号/文本线路大字），盒边距不随内容变化；
   * edge='margin'：首位/末位墨区各留基准墨边距 M（紧贴色条等实体对象）——数字线路。
   * font 为测量/绘制字体栈（数字用 FONT_NUM，中文用 FONT_ZH）。
   * 返回 { chars:[{ch,x}], textW, margin }，x 相对文本盒左缘。
   */
  function inkTextLayout(text, slotSize, fontSize, m, font, edge) {
    if (!text) {
      return {
        chars: [], textW: edge === 'margin' ? slotSize : 0, margin: 0,
        firstInkLeft: edge === 'margin' ? slotSize : 0,
        lastInkRight: edge === 'margin' ? slotSize : 0,
      };
    }
    if (text.length === 1 && edge !== 'margin') {
      var wOnly = m(text, font, 400, fontSize);
      var inkOnly = m.ink(text, font, 400, fontSize);
      return {
        chars: [{ ch: text, x: wOnly / 2 }], textW: wOnly, margin: 0,
        firstInkLeft: wOnly / 2 - inkOnly.adv / 2 - inkOnly.abl,
        lastInkRight: wOnly / 2 - inkOnly.adv / 2 + inkOnly.abr,
      };
    }
    var layout = digitLayout(text, slotSize, fontSize, m, font);
    if (edge === 'margin') {
      return {
        chars: layout.digits, textW: layout.advance, margin: layout.margin,
        firstInkLeft: layout.margin,
        lastInkRight: layout.advance - layout.margin,
      };
    }
    var firstInk = m.ink(text.charAt(0), font, 400, fontSize);
    var shift = -firstInk.abl - layout.margin;
    var chars = layout.digits.map(function (d) { return { ch: d.ch, x: d.x + shift }; });
    var lastInk = m.ink(text.charAt(text.length - 1), font, 400, fontSize);
    return {
      chars: chars,
      textW: chars[chars.length - 1].x + lastInk.adv / 2, // 末位前进盒右缘
      firstInkLeft: chars[0].x - firstInk.adv / 2 - firstInk.abl,
      lastInkRight: chars[chars.length - 1].x - lastInk.adv / 2 + lastInk.abr,
      margin: layout.margin,
    };
  }

  function numberLineMetrics(el, h, m) {
    var p = contentBox(el.props.padding, h);
    var s = p.size;
    var stripeW = s * STRIPE_RATIO;
    var label = bilingualMetrics('号线', 'Line', s * LABEL_BOX_RATIO, m, false, s);
    var labelTop = p.t + label.zhBase - label.zhAscent; // 「号线」墨区顶
    var right = el.props.align === 'right';
    // 右对齐仅渲染第 1 条线路（现实导视中右置牌均为单线路）；数据保留，切回左对齐恢复
    var lines = right ? (el.props.lines || []).slice(0, 1) : (el.props.lines || []);
    var layouts = lines.map(function (line) {
      var num = String(line.number || '');
      var t = inkTextLayout(num, s, s * NUM_FONT_RATIO, m, Core.FONT_NUM, 'margin');
      return {
        num: num, color: line.color, digits: t.chars, advance: t.textW,
        margin: t.margin,
        base: labelTop + m.ascent(num, Core.FONT_NUM, 400, s * NUM_FONT_RATIO),
      };
    });
    var stripesW = layouts.length * stripeW;
    var labelAlign = right ? 'right' : 'left';
    // 首条线路的墨区边距：左对齐时是「色块 → 数字」的视觉间距，
    // 右对齐时同值用于「标签 → 色块」，保证两种模式的间距一致
    var firstMargin = layouts.length ? layouts[0].margin : 0;
    var labelX, stripesX0;
    if (right) {
      labelX = p.l + layouts.reduce(function (acc, L) { return acc + L.advance; }, 0);
      stripesX0 = labelX + label.width + firstMargin;   // 色块组移至标签右侧，间距与左对齐一致
    } else {
      labelX = p.l + layouts.reduce(function (acc, L) { return acc + L.advance; }, 0) + stripesW;
      stripesX0 = p.l;
    }
    var advAcc = 0;
    var entries = layouts.map(function (L, i) {
      var e = {
        number: L.num,
        color: L.color,
        stripeW: stripeW,
        advance: L.advance,
        font: Core.FONT_NUM,
        fontSize: s * NUM_FONT_RATIO,
        base: L.base,
        digits: L.digits,
        // 数字墨区顶与「号线」墨区顶齐平
      };
      if (right) {
        e.digitsX = p.l + advAcc;                 // 编号从内容左缘起排
        e.stripeX = stripesX0 + i * stripeW;      // 色块组按线路顺序并排
      } else {
        e.stripeX = p.l + i * stripeW + advAcc;   // 每条线路：色条在前、编号在后
        e.digitsX = e.stripeX + stripeW;
      }
      advAcc += L.advance;
      return e;
    });
    return {
      pad: p, size: s, stripeH: h - p.t, entries: entries, label: label,
      labelAlign: labelAlign,
      labelX: labelX,
      stripeX: stripesX0,
      width: right ? stripesX0 + stripesW + p.r : labelX + label.width + p.r,
    };
  }

  function textLineMetrics(el, h, m) {
    var p = contentBox(el.props.padding, h);
    var s = p.size;
    var stripeW = s * STRIPE_RATIO;             // 与数字线路同宽色条
    var gap = s / 8;                            // 大字两侧等距：色条→字 = 字→标签
    var right = el.props.align === 'right';     // 内容右对齐：色块移至右缘（镜像排版）
    var labelAlign = right ? 'right' : 'left';
    var stripeX, labelX, textX, width;
    if (el.props.nameSink !== false) {          // 缺省视为开启（历史数据兼容）
      var fontSize = s;                         // 与数字线路的数字同视觉高度
      var textT = inkTextLayout(el.props.text, s, fontSize, m, Core.FONT_ZH, 'lsb');
      var textW = textT.textW;
      var textChars = textT.chars;
      var label = bilingualMetrics('线', el.props.textEn, s * LABEL_BOX_RATIO, m, false, s);
      if (right) {
        textX = p.l;                            // 大字墨区左缘贴内容左缘（逐字墨区排版）
        labelX = p.l + textW + gap;
        stripeX = labelX + label.width + gap;   // 色块移至右缘
        width = stripeX + stripeW + p.r;
      } else {
        textX = p.l + stripeW + gap;            // 大字逐字墨区排版，盒左缘 = 色条 + gap
        labelX = p.l + stripeW + gap + textW + gap;
        stripeX = p.l;
        width = p.l + stripeW + gap + textW + gap + label.width + p.r;
      }
      return {
        pad: p, size: s, sink: true,
        stripeW: stripeW, stripeH: h - p.t, stripeX: stripeX,
        fontSize: fontSize, textW: textW,
        // 大字墨区顶与「线」标签墨区顶齐平（数字线路同理）
        base: p.t + label.zhBase - label.zhAscent + m.ascent(el.props.text, Core.FONT_ZH, 400, fontSize),
        textX: textX, textChars: textChars,
        gap: gap, label: label, labelX: labelX, labelAlign: labelAlign,
        width: width,
      };
    }
    // 平铺：完整线路名与「线 / 英文名」标签同字号（同一双语标签排版，盒高 0.75s），
    // 英文在下，中文显示输入全文
    var flat = bilingualMetrics(el.props.text, el.props.textEn, s * LABEL_BOX_RATIO, m, false, s);
    if (right) {
      labelX = p.l;                             // 完整线路名贴内容左缘
      stripeX = labelX + flat.width + gap;
      width = stripeX + stripeW + p.r;
    } else {
      labelX = p.l + stripeW + gap;
      stripeX = p.l;
      width = p.l + stripeW + gap + flat.width + p.r;
    }
    return {
      pad: p, size: s, sink: false,
      stripeW: stripeW, stripeH: h - p.t, stripeX: stripeX,
      gap: gap, label: flat, labelX: labelX, labelAlign: labelAlign,
      width: width,
    };
  }

  function codeLabelMetrics(el, h, m, labelZh, labelEn, alignable) {
    var p = contentBox(el.props.padding, h);
    var s = p.size;
    var size = s * NUM_FONT_RATIO;
    var code = String(el.props.code == null ? '' : el.props.code);
    var gap = s / 8;
    var label = bilingualMetrics(labelZh, labelEn, s * LABEL_BOX_RATIO, m, false, s);
    var right = alignable && el.props.align === 'right';
    // 编号基线公式两种模式一致（内容对齐仅镜像水平次序）
    var codeBase = p.t + label.zhBase - label.zhAscent + m.ascent(code, Core.FONT_NUM, 400, size);
    // 编号墨区排版：与大文本同一策略（inkTextLayout，见其注释）；
    // 末位补基准墨边距 M₃ 且不叠加 s/8——编号↔标签的间距公式与数字线路
    // 「数字 ↔ 号线」完全一致（labelX = 盒左缘 + 编号宽，M₃ 内含于编号宽）
    var codeT = inkTextLayout(code, s, size, m, Core.FONT_NUM, 'lsb');
    var codeChars = codeT.chars;
    var ink3 = m.ink('3', Core.FONT_NUM, 400, size);
    var trailingMargin = (s - ink3.adv) / 2 - ink3.abl;
    var codeW = codeT.lastInkRight + trailingMargin;
    if (right) {
      // 右对齐为左对齐的镜像：标签侧留 M₃，编号墨区外缘齐平于右内容缘
      // （codeW 含末位 M₃，此处不再叠加）
      var rightCodeX = p.l + label.width + trailingMargin;
      return {
        pad: p, size: s, codeSize: size, codeW: codeW,
        codeBase: codeBase,
        codeCenterX: rightCodeX + codeW / 2, // 编号移至标签右侧
        codeChars: codeChars, codeX: rightCodeX,
        gap: trailingMargin, label: label, labelX: p.l, labelAlign: 'right',
        width: p.l + label.width + codeW + p.r,
      };
    }
    return {
      pad: p, size: s, codeSize: size, codeW: codeW,
      codeBase: codeBase,
      codeCenterX: p.l + codeW / 2,
      codeChars: codeChars, codeX: p.l,
      gap: trailingMargin, label: label, labelX: p.l + codeW, labelAlign: 'left',
      width: p.l + codeW + label.width + p.r,
    };
  }

  function entranceMetrics(el, h, m) {
    return codeLabelMetrics(el, h, m, '出入口', 'Entrance', false);
  }

  function exitMetrics(el, h, m) {
    return codeLabelMetrics(el, h, m, '出口', 'Exit', true);
  }

  function spaceMetrics(el, h, m) {
    return { width: el.props.widthRatio * h };
  }

  /** 竖向分隔线：宽度为线宽 + 左右内边距，竖直居中 */
  function dividerMetrics(el, h) {
    var p = contentBox(el.props.padding, h);
    var barWidth = Math.max(1, (el.props.thicknessRatio || 0.04) * h);
    var barHeight = Math.max(4, Core.clamp(el.props.heightRatio || 0.72, 0.2, 1) * h);
    return {
      pad: p,
      barWidth: barWidth,
      barHeight: barHeight,
      barX: p.l,
      barY: (h - barHeight) / 2,
      width: barWidth + p.l + p.r,
    };
  }

  /** 图标为正方形：宽 = 内容尺寸 + 左右内边距 */
  function iconMetrics(el, h, m) {
    var p = contentBox(el.props.padding, h);
    var s = p.size;
    return { pad: p, size: s, width: s + p.l + p.r };
  }

  var METRICS_FNS = {
    'arrow': arrowMetrics,
    'bilingual-text': bilingualTextMetrics,
    'small-bilingual-text': smallBilingualTextMetrics,
    'big-number': bigNumberMetrics,
    'number-line': numberLineMetrics,
    'text-line': textLineMetrics,
    'entrance': entranceMetrics,
    'exit': exitMetrics,
    'space': spaceMetrics,
    'divider': dividerMetrics,
    'icon': iconMetrics,
  };

  function elementMetrics(el, rowHeight, measure) {
    var fn = METRICS_FNS[el.type];
    if (!fn) throw new Error('未知元素类型: ' + el.type);
    return fn(el, rowHeight, measure);
  }

  function computeElementWidth(el, rowHeight, measure) {
    return elementMetrics(el, rowHeight, measure).width;
  }

  function computeRowWidth(row, rowHeight, measure) {
    return row.elements.reduce(function (acc, el) {
      return acc + computeElementWidth(el, rowHeight, measure);
    }, 0);
  }

  /** 动态宽度 = 最宽一行；全空时至少一个行高 */
  function computeSignWidth(sign, measure) {
    if (sign.widthMode === 'fixed') return sign.width;
    var w = sign.rowHeight;
    for (var i = 0; i < sign.rows.length; i++) {
      w = Math.max(w, computeRowWidth(sign.rows[i], sign.rowHeight, measure));
    }
    return Math.round(w);
  }

  /** 元素对齐属性（left|center|right），非法/缺失一律视为贴左 */
  function elementAlign(el) {
    return el.props && (el.props.elementAlign === 'center' || el.props.elementAlign === 'right')
      ? el.props.elementAlign : 'left';
  }

  /**
   * 行内元素水平布局。alignEnabled（固定宽度模式）时按元素对齐分三条独立通道：
   * 贴左从左缘流式排列、贴右从右缘流式排列、居中成组；通道间可能重叠（设计之内）。
   * 动态宽度模式一律左起排列。
   */
  function layoutRowElements(row, h, measure, signWidth, alignEnabled, precomputed) {
    var slots = row.elements.map(function (el, idx) {
      var mt = precomputed ? precomputed[idx] : elementMetrics(el, h, measure);
      return { id: el.id, width: mt.width, metrics: mt };
    });
    var centerTotal = 0;
    var i, a;
    if (alignEnabled) {
      for (i = 0; i < row.elements.length; i++) {
        if (elementAlign(row.elements[i]) === 'center') centerTotal += slots[i].width;
      }
    }
    var leftX = 0;
    var rightX = signWidth;
    var centerX = (signWidth - centerTotal) / 2;
    for (i = 0; i < row.elements.length; i++) {
      a = alignEnabled ? elementAlign(row.elements[i]) : 'left';
      if (a === 'right') {
        rightX -= slots[i].width;
        slots[i].x = rightX;
      } else if (a === 'center') {
        slots[i].x = centerX;
        centerX += slots[i].width;
      } else {
        slots[i].x = leftX;
        leftX += slots[i].width;
      }
    }
    return slots;
  }

  function positionAnchor(anchor, canvasWidth, elementWidth) {
    if (anchor === 'right') return canvasWidth - elementWidth;
    if (anchor === 'center') return (canvasWidth - elementWidth) / 2;
    return 0;
  }

  function recordPosition(element, box, canvasWidth) {
    const tolerance = Math.max(6, Math.min(24, canvasWidth * 0.025));
    const right = positionAnchor('right', canvasWidth, box.width);
    const center = positionAnchor('center', canvasWidth, box.width);
    const anchor = Math.abs(box.x) <= tolerance ? 'left' : box.x >= right - tolerance ? 'right'
      : Math.abs(box.x - center) <= tolerance ? 'center' : 'left';
    const distance = box.x - positionAnchor(anchor, canvasWidth, box.width);
    return { ...element, props: { ...element.props, positionOffset: { anchor, x: anchor === 'right' ? Math.min(distance, 0) : distance } } };
  }

  function spaceElementsInOrder(elements, width) {
    let remaining = elements.reduce((total, slot) => total + slot.box.width, 0);
    const usableWidth = Math.max(width, remaining);
    let left = 0;
    for (const slot of elements) {
      // 右边必须留出后面所有元素的宽度，前面的文字变长时才不会盖住右侧的图形。
      slot.box.x = Core.clamp(slot.box.x, left, usableWidth - remaining);
      left = slot.box.x + slot.box.width;
      remaining -= slot.box.width;
    }
  }

  function rowEntries(row, layout) {
    return row.elements.map((element, index) => ({ element, box: layout.elements[index].box }));
  }

  function anchorExistingPositions(sign, layout) {
    let changed = false;
    const rows = sign.rows.map((row, index) => {
      if (!row.elements.some(element => element.props.positionOffset && !element.props.positionOffset.anchor)) return row;
      changed = true;
      const entries = rowEntries(row, layout.rows[index]).sort((first, second) => first.box.x - second.box.x);
      return { ...row, elements: entries.map(({ element, box }) => recordPosition(element, box, layout.width)) };
    });
    return changed ? { ...sign, rows } : sign;
  }

  function resolveRowPositions(entries, canvasWidth) {
    const total = entries.reduce((sum, entry) => sum + entry.box.width, 0);
    const usableWidth = Math.max(canvasWidth, total);
    const resolved = entries.map(entry => ({ ...entry, box: { ...entry.box }, originalX: entry.box.x }));
    const minX = [];
    const maxX = new Array(resolved.length);
    let left = 0;
    for (let i = 0; i < resolved.length; i++) {
      minX.push(left);
      left += resolved[i].box.width;
    }
    let right = usableWidth;
    for (let i = resolved.length - 1; i >= 0; i--) {
      right -= resolved[i].box.width;
      maxX[i] = right;
    }
    for (let i = 0; i < resolved.length; i++) {
      resolved[i].box.x = Core.clamp(resolved[i].box.x, minX[i], maxX[i]);
    }
    // 同行避让保持对称：被拖元素从右侧压入时先让左侧静止元素向左让位，避免单向卡顿。
    for (let i = resolved.length - 1; i > 0; i--) {
      if (!resolved[i - 1].moved && resolved[i - 1].box.x + resolved[i - 1].box.width > resolved[i].box.x) {
        resolved[i - 1].box.x = Math.max(minX[i - 1], resolved[i].box.x - resolved[i - 1].box.width);
      }
    }
    for (let i = 0; i < resolved.length - 1; i++) {
      if (resolved[i + 1].box.x < resolved[i].box.x + resolved[i].box.width) {
        resolved[i + 1].box.x = Math.min(maxX[i + 1], resolved[i].box.x + resolved[i].box.width);
      }
    }
    return resolved;
  }

  function moveFreeElements(sign, layout, identifiers, distance, rowDistance) {
    if ((!distance && !rowDistance) || !Number.isFinite(distance) || !Number.isInteger(rowDistance)) return sign;
    const selected = new Set(identifiers);
    if (rowDistance && sign.rows.some((row, index) =>
      !sign.rows[index + rowDistance] && row.elements.some(element => selected.has(element.id)))) return sign;
    const moving = sign.rows.map(() => []);
    const stationary = sign.rows.map((row, index) => {
      return rowEntries(row, layout.rows[index]).filter(entry => {
        if (!selected.has(entry.element.id)) return true;
        moving[index + rowDistance].push({ element: entry.element, box: { ...entry.box, x: entry.box.x + distance }, moved: true });
        return false;
      });
    });
    const rows = sign.rows.map((row, index) => {
      if (!moving[index].length && stationary[index].length === row.elements.length) return row;
      const entries = moving[index].concat(stationary[index]).sort((first, second) =>
        first.box.x + first.box.width / 2 - second.box.x - second.box.width / 2);
      const resolved = resolveRowPositions(entries, layout.width);
      return { ...row, elements: resolved.map(({ element, box, moved, originalX }) =>
        !moved && element.props.positionOffset?.anchor && Math.abs(box.x - originalX) < 0.01
          ? element : recordPosition(element, box, layout.width)) };
    });
    return rows.some((row, index) => row !== sign.rows[index]) ? { ...sign, rows } : sign;
  }

  function placeFreeElement(sign, layout, rowId, element, x, elementWidth, sortX) {
    if (!element || !Number.isFinite(x) || !Number.isFinite(elementWidth)) return sign;
    const rowIndex = sign.rows.findIndex(row => row.id === rowId);
    if (rowIndex < 0 || !layout?.rows?.[rowIndex]) return sign;
    const row = sign.rows[rowIndex];
    const boxWidth = Math.ceil(Math.max(elementWidth, 1));
    const sortCenter = Number.isFinite(sortX) ? sortX : x + boxWidth / 2;
    const stationary = rowEntries(row, layout.rows[rowIndex]).map(entry => ({
      ...entry, sortCenter: entry.box.x + entry.box.width / 2, moved: false,
    }));
    const entries = stationary.concat([{
      element: element, box: { x: x, width: boxWidth }, sortCenter: sortCenter, moved: true,
    }]).sort((first, second) => first.sortCenter - second.sortCenter);
    const resolved = resolveRowPositions(entries, layout.width);
    const nextRow = {
      ...row,
      elements: resolved.map(({ element: item, box, moved, originalX }) =>
        !moved && item.props.positionOffset?.anchor && Math.abs(box.x - originalX) < 0.01
          ? item : recordPosition(item, box, layout.width)),
    };
    return { ...sign, rows: sign.rows.map((item, index) => index === rowIndex ? nextRow : item) };
  }

  function moveVisualElementsBy(sign, layout, identifiers, direction) {
    if (direction !== -1 && direction !== 1) return sign;
    const standard = global.SignState.moveElementsBy(sign, identifiers, direction);
    const selected = new Set(identifiers);
    const rows = sign.rows.map((row, index) => {
      if (!row.elements.some(element => element.props.positionOffset)) return standard.rows[index];
      const entries = rowEntries(row, layout.rows[index]).sort((first, second) => first.box.x - second.box.x);
      const start = direction < 0 ? 1 : entries.length - 2;
      const stop = direction < 0 ? entries.length : -1;
      if (entries.length < 2) return row;
      let changed = false;
      for (let position = start; position !== stop; position -= direction) {
        const neighbor = position + direction;
        if (!selected.has(entries[position].element.id) || selected.has(entries[neighbor].element.id)) continue;
        let end = position;
        while (selected.has(entries[end - direction]?.element.id)) end -= direction;
        const first = Math.min(position, end), last = Math.max(position, end);
        const groupStart = entries[first].box.x;
        const groupEnd = entries[last].box.x + entries[last].box.width;
        const other = entries[neighbor];
        const distance = direction < 0 ? other.box.x - groupStart : other.box.x + other.box.width - groupEnd;
        const group = entries.slice(first, last + 1).map(entry => ({
          element: entry.element, box: { ...entry.box, x: entry.box.x + distance }, moved: true,
        }));
        const exchanged = { element: other.element, box: { ...other.box, x: direction < 0 ? groupEnd - other.box.width : groupStart }, moved: true };
        const replacement = direction < 0 ? group.concat(exchanged) : [exchanged].concat(group);
        entries.splice(Math.min(first, neighbor), replacement.length, ...replacement);
        position = end;
        changed = true;
      }
      if (!changed) return row;
      return { ...row, elements: entries.map(({ element, box, moved }) =>
        !moved && element.props.positionOffset?.anchor ? element : recordPosition(element, box, layout.width)) };
    });
    return rows.some((row, index) => row !== sign.rows[index]) ? { ...sign, rows } : sign;
  }

  /** 只读判定单个元素能否沿视觉方向移动一格，不构造新状态对象。 */
  function canMoveVisualElement(sign, layout, elementId, direction) {
    if ((direction !== -1 && direction !== 1) || !sign || !elementId) return false;
    for (let index = 0; index < sign.rows.length; index++) {
      const row = sign.rows[index];
      const pos = row.elements.findIndex(el => el.id === elementId);
      if (pos < 0) continue;
      if (row.elements.length < 2) return false;
      if (!row.elements.some(el => el.props.positionOffset)) {
        return direction < 0 ? pos > 0 : pos < row.elements.length - 1;
      }
      if (!layout?.rows?.[index]) return direction < 0 ? pos > 0 : pos < row.elements.length - 1;
      const entries = rowEntries(row, layout.rows[index]).sort((first, second) => first.box.x - second.box.x);
      const visualPos = entries.findIndex(entry => entry.element.id === elementId);
      if (visualPos < 0) return false;
      return direction < 0 ? visualPos > 0 : visualPos < entries.length - 1;
    }
    return false;
  }

  /** 完整布局：每行 y、每元素 x/width（每元素仅计算一次 metrics 并复用到绘制） */
  function layoutSign(sign, measure) {
    var h = sign.rowHeight;
    var rowMetrics = sign.rows.map(function (row) {
      return row.elements.map(function (el) { return elementMetrics(el, h, measure); });
    });
    var width;
    if (sign.widthMode === 'fixed') {
      width = sign.width;
    } else {
      var maxRowW = h;
      for (var wi = 0; wi < rowMetrics.length; wi++) {
        var rowW = 0;
        for (var wj = 0; wj < rowMetrics[wi].length; wj++) rowW += rowMetrics[wi][wj].width;
        if (rowW > maxRowW) maxRowW = rowW;
      }
      width = Math.round(maxRowW);
    }
    var height = h * sign.rows.length;
    var alignEnabled = sign.widthMode === 'fixed';
    var rows = sign.rows.map(function (row, ri) {
      var elements = layoutRowElements(row, h, measure, width, alignEnabled, rowMetrics[ri]);
      var top = ri * h;
      const placed = row.elements.some(element => element.props.positionOffset?.anchor);
      const boxWidths = elements.map(slot => Math.ceil(Math.max(slot.width, 1)));
      const total = boxWidths.reduce((sum, boxWidth) => sum + boxWidth, 0);
      const scale = placed && total > width ? width / total : 1;
      elements.forEach(function (slot, index) {
        var position = row.elements[index].props.positionOffset;
        const boxWidth = boxWidths[index] * scale;
        slot.scale = scale;
        slot.box = {
          x: (position?.anchor ? positionAnchor(position.anchor, width, boxWidth) : Math.floor(slot.x)) + (position?.x || 0),
          y: top + h * (1 - scale) / 2,
          width: boxWidth,
          height: h * scale,
        };
      });
      if (placed) spaceElementsInOrder(elements, width);
      elements.forEach(function (slot, index) {
        var el = row.elements[index];
        var b = slot.box;
        if (el.type === 'space') {
          slot.contentBox = { x: b.x, y: b.y, width: b.width, height: b.height };
          return;
        }
        var pad = el.props.padding || { top: 0, right: 0, bottom: 0, left: 0 };
        var leftInset = (pad.left || 0) * h * scale;
        var rightInset = (pad.right || 0) * h * scale;
        var topInset, bottomInset;
        if (el.type === 'divider') {
          var barHeight = Math.max(4, Core.clamp(el.props.heightRatio || 0.72, 0.2, 1) * h) * scale;
          topInset = Math.max(0, (b.height - barHeight) / 2);
          bottomInset = topInset;
        } else {
          topInset = (pad.top || 0) * h * scale;
          bottomInset = (pad.bottom || 0) * h * scale;
        }
        slot.contentBox = {
          x: b.x + leftInset,
          y: b.y + topInset,
          width: Math.max(1, b.width - leftInset - rightInset),
          height: Math.max(1, b.height - topInset - bottomInset),
        };
      });
      var contentWidth = elements.reduce(function (acc, s) { return acc + s.width; }, 0);
      return { id: row.id, y: top, height: h, elements: elements, contentWidth: contentWidth };
    });
    return { width: width, height: height, rows: rows };
  }

  /** 灰框几何：相邻行各承担共享分割线的一半，外缘保持完整宽度。 */
  function rowFrameRects(signWidth, rowY, rowHeight, fw, first, last) {
    var top = first ? fw : fw / 2;
    var bottom = last ? fw : fw / 2;
    return [
      { x: 0, y: rowY, width: fw, height: rowHeight },
      { x: signWidth - fw, y: rowY, width: fw, height: rowHeight },
      { x: 0, y: rowY, width: signWidth, height: top },
      { x: 0, y: rowY + rowHeight - bottom, width: signWidth, height: bottom },
    ];
  }

  /** 有灰框时底色裁剪框：缩进至灰框中心线，避免缩放或亚像素抗锯齿时底色从外缘透出。 */
  function frameBackgroundClipRect(width, height, fw) {
    if (!(fw > 0)) return null;
    var insetX = Math.min(fw / 2, width / 2);
    var insetY = Math.min(fw / 2, height / 2);
    return {
      x: insetX,
      y: insetY,
      width: Math.max(0, width - insetX * 2),
      height: Math.max(0, height - insetY * 2),
    };
  }

  var frameClipCounter = 0;
  var frameClipIds = typeof WeakMap === 'function' ? new WeakMap() : null;

  function frameClipIdFor(svg, clean) {
    if (clean) return 'sign-frame-bg-clip';
    if (frameClipIds) {
      var id = frameClipIds.get(svg);
      if (!id) {
        id = 'sign-frame-bg-clip-' + (++frameClipCounter);
        frameClipIds.set(svg, id);
      }
      return id;
    }
    return 'sign-frame-bg-clip-' + (++frameClipCounter);
  }

  // ══════════════════════════════════════════════════════════
  // SVG DOM 绘制（仅浏览器）
  // ══════════════════════════════════════════════════════════

  function mk(tag, attrs) {
    var e = document.createElementNS(Core.SVG_NS, tag);
    for (var k in attrs) {
      if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    }
    return e;
  }

  function mkText(content, attrs) {
    var t = mk('text', attrs);
    t.textContent = content;
    return t;
  }

  function polygonPoints(pts) {
    return pts.map(function (p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).join(' ');
  }

  /**
   * 双语双行文本的对齐 x 坐标（纯函数）。
   * label 为 bilingualMetrics 结果，其 width 必须是纯文本区宽度（不含 padding）；
   * indent 为英文左右对齐时的额外缩进像素。
   */
  function bilingualAlignX(label, x, align, indent) {
    if (align === 'left') {
      return { zhX: x, enX: x + indent };
    }
    if (align === 'right') {
      return {
        zhX: x + label.width - label.zhW,
        enX: x + label.width - label.enW - indent,
      };
    }
    return {
      zhX: x + (label.width - label.zhW) / 2,
      enX: x + (label.width - label.enW) / 2,
    };
  }

  /**
   * 通用双语双行文本绘制。
   * label: bilingualMetrics 结果；x: 文本区左缘；top: 内容盒顶部 y；
   * align: left|center|right；indentScale: 左右对齐时英文额外缩进的基数（内容尺寸 s）
   */
  function drawBilingualBox(g, textZh, textEn, label, x, top, color, align, indentScale) {
    var pos = bilingualAlignX(label, x, align, indentScale * EN_ALIGN_OFFSET);
    g.appendChild(mkText(textZh, {
      x: pos.zhX, y: top + label.zhBase,
      'font-family': Core.FONT_ZH, 'font-size': label.zhSize,
      'font-weight': label.weight, fill: color,
    }));
    g.appendChild(mkText(textEn, {
      x: pos.enX, y: top + label.enBase,
      'font-family': Core.FONT_EN, 'font-size': label.enSize,
      'font-weight': label.weight, fill: color,
    }));
  }

  // 各元素绘制函数：在局部坐标（元素盒原点）内绘制。
  // 签名 (g, el, mt)：mt 为 renderElement 已算好的该元素 metrics，
  // draw 不得再调用 metrics 函数（同一元素每次渲染只测量一次，且坐标只有一套来源）。
  var DRAW_FNS;

  function drawArrow(g, el, mt) {
    var ox = mt.offset.x, oy = mt.offset.y;
    [mt.geo.head1, mt.geo.head2, mt.geo.shaft].forEach(function (poly) {
      g.appendChild(mk('polygon', {
        points: polygonPoints(poly.map(function (p) { return [p[0] + ox, p[1] + oy]; })),
        fill: el.props.color,
      }));
    });
  }

  function drawBilingualText(g, el, mt) {
    // 对齐基准是纯文本区宽度；mt.width 已含 padding，须换回 textW 视图，
    // 否则右/居中对齐会把文字推出内容盒（越出选中虚线框）。
    var label = {
      width: mt.textW, zhW: mt.zhW, enW: mt.enW,
      zhSize: mt.zhSize, enSize: mt.enSize,
      zhBase: mt.zhBase, enBase: mt.enBase, weight: mt.weight,
    };
    drawBilingualBox(g, el.props.textZh, el.props.textEn, label, mt.pad.l, mt.pad.t,
      el.props.color, el.props.align, mt.pad.size);
  }

  function drawBigNumber(g, el, mt) {
    // 逐字按 digitLayout 的墨区坐标绘制（多位数间距紧致，单位数单字居中）
    mt.digits.forEach(function (d) {
      g.appendChild(mkText(d.ch, {
        x: mt.pad.l + d.x, y: mt.base,
        'text-anchor': 'middle',
        'font-family': mt.font, 'font-size': mt.fontSize, fill: el.props.color,
      }));
    });
  }

  function drawNumberLine(g, el, mt) {
    mt.entries.forEach(function (e) {
      g.appendChild(mk('rect', {
        x: e.stripeX, y: mt.pad.t, width: e.stripeW, height: mt.stripeH, fill: e.color,
      }));
      e.digits.forEach(function (d) {
        g.appendChild(mkText(d.ch, {
          x: e.digitsX + d.x, y: e.base,
          'text-anchor': 'middle',
          'font-family': e.font, 'font-size': e.fontSize, fill: el.props.textColor,
        }));
      });
    });
    drawBilingualBox(g, '号线', 'Line', mt.label, mt.labelX, mt.pad.t, el.props.textColor, mt.labelAlign, 0);
  }

  function drawTextLine(g, el, mt) {
    // 贯穿色条：内容顶 → 行底，同数字线路；内容右对齐时位于元素右缘
    g.appendChild(mk('rect', {
      x: mt.stripeX, y: mt.pad.t, width: mt.stripeW, height: mt.stripeH,
      fill: el.props.blockColor,
    }));
    if (!mt.sink) {
      // 平铺：完整线路名（标签级字号）+ 英文名在下，无「线」后缀
      drawBilingualBox(g, el.props.text, el.props.textEn, mt.label, mt.labelX, mt.pad.t,
        el.props.textColor, mt.labelAlign, 0);
      return;
    }
    // 大字（思源黑体）逐字墨区排版，用文字颜色而非色条对比色
    mt.textChars.forEach(function (d) {
      g.appendChild(mkText(d.ch, {
        x: mt.textX + d.x, y: mt.base,
        'text-anchor': 'middle',
        'font-family': Core.FONT_ZH, 'font-size': mt.fontSize,
        fill: el.props.textColor,
      }));
    });
    drawBilingualBox(g, '线', el.props.textEn, mt.label, mt.labelX, mt.pad.t, el.props.textColor, mt.labelAlign, 0);
  }

  function drawCodeLabel(g, el, mt, labelZh, labelEn) {
    // 多位编号逐字按墨区坐标绘制；单字符整串居中
    if (mt.codeChars.length) {
      mt.codeChars.forEach(function (d) {
        g.appendChild(mkText(d.ch, {
          x: mt.codeX + d.x, y: mt.codeBase,
          'text-anchor': 'middle',
          'font-family': Core.FONT_NUM, 'font-size': mt.codeSize, fill: el.props.color,
        }));
      });
    } else {
      g.appendChild(mkText(el.props.code, {
        x: mt.codeCenterX, y: mt.codeBase,
        'text-anchor': 'middle',
        'font-family': Core.FONT_NUM, 'font-size': mt.codeSize, fill: el.props.color,
      }));
    }
    drawBilingualBox(g, labelZh, labelEn, mt.label, mt.labelX, mt.pad.t, el.props.color, mt.labelAlign, 0);
  }

  function drawEntrance(g, el, mt) {
    drawCodeLabel(g, el, mt, '出入口', 'Entrance');
  }

  function drawExit(g, el, mt) {
    drawCodeLabel(g, el, mt, '出口', 'Exit');
  }

  function drawSpace() { /* 空白占位，无可见内容 */ }

  function drawDivider(g, el, mt) {
    g.appendChild(mk('rect', {
      x: mt.barX,
      y: mt.barY,
      width: mt.barWidth,
      height: mt.barHeight,
      rx: Math.min(mt.barWidth / 2, 2),
      fill: el.props.color || '#000000',
    }));
  }

  function drawIcon(g, el, mt) {
    if (!HAS_DOM) return;
    if (el.props.customImage) {
      var scale = Core.clamp(Number(el.props.scaleRatio) || 1, 0.4, 1);
      var size = mt.size * scale;
      var offset = (mt.size - size) / 2;
      var cx = mt.pad.l + mt.size / 2;
      var cy = mt.pad.t + mt.size / 2;
      var rot = Number(el.props.rotation);
      if ([-90, 90, 180].indexOf(rot) === -1) rot = 0;
      var img = mk('image', {
        href: el.props.customImage,
        x: mt.pad.l + offset,
        y: mt.pad.t + offset,
        width: size,
        height: size,
        preserveAspectRatio: 'xMidYMid meet',
      });
      if (rot) img.setAttribute('transform', 'rotate(' + rot + ' ' + cx + ' ' + cy + ')');
      g.appendChild(img);
      return;
    }
    if (!global.SignDirections) return;
    var icon = global.SignDirections.iconForIdentifier(el.props.icon);
    var color = el.props.color || '#000000';
    // 旋转功能只作用于服务设施；方向图标已有固定方向，不受该属性影响。
    var rotation = icon.cat === 'service' ? Number(el.props.rotation) : 0;
    if ([-90, 90, 180].indexOf(rotation) === -1) rotation = 0;
    var nested = mk('svg', {
      x: mt.pad.l, y: mt.pad.t, width: mt.size, height: mt.size,
      viewBox: icon.vb, preserveAspectRatio: 'xMidYMid meet',
    });
    if (rotation) {
      nested.setAttribute('transform', 'rotate(' + rotation + ' ' +
        (mt.pad.l + mt.size / 2) + ' ' + (mt.pad.t + mt.size / 2) + ')');
    }
    nested.innerHTML = icon.body.replace(/fill="black"/g, 'fill="' + color + '"');
    g.appendChild(nested);
  }

  DRAW_FNS = {
    'arrow': drawArrow,
    'bilingual-text': drawBilingualText,
    'small-bilingual-text': drawBilingualText,
    'big-number': drawBigNumber,
    'number-line': drawNumberLine,
    'text-line': drawTextLine,
    'entrance': drawEntrance,
    'exit': drawExit,
    'space': drawSpace,
    'divider': drawDivider,
    'icon': drawIcon,
  };

  /**
   * 渲染单个元素为 <g>（局部坐标）。clean=true 时不带编辑器属性与命中框（用于导出/缩略图）。
   */
  function renderElement(el, rowHeight, measure, options) {
    var opts = options || {};
    var g = mk('g', { class: 'element' });
    if (!opts.clean) {
      g.setAttribute('data-element-id', el.id);
    }
    var mt = opts.metrics || elementMetrics(el, rowHeight, measure);
    var w = Math.max(mt.width, 1);
    // 背景与命中框宽度向上取整：与相邻元素的取整平移相互覆盖，
    // 消除同色背景元素之间的亚像素透明缝
    var boxW = Math.ceil(w);
    // 元素背景色（含 padding 区，覆盖整个元素盒；开启灰框时缩进至灰框中心线以内，避免外缘透色）
    var bg = el.props.backgroundColor;
    if (bg) {
      var bgX = 0, bgY = 0, bgRight = boxW, bgBottom = rowHeight;
      if (opts.bgClip) {
        bgX = Math.max(bgX, opts.bgClip.left);
        bgY = Math.max(bgY, opts.bgClip.top);
        bgRight = Math.min(bgRight, opts.bgClip.right);
        bgBottom = Math.min(bgBottom, opts.bgClip.bottom);
      }
      if (bgRight > bgX && bgBottom > bgY) {
        g.appendChild(mk('rect', { x: bgX, y: bgY, width: bgRight - bgX, height: bgBottom - bgY, fill: bg }));
      }
    }
    (DRAW_FNS[el.type] || drawSpace)(g, el, mt);
    if (!opts.clean) {
      g.appendChild(mk('rect', {
        class: 'hitbox', x: 0, y: 0, width: boxW, height: rowHeight,
        fill: 'transparent', 'pointer-events': 'all',
      }));
    }
    return { node: g, width: w };
  }

  /** 标识牌灰框：消费纯几何，相邻行共享分割线厚度。
   *  渲染在所有元素之上（遮挡越界内容）；pointer-events 关闭，不拦截元素点击。 */
  function appendFrameRects(g, strips, color) {
    strips.forEach(function (s) {
      var attrs = Object.assign({ class: 'sign-frame', fill: color }, s);
      attrs['pointer-events'] = 'none';
      g.appendChild(mk('rect', attrs));
    });
  }

  /**
   * 将整个标识牌渲染进 <svg> 元素（原地清空重绘）。
   * opts: { selectedElementId, selectedElementIds, clean }
   * 返回 layout（见 layoutSign）。
   */
  function renderSignInto(svg, sign, measure, opts) {
    var options = opts || {};
    var layout = options.layout || layoutSign(sign, measure);
    var fragment = typeof document.createDocumentFragment === 'function' ? document.createDocumentFragment() : null;
    var target = fragment || svg;
    if (!fragment) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
    }
    svg.setAttribute('viewBox', '0 0 ' + layout.width + ' ' + layout.height);
    svg.setAttribute('xmlns', Core.SVG_NS);
    var frameColor = sign.frameColor || Core.LEGACY_SIGN_FRAME_COLOR;
    var clipRect = frameBackgroundClipRect(layout.width, layout.height, sign.frameWidth);
    var bgClipAttr = null;
    if (clipRect) {
      var clipId = frameClipIdFor(svg, options.clean);
      var defs = mk('defs', {});
      var clipPath = mk('clipPath', { id: clipId });
      // 用 path 而非 rect 定义裁剪区，避免影响按 rect 标签查询背景或计数。
      var clipD = 'M' + clipRect.x + ' ' + clipRect.y +
        ' H' + (clipRect.x + clipRect.width) +
        ' V' + (clipRect.y + clipRect.height) +
        ' H' + clipRect.x + ' Z';
      clipPath.appendChild(mk('path', { d: clipD }));
      defs.appendChild(clipPath);
      target.appendChild(defs);
      bgClipAttr = 'url(#' + clipId + ')';
    }
    if (!options.clean && svg.style) {
      // 非整数设备缩放下，SVG 边缘与对齐后的外框之间可能有半像素差，用灰框色托底避免露缝。
      svg.style.backgroundColor = clipRect ? frameColor : '';
    }
    target.appendChild(mk('rect', {
      class: 'sign-bg', x: 0, y: 0,
      width: layout.width, height: layout.height, fill: sign.backgroundColor,
      'clip-path': bgClipAttr,
    }));
    for (var ri = 0; ri < sign.rows.length; ri++) {
      var row = sign.rows[ri];
      var rowLayout = layout.rows[ri];
      var rowG = mk('g', { class: 'sign-row' });
      if (!options.clean) rowG.setAttribute('data-row-id', row.id);
      rowG.appendChild(mk('rect', {
        class: 'row-bg', x: 0, y: rowLayout.y,
        width: layout.width, height: sign.rowHeight,
        fill: row.backgroundColor || sign.backgroundColor,
        'clip-path': bgClipAttr,
      }));
      for (var ei = 0; ei < row.elements.length; ei++) {
        var el = row.elements[ei];
        var slot = rowLayout.elements[ei], box = slot.box;
        var elementBgClip = clipRect ? {
          left: (clipRect.x - box.x) / slot.scale,
          top: (clipRect.y - box.y) / slot.scale,
          right: (clipRect.x + clipRect.width - box.x) / slot.scale,
          bottom: (clipRect.y + clipRect.height - box.y) / slot.scale,
        } : null;
        var rendered = renderElement(el, sign.rowHeight, measure, { clean: options.clean, bgClip: elementBgClip, metrics: slot.metrics });
        var transform = 'translate(' + box.x + ',' + box.y + ')';
        if (slot.scale !== 1) transform += ' scale(' + slot.scale + ')';
        rendered.node.setAttribute('transform', transform);
        if (!options.clean && (options.selectedElementId === el.id || (options.selectedElementIds || []).indexOf(el.id) >= 0)) {
          rendered.node.setAttribute('class', 'element selected');
        }
        if (!options.clean) {
          rendered.node.setAttribute('data-row-id', row.id);
        }
        rowG.appendChild(rendered.node);
      }
      // 灰框在所有元素之上（真实边框遮挡越界内容），pointer-events 关闭不影响点击
      if (sign.frameWidth > 0) {
        appendFrameRects(rowG, rowFrameRects(layout.width, rowLayout.y, sign.rowHeight, sign.frameWidth,
          ri === 0, ri === sign.rows.length - 1),
          frameColor);
      }
      target.appendChild(rowG);
    }
    if (fragment) {
      if (typeof svg.replaceChildren === 'function') {
        svg.replaceChildren(fragment);
      } else {
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        svg.appendChild(fragment);
      }
    }
    return layout;
  }

  /** 生成独立 <svg> 元素（缩略图用，非交互） */
  function renderElementStandalone(el, rowHeight, measure, maxWidth) {
    var mt = elementMetrics(el, rowHeight, measure);
    var w = Math.max(mt.width, 1);
    var svg = mk('svg', {
      viewBox: '0 0 ' + w + ' ' + rowHeight,
      xmlns: Core.SVG_NS,
    });
    if (maxWidth) svg.setAttribute('width', Math.min(w, maxWidth));
    var rendered = renderElement(el, rowHeight, measure, { clean: true, metrics: mt });
    svg.appendChild(rendered.node);
    return { node: svg, width: w, height: rowHeight };
  }

  global.SignRender = {
    ZH_FONT_RATIO: ZH_FONT_RATIO,
    EN_FONT_RATIO: EN_FONT_RATIO,
    NUM_FONT_RATIO: NUM_FONT_RATIO,
    INK_TOP_LEADING: INK_TOP_LEADING,
    CJK_ASC: CJK_ASC,
    CJK_DESC: CJK_DESC,
    CJK_FACE: CJK_FACE,
    EN_CAP: EN_CAP,
    EN_DESC: EN_DESC,
    ZH_EN_GAP: ZH_EN_GAP,
    NUM_ASC: NUM_ASC,
    STRIPE_RATIO: STRIPE_RATIO,
    contentBox: contentBox,
    arrowGeometry: arrowGeometry,
    bilingualMetrics: bilingualMetrics,
    bilingualAlignX: bilingualAlignX,
    elementMetrics: elementMetrics,
    computeElementWidth: computeElementWidth,
    computeRowWidth: computeRowWidth,
    anchorExistingPositions: anchorExistingPositions,
    moveFreeElements: moveFreeElements,
    placeFreeElement: placeFreeElement,
    moveVisualElementsBy: moveVisualElementsBy,
    canMoveVisualElement: canMoveVisualElement,
    computeSignWidth: computeSignWidth,
    layoutSign: layoutSign,
    rowFrameRects: rowFrameRects,
    frameBackgroundClipRect: frameBackgroundClipRect,
    renderElement: renderElement,
    renderSignInto: renderSignInto,
    renderElementStandalone: renderElementStandalone,
  };
})(typeof window !== 'undefined' ? window : globalThis);
