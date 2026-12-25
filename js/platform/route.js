/** Route hanging sign geometry is measured in the reference's 1536 × 384 content rectangle. */
(function (global) {
  'use strict';
  var Core = global.SignCore, Ref = global.PlatformReference, Q = Math.SQRT1_2;

  function computeBadgeBoundary(badgeX, badgeY, badgeRadius, badgeStroke, barY, barH, dir, offset, useCenterSeam) {
    offset = offset || { x: 0, y: 0 };
    var outerRadius = badgeRadius + badgeStroke / 2;
    var cx = badgeX + offset.x, cy = badgeY + offset.y;
    // 有支线模式下色带较纤细且本站大圆几乎触及底缘，45° 切线会在已驶过侧底缘露出多余色角；
    // 此时以圆心竖线作交界，由不透明的本站大圆完全遮挡。
    if (useCenterSeam && cy + outerRadius >= barY + barH - 4 * (barH / 45)) {
      return { boundaryTop: cx, boundaryBottom: cx, activeBoundary: [[cx, barY], [cx, barY + barH]] };
    }
    var boundaryTop = cx + dir * (barY - cy - Math.SQRT2 * outerRadius);
    var boundaryBottom = boundaryTop + dir * barH;
    var touchX = cx - dir * Q * outerRadius;
    var touchY = cy + Q * outerRadius;
    var activeBoundary = [[boundaryTop, barY], [boundaryBottom, barY + barH]];
    // Hide the tangent's upper extension inside the badge instead of leaving
    // a colored corner beside its white rim. The visible lower edge stays 45°.
    if (touchY > barY) {
      activeBoundary = [[touchX, barY]];
      if (touchY < barY + barH) activeBoundary.push([touchX, touchY], [boundaryBottom, barY + barH]);
      else activeBoundary.push([touchX, barY + barH]);
    }
    return { boundaryTop: boundaryTop, boundaryBottom: boundaryBottom, activeBoundary: activeBoundary };
  }

  function layout(state, output) {
    output = output || state.sizes.route;
    var W = output.width, H = output.height, u = H / 384, count = state.stations.length;
    var dir = state.direction;
    var branches = Array.isArray(state.branches) ? state.branches.filter(function (b) { return b && b.stations && b.stations.length; }) : [];
    var hasBranches = branches.length > 0;
    var currentMainIdx = state.stations.findIndex(function (s) { return s.id === state.currentId; });
    var currentBranchInfo = null;
    if (currentMainIdx < 0) {
      for (var bi = 0; bi < branches.length; bi++) {
        var si = branches[bi].stations.findIndex(function (s) { return s.id === state.currentId; });
        if (si >= 0) { currentBranchInfo = { branchIndex: bi, stationIndex: si, branch: branches[bi] }; break; }
      }
    }
    var current = currentMainIdx >= 0 ? currentMainIdx : 0;
    var reference = !hasBranches && state.routeLayout === 'reference';
    var baseGuide = Ref.guides['-1'];
    var leadMargin = baseGuide[0] * u;
    var trailMargin = (1536 - baseGuide[9]) * u;

    // 全图最多两层横线（主线一层 + 支线共用同一层），避免三层叠压或双支线交叉。
    var branchTiers = hasBranches ? branches.map(function () { return 0; }) : [];
    var tierCount = hasBranches ? 1 : 0;

    var tierHasTransfers = [false, false];
    if (hasBranches) {
      branches.forEach(function (b, idx) {
        if (b.stations.some(function (s) { return s.transfers && s.transfers.length > 0; })) {
          tierHasTransfers[branchTiers[idx]] = true;
        }
      });
    }

    // 色带粗细与站名/站标字号分离：保持纤细轨道的同时尽量维持高可读字号（适配 Minecraft 观感）。
    var barBaseScale = !hasBranches ? 1 : (tierCount === 1 ? .66 : .48);
    var textBaseScale = !hasBranches ? 1 : (tierCount === 1 ? .88 : .64);
    var mainY = !hasBranches ? 196 * u : (tierCount === 1 ? 148 * u : 112 * u);
    var tierYs = tierCount === 1
      ? [tierHasTransfers[0] ? 286 * u : 316 * u]
      : [224 * u, tierHasTransfers[1] ? 322 * u : 338 * u];

    function transferMargin(station, scaleFactor) {
      if (!station || !station.transfers.length) return 0;
      var k = scaleFactor || 1;
      return (station.transfers.length === 1 ? 184 : 208) * u * k;
    }

    var first, last, positions, pitch, detail, unit, textUnit, y, barH, branchLayouts;
    y = mainY;

    if (!hasBranches) {
      if (dir === -1) {
        first = Math.max(leadMargin, transferMargin(state.stations[0], 1));
        last = W - trailMargin;
      } else {
        first = trailMargin;
        last = W - Math.max(leadMargin, transferMargin(state.stations[count - 1], 1));
      }
      if (last <= first + 32 * u) {
        first = dir === -1 ? W * .25 : W * .15;
        last = dir === -1 ? W * .85 : W * .75;
      }
      var guide = dir === -1 ? baseGuide : baseGuide.slice().reverse().map(function (x) { return 1536 - x; });
      positions = state.stations.map(function (_, i) {
        if (count === 1) return W / 2;
        if (!reference) return first + i * (last - first) / (count - 1);
        var t = i * 9 / (count - 1), j = Math.min(8, Math.floor(t)), f = t - j;
        return first + ((guide[j] + (guide[j + 1] - guide[j]) * f - guide[0]) / (guide[9] - guide[0])) * (last - first);
      });
      pitch = count > 1 ? Math.min.apply(null, positions.slice(1).map(function (x, i) { return x - positions[i]; })) : W;
      detail = Math.min(1, pitch / (96 * u));
      unit = u * detail;
      textUnit = unit;
      barH = 45 * unit;
      branchLayouts = [];
    } else {
      var branchMeta = branches.map(function (b, idx) {
        var jIdx = state.stations.findIndex(function (s) { return s.id === b.junctionId; });
        if (jIdx < 0) jIdx = 0;
        var tier = branchTiers[idx];
        var isFirstCurrent = !!(currentBranchInfo && currentBranchInfo.branchIndex === idx && currentBranchInfo.stationIndex === 0);
        var isFoldBack = b.side !== dir;
        var isTerminus = !isFoldBack && ((b.side === -1 && jIdx === 0) || (b.side === 1 && jIdx === count - 1));
        var isTerminusFoldBack = isFoldBack && ((dir === -1 && jIdx === 0) || (dir === 1 && jIdx === count - 1));
        var travelDir = global.PlatformState && global.PlatformState.branchTravelDirection
          ? global.PlatformState.branchTravelDirection(state.stations, b)
          : b.side;
        return {
          branch: b,
          index: idx,
          junctionIndex: jIdx,
          tier: tier,
          y: tierYs[tier],
          side: b.side,
          travelDir: travelDir,
          isFoldBack: isFoldBack,
          isFirstCurrent: isFirstCurrent,
          isTerminus: isTerminus,
          isTerminusFoldBack: isTerminusFoldBack,
        };
      });

      function endMarginFor(station, isBranch, edgeSide, curBarH, curUnit, curTextUnit) {
        var isLead = edgeSide === dir;
        if (!isBranch) {
          return isLead
            ? Math.max(leadMargin * .72, transferMargin(station, curUnit / u))
            : Math.max(trailMargin * .76, 76 * u, curTextUnit * 84);
        }
        if (isLead) {
          return station && station.transfers.length
            ? 92 * u
            : Math.max(leadMargin * .56, curBarH * 2.1 + 14 * curUnit);
        }
        return Math.max(trailMargin * .66, curBarH * 1.4 + 14 * curUnit, curTextUnit * 72);
      }

      detail = barBaseScale;
      unit = u * detail;
      textUnit = u * textBaseScale;
      barH = 45 * unit;
      var solvedPitch = 0, x0 = W / 2;
      var pitchThresholdText = tierCount === 1 ? 66 * u : 52 * u;
      var pitchThresholdBar = tierCount === 1 ? 72 * u : 56 * u;

      for (var iter = 0; iter < 5; iter++) {
        barH = 45 * unit;
        var diagWIter = barH * Math.SQRT2;
        var leftCands = [{ coeff: 0, offset: 0, margin: endMarginFor(state.stations[0], false, -1, barH, unit, textUnit) }];
        var rightCands = [{ coeff: count - 1, offset: 0, margin: endMarginFor(state.stations[count - 1], false, 1, barH, unit, textUnit) }];

        branchMeta.forEach(function (meta) {
          var dyIter = meta.y - mainY;
          var bLen = meta.branch.stations.length;
          var outerStop = meta.branch.stations[bLen - 1];
          var armRayOffIter = 11.956045 * unit + barH;
          if (meta.isFoldBack) {
            var foldGapIter = (meta.isFirstCurrent ? 92 : (meta.branch.showBadge ? 94 : 82)) * textUnit;
            var topOuterOffIter = meta.isTerminusFoldBack
              ? (Math.max(barH * .76, 26 * unit) + barH)
              : (armRayOffIter + diagWIter / 2);
            var topInnerOffIter = topOuterOffIter - diagWIter;
            var elbowOffIter = topInnerOffIter + (dyIter - barH);
            var outerOff = foldGapIter - elbowOffIter;
            if (meta.side === -1) {
              leftCands.push({ coeff: meta.junctionIndex - (bLen - 1), offset: -outerOff, margin: endMarginFor(outerStop, true, -1, barH, unit, textUnit) });
              rightCands.push({ coeff: meta.junctionIndex, offset: topOuterOffIter + dyIter, margin: 14 * u });
            } else {
              rightCands.push({ coeff: meta.junctionIndex + (bLen - 1), offset: outerOff, margin: endMarginFor(outerStop, true, 1, barH, unit, textUnit) });
              leftCands.push({ coeff: meta.junctionIndex, offset: -(topOuterOffIter + dyIter), margin: 14 * u });
            }
          } else {
            var startGapIter = (meta.isFirstCurrent ? 34 : 24) * textUnit;
            var topCornerOff = meta.isTerminus ? Math.max(barH * .76, 26 * unit) : (armRayOffIter + diagWIter / 2 - barH);
            var shift = (dyIter + topCornerOff) + startGapIter;
            if (meta.side === -1) {
              leftCands.push({ coeff: meta.junctionIndex - (bLen - 1), offset: -shift, margin: endMarginFor(outerStop, true, -1, barH, unit, textUnit) });
            } else {
              rightCands.push({ coeff: meta.junctionIndex + (bLen - 1), offset: shift, margin: endMarginFor(outerStop, true, 1, barH, unit, textUnit) });
            }
          }
        });

        var pMax = Infinity, hasSpan = false;
        leftCands.forEach(function (a) {
          rightCands.forEach(function (b) {
            if (b.coeff > a.coeff) {
              hasSpan = true;
              var avail = W - a.margin - b.margin - (b.offset - a.offset);
              pMax = Math.min(pMax, avail / (b.coeff - a.coeff));
            }
          });
        });

        solvedPitch = hasSpan ? Math.max(4 * u, pMax) : 0;
        var minLeft = Math.min.apply(null, leftCands.map(function (a) { return a.coeff * solvedPitch + a.offset - a.margin; }));
        var maxRight = Math.max.apply(null, rightCands.map(function (b) { return b.coeff * solvedPitch + b.offset + b.margin; }));
        x0 = (!hasSpan || maxRight - minLeft < W - 0.5) ? (W - (minLeft + maxRight)) / 2 : -minLeft;

        var nextBarDetail = solvedPitch > 0 ? Math.min(barBaseScale, solvedPitch / pitchThresholdBar) : barBaseScale;
        var nextTextDetail = solvedPitch > 0 ? Math.min(textBaseScale, solvedPitch / pitchThresholdText) : textBaseScale;
        unit = u * nextBarDetail;
        textUnit = u * nextTextDetail;
        detail = nextBarDetail;
      }

      barH = 45 * unit;
      positions = state.stations.map(function (_, i) { return x0 + i * solvedPitch; });
      pitch = solvedPitch > 0 ? solvedPitch : W;

      // 当双支线从同一站或过近站引出时，在单层横线上水平错开两条平行斜臂，避免重叠相交。
      var armRayOff = 11.956045 * unit + barH;
      var diagShift = branchMeta.map(function () { return 0; });
      if (branchMeta.length === 2) {
        var diagWCheck = barH * Math.SQRT2;
        var leftM = branchMeta.find(function (m) { return m.side === -1; });
        var rightM = branchMeta.find(function (m) { return m.side === 1; });
        if (leftM && rightM) {
          var diagSpanOf = function (m) {
            var jx0 = positions[m.junctionIndex];
            var to, ti;
            if (m.isFoldBack) {
              if (m.isTerminusFoldBack) {
                to = jx0 + dir * (Math.max(barH * .76, 26 * unit) + barH);
                ti = to - dir * diagWCheck;
              } else {
                var acF = jx0 + dir * armRayOff;
                to = acF + dir * diagWCheck / 2;
                ti = acF - dir * diagWCheck / 2;
              }
            } else if (m.isTerminus) {
              to = jx0 + m.side * (Math.max(barH * .76, 26 * unit) + barH);
              ti = to - m.side * diagWCheck;
            } else {
              var acN = jx0 + m.side * armRayOff;
              to = acN + m.side * diagWCheck / 2;
              ti = acN - m.side * diagWCheck / 2;
            }
            return { left: Math.min(to, ti), right: Math.max(to, ti) };
          };
          var minDiagGap = barH * 0.75;
          var deficit = minDiagGap - (diagSpanOf(rightM).left - diagSpanOf(leftM).right);
          if (deficit > 0) {
            diagShift[leftM.index] = -deficit / 2;
            diagShift[rightM.index] = deficit / 2;
          }
        }
      }

      branchLayouts = branchMeta.map(function (meta) {
        var b = meta.branch, idx = meta.index, jIdx = meta.junctionIndex;
        var by = meta.y, side = meta.side, jx = positions[jIdx] + diagShift[idx];
        var dy = by - y;
        var diagW = barH * Math.SQRT2;
        var topCornerX, topOuterX, topInnerX, elbowX, elbowBotX, startX;
        if (meta.isFoldBack) {
          // 支线位于行车反侧时，斜臂仍须与列车行驶方向一致（同角 45° 斜下），到底部后再圆角折返至支线侧。
          if (meta.isTerminusFoldBack) {
            // 终点站引出折返支线时，主线端头直接 45° 折入斜臂，不突出多余水平端头。
            topCornerX = jx + dir * Math.max(barH * .76, 26 * unit);
            topOuterX = topCornerX + dir * barH;
            topInnerX = topOuterX - dir * diagW;
          } else {
            // 非末站引出时，斜臂中轴与引出站白槽按 45° 斜切角共线对齐。
            var armCenterF = jx + dir * armRayOff;
            topOuterX = armCenterF + dir * (diagW / 2);
            topInnerX = armCenterF - dir * (diagW / 2);
            topCornerX = topOuterX - dir * barH;
          }
          elbowX = topInnerX + dir * (dy - barH);
          elbowBotX = topOuterX + dir * dy;
          var foldGap = (meta.isFirstCurrent ? 92 : (b.showBadge ? 94 : 82)) * textUnit;
          startX = elbowX + side * foldGap;
        } else {
          // 终点引出时主线外角直折进入 45° 斜臂；中间站引出时斜臂中轴与引出站白槽按 45° 斜切角共线对齐。
          if (meta.isTerminus) {
            topCornerX = jx + side * Math.max(barH * .76, 26 * unit);
            topOuterX = topCornerX + side * barH;
            topInnerX = topOuterX - side * diagW;
          } else {
            var armCenterN = jx + side * armRayOff;
            topOuterX = armCenterN + side * (diagW / 2);
            topInnerX = armCenterN - side * (diagW / 2);
            topCornerX = topOuterX - side * barH;
          }
          elbowX = topOuterX + side * (dy - barH);
          elbowBotX = topInnerX + side * dy;
          var startGap = (meta.isFirstCurrent ? 34 : 24) * textUnit;
          startX = elbowX + side * startGap;
        }
        var bCount = b.stations.length;
        var bPitch = bCount > 1 ? solvedPitch : 0;
        var bUnit = unit;
        var bTextUnit = textUnit;
        var bPositions = b.stations.map(function (_, k) {
          return Core.clamp(startX + side * k * bPitch, 16 * u, W - 16 * u);
        });
        var outerStationX = bPositions[bCount - 1];
        var tipExtend = Math.max(barH * 1.9, 50 * bUnit);
        var outerTipX = Core.clamp(outerStationX + side * tipExtend, 8 * u, W - 8 * u);

        var bCurrentIdx = (currentBranchInfo && currentBranchInfo.branchIndex === idx) ? currentBranchInfo.stationIndex : -1;
        var bBadgeX = bCurrentIdx >= 0 ? bPositions[bCurrentIdx] : bPositions[0];
        var bBadgeY = by - 11.100937 * bTextUnit;
        var bBadgeRadius = 42 * bTextUnit;
        var bBadgeStroke = 4 * bTextUnit;
        var bAnchors = bPositions.map(function (px, k) {
          return k === bCurrentIdx ? bBadgeX - dir * 21.584045 * bUnit : px;
        });
        var bOffset = bCurrentIdx >= 0 ? (state.adjustments['route:' + state.currentId] || { x: 0, y: 0 }) : { x: 0, y: 0 };
        var bBoundary = computeBadgeBoundary(bBadgeX, bBadgeY, bBadgeRadius, bBadgeStroke, by, barH, dir, bOffset, true);

        return {
          branch: b,
          index: idx,
          junctionIndex: jIdx,
          junctionX: jx,
          isFoldBack: meta.isFoldBack,
          isTerminus: meta.isTerminus,
          isTerminusFoldBack: meta.isTerminusFoldBack,
          tier: meta.tier,
          side: side,
          travelDir: meta.travelDir,
          y: by,
          barH: barH,
          unit: bUnit,
          textUnit: bTextUnit,
          pitch: bPitch || pitch,
          diagW: diagW,
          topCornerX: topCornerX,
          topOuterX: topOuterX,
          topInnerX: topInnerX,
          elbowX: elbowX,
          elbowBotX: elbowBotX,
          outerTipX: outerTipX,
          positions: bPositions,
          anchors: bAnchors,
          currentIndex: bCurrentIdx,
          badgeX: bBadgeX,
          badgeY: bBadgeY,
          badgeRadius: bBadgeRadius,
          badgeStroke: bBadgeStroke,
          activeBoundary: bBoundary.activeBoundary,
        };
      });
    }

    var mainHasCurrent = currentMainIdx >= 0;
    var badgeX = mainHasCurrent ? (positions[current] + (reference ? dir * 21.584045 * unit : 0)) : positions[0];
    var anchors = positions.map(function (x, i) { return (mainHasCurrent && i === current) ? badgeX - dir * 21.584045 * unit : x; });
    var badgeY = y - 11.100937 * textUnit, badgeRadius = 42 * textUnit, badgeStroke = 4 * textUnit;
    var mainOffset = mainHasCurrent ? (state.adjustments['route:' + state.currentId] || { x: 0, y: 0 }) : { x: 0, y: 0 };
    var boundary = computeBadgeBoundary(badgeX, badgeY, badgeRadius, badgeStroke, y, barH, dir, mainOffset, hasBranches);

    return {
      W: W, H: H, u: u, current: current, currentMainIdx: currentMainIdx, currentBranchInfo: currentBranchInfo,
      hasBranches: hasBranches, reference: reference, positions: positions, pitch: pitch, unit: unit, textUnit: textUnit, y: y, barH: barH,
      badgeX: badgeX, anchors: anchors, badgeY: badgeY, badgeRadius: badgeRadius, badgeStroke: badgeStroke,
      boundaryTop: boundary.boundaryTop, boundaryBottom: boundary.boundaryBottom, activeBoundary: boundary.activeBoundary,
      branches: branchLayouts,
    };
  }

  function metrics(state, measure) {
    var output = state.sizes.route, geo = layout(state), W = geo.W, H = geo.H, u = geo.u;
    var currentMainIdx = geo.currentMainIdx, currentBranchInfo = geo.currentBranchInfo;
    var dir = state.direction;
    var positions = geo.positions, pitch = geo.pitch, unit = geo.unit, textUnit = geo.textUnit, y = geo.y, barH = geo.barH, badgeX = geo.badgeX, anchors = geo.anchors;
    var nodes = [], elements = [], context;

    function mutedInk(factor) { return '#' + state.muted.slice(1).match(/../g).map(function (v) { return Math.round(parseInt(v, 16) * factor).toString(16).padStart(2, '0'); }).join(''); }
    var mutedNumber = mutedInk(.7), mutedName = mutedInk(.8);

    function junctionFor(x, scale) {
      scale = scale || unit;
      return { left: x - (dir === -1 ? 23.956045 : 24 - 23.956045) * scale, scale: scale };
    }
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
    function pathShape(d, fill, role, bounds) { node('path', { d: d, fill: fill, 'data-role': role }, undefined, bounds); }
    function circle(x, top, r, fill, stroke, sw, role, extra) {
      var attrs = { cx: x, cy: top, r: r, fill: fill, stroke: stroke || 'none', 'stroke-width': sw || 0, 'data-role': role };
      if (extra) Object.keys(extra).forEach(function (k) { attrs[k] = extra[k]; });
      node('circle', attrs);
    }
    function rectPoly(x, top, w, h, pad) {
      pad = pad || 0;
      return [[x - pad, top - pad], [x + w + pad, top - pad], [x + w + pad, top + h + pad], [x - pad, top + h + pad]];
    }
    function transformPoly(pts, m) {
      return pts.map(function (p) { return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]; });
    }
    function polysOverlap(a, b) {
      var list = [a, b];
      for (var p = 0; p < 2; p++) {
        var poly = list[p];
        for (var i = 0; i < poly.length; i++) {
          var p1 = poly[i], p2 = poly[(i + 1) % poly.length];
          var nx = -(p2[1] - p1[1]), ny = p2[0] - p1[0];
          if (nx === 0 && ny === 0) continue;
          var minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
          for (var j = 0; j < a.length; j++) { var d = a[j][0] * nx + a[j][1] * ny; if (d < minA) minA = d; if (d > maxA) maxA = d; }
          for (var k = 0; k < b.length; k++) { var e = b[k][0] * nx + b[k][1] * ny; if (e < minB) minB = e; if (e > maxB) maxB = e; }
          if (maxA < minB || maxB < minA) return false;
        }
      }
      return true;
    }
    function shapeBounds(n) {
      var a = n.attrs, b = n.bounds;
      if (!b) {
        if (n.tag === 'circle' || n.tag === 'ellipse') { var rx = a.rx || a.r, ry = a.ry || a.r, sw = (a['stroke-width'] || 0) / 2; b = { x: a.cx - rx - sw, y: a.cy - ry - sw, width: 2 * (rx + sw), height: 2 * (ry + sw) }; }
        else if (n.tag === 'rect') b = { x: a.x, y: a.y, width: a.width, height: a.height };
        else if (a.points) { var p = a.points.split(' ').map(function (s) { return s.split(',').map(Number); }), xs = p.map(function (v) { return v[0]; }), ys = p.map(function (v) { return v[1]; }); b = { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys), width: Math.max.apply(null, xs) - Math.min.apply(null, xs), height: Math.max.apply(null, ys) - Math.min.apply(null, ys) }; }
        else b = { x: 0, y: 0, width: 0, height: 0 };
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
    function fittedInCircle(value, family, weight, size, radius, maxHeight) {
      var safe = radius * .86;
      var m = ink(value, family, weight, size);
      for (var j = 0; j < 10; j++) {
        var corner = Math.hypot(m.width / 2, m.height / 2);
        var k = Math.min(1, safe / Math.max(.001, corner), maxHeight / Math.max(.001, m.height), (safe * 1.92) / Math.max(.001, m.width));
        if (k >= .9999) break;
        m = ink(value, family, weight, m.size * Math.max(.1, k) * .995);
      }
      return m;
    }
    function rotateAround45(cx, cy) {
      return [Q, dir * Q, -dir * Q, Q, cx - Q * cx + dir * Q * cy, cy - dir * Q * cx - Q * cy];
    }
    function text(value, left, top, m, family, weight, fill, role, matrix) {
      if (!value) return;
      node('text', { x: left + m.abl, y: top + m.ascent, fill: fill, 'font-family': family, 'font-weight': weight, 'font-size': m.size, 'data-role': role }, value, { x: left, y: top, width: m.width, height: m.height, maxWidth: m.width }, matrix);
    }
    function outlined(asset, fill, role, matrix, label) {
      var n = node('path', { d: asset.d, fill: fill, 'fill-rule': 'nonzero', 'data-role': role, 'aria-label': label }, undefined, asset.bounds, matrix); n.label = label;
      return n;
    }
    function numeral(value, x, top, scale, collection, role, fill, fontSize, maxWidth, maxHeight, circleRadius) {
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
      var family = /^[A-Za-z0-9]+$/.test(value) ? Core.FONT_NUM : Core.FONT_ZH;
      var m = circleRadius
        ? fittedInCircle(value, family, 400, fontSize, circleRadius, maxHeight)
        : fitted(value, family, 400, fontSize, maxWidth, maxHeight);
      text(value, x - m.width / 2, top - m.height / 2, m, family, 400, fill, role);
    }
    function caption(s, x, isCurrent, paint, opts) {
      var barY = opts ? opts.barY : y;
      var uScale = opts ? opts.unit : textUnit;
      var uPitch = opts ? opts.pitch : pitch;
      var topLimit = opts && opts.topLimit !== undefined ? opts.topLimit : 2 * u;
      var inlineTransfers = opts && opts.inlineTransfers && opts.inlineTransfers.length ? opts.inlineTransfers : null;
      var dryRun = !!(opts && opts.dryRun);
      var quadPad = (opts && opts.quadPad) || 0;
      var sample = Ref.stations.find(function (item) { return item.zh === s.zh; }), model = sample && (isCurrent ? sample.current : sample.normal);
      var normalOriginX = x - dir * 1.414605 * uScale;
      var normalOriginY = barY - (geo.hasBranches ? 72 : 75.603) * uScale;
      var originX = isCurrent ? x - dir * 12 * uScale : normalOriginX;
      var originY = isCurrent ? barY - 76 * uScale : normalOriginY;
      var offsets = isCurrent ? [[0, 0], [-dir * 29, 29]] : [[0, 0], [-dir * 25, 24.656]];
      var outDir = -dir;

      // 相邻两站 45° 斜线间的法向通道总宽为 Q * uPitch ≈ 0.707 * uPitch。
      // 当密集线路的名义双语厚度超过安全阈值（含站间净空）时，统一按通道宽度收紧字高并让英文紧随中文，避免相邻站名重叠。
      var nominalBandSpan = (isCurrent ? 54.8 : 47.9) * uScale;
      var maxSafeBand = (isCurrent ? .58 : .54) * uPitch;
      var denseScale = Math.min(1, maxSafeBand / Math.max(.001, nominalBandSpan));
      var denseCaption = denseScale < .999;
      if (denseCaption && isCurrent) {
        // 密集线路下，本站仅沿 45° 斜线向外推开避让大圆，法向中心与左右普通站保持一致，防止压住相邻普通站。
        var pushAlong = 22 * uScale;
        originX = normalOriginX - dir * Q * pushAlong;
        originY = normalOriginY - Q * pushAlong;
      }

      var rInline = 0, gapText = 0, gapCircles = 0, maxNameSpanForInline = Infinity;
      if (inlineTransfers) {
        var nT = inlineTransfers.length;
        var padInline = 4 * u;
        var estLy = s.en ? (isCurrent ? 27 : 23) * uScale : (isCurrent ? 17 : 15) * uScale;
        var cx0 = originX - dir * Q * estLy, cy0 = originY + Q * estLy;
        rInline = Math.min((nT <= 2 ? 14.5 : 12) * uScale, uPitch * .24);
        gapText = Math.max(4 * u, rInline * .45);
        gapCircles = Math.max(3 * u, rInline * .28);
        var availTopD = (cy0 - padInline - rInline) / Q;
        var availEdgeD = (dir === 1 ? cx0 - padInline - rInline : W - padInline - rInline - cx0) / Q;
        var maxCenterD0 = Math.max(12 * u, Math.min(availTopD, availEdgeD));
        var inlineTail = gapText + rInline + (nT - 1) * (2 * rInline + gapCircles);
        if (inlineTail > maxCenterD0 * .45) {
          var shrinkT = Math.max(.35, (maxCenterD0 * .45) / Math.max(.001, inlineTail));
          rInline *= shrinkT;
          gapText *= shrinkT;
          gapCircles *= shrinkT;
          availTopD = (cy0 - padInline - rInline) / Q;
          availEdgeD = (dir === 1 ? cx0 - padInline - rInline : W - padInline - rInline - cx0) / Q;
          maxCenterD0 = Math.max(12 * u, Math.min(availTopD, availEdgeD));
          inlineTail = gapText + rInline + (nT - 1) * (2 * rInline + gapCircles);
        }
        maxNameSpanForInline = Math.max(8 * u, maxCenterD0 - inlineTail);
      }

      var nameOuterSpan = 0, minLocalY = Infinity, maxLocalY = -Infinity;
      var quads = [];

      if (denseCaption) {
        var weightD = isCurrent ? 600 : 400;
        var zoomD = Math.min(state.fontScale, 1);
        var bxZh = 1.6 * uScale, bxEn = .7 * uScale;
        var nomZhH = (isCurrent ? 32 : 28) * uScale * denseScale;
        var nomEnH = (isCurrent ? 16 : 14) * uScale * denseScale;
        var pairGapD = (isCurrent ? 4.8 : 4.2) * uScale * denseScale;
        var maxH_zh = Math.min(nomZhH, uPitch * (isCurrent ? .34 : .32));
        var maxH_en = Math.min(nomEnH, uPitch * (isCurrent ? .17 : .16));
        var bandCenterLy = 21 * uScale;
        var totalMaxBand = maxH_zh + pairGapD + maxH_en;
        var edgeClearD = dir === -1 ? W - originX - 2 * u : originX - 2 * u;
        var rawMaxW_zh = Math.min((originY - topLimit) * Math.SQRT2 + (bandCenterLy - totalMaxBand / 2 - bxZh), edgeClearD * Math.SQRT2 - (bandCenterLy + totalMaxBand / 2 + bxZh));
        var rawMaxW_en = Math.min((originY - topLimit) * Math.SQRT2 + (bandCenterLy - bxEn), edgeClearD * Math.SQRT2 - (bandCenterLy + totalMaxBand / 2 + bxEn));
        var maxW_zh = Math.max(.1, Math.min(rawMaxW_zh, Number.isFinite(maxNameSpanForInline) ? (maxNameSpanForInline - bxZh) : Infinity));
        var maxW_en = Math.max(.1, Math.min(rawMaxW_en, Number.isFinite(maxNameSpanForInline) ? (maxNameSpanForInline - bxEn) : Infinity));

        var mZh = s.zh ? fitted(s.zh, Core.FONT_ZH, weightD, nomZhH * zoomD, maxW_zh, maxH_zh) : null;
        var mEn = s.en ? fitted(s.en, Core.FONT_EN, weightD, nomEnH * zoomD, maxW_en, maxH_en) : null;
        var actualPairH = (mZh ? mZh.height : 0) + (mZh && mEn ? pairGapD : 0) + (mEn ? mEn.height : 0);
        // 中文按名义双语槽顶对齐，避免单站英文长短导致相邻普通站中文上下错位。
        var zhTopD = bandCenterLy - (s.en ? totalMaxBand : (mZh ? mZh.height : 0)) / 2;
        var matD = [Q, dir * Q, -dir * Q, Q, originX, originY];
        if (mZh) {
          var zhLeftD = dir === -1 ? bxZh : -bxZh - mZh.width;
          quads.push(transformPoly(rectPoly(zhLeftD, zhTopD, mZh.width, mZh.height, quadPad), matD));
          nameOuterSpan = Math.max(nameOuterSpan, bxZh + mZh.width);
          minLocalY = Math.min(minLocalY, zhTopD);
          maxLocalY = Math.max(maxLocalY, zhTopD + mZh.height);
          if (!dryRun) text(s.zh, zhLeftD, zhTopD, mZh, Core.FONT_ZH, weightD, paint, 'name-zh', matD);
        }
        if (mEn) {
          var enTopD = mZh ? (zhTopD + mZh.height + pairGapD) : (bandCenterLy - mEn.height / 2);
          var enLeftD = dir === -1 ? bxEn : -bxEn - mEn.width;
          quads.push(transformPoly(rectPoly(enLeftD, enTopD, mEn.width, mEn.height, quadPad), matD));
          nameOuterSpan = Math.max(nameOuterSpan, bxEn + mEn.width);
          minLocalY = Math.min(minLocalY, enTopD);
          maxLocalY = Math.max(maxLocalY, enTopD + mEn.height);
          if (!dryRun) text(s.en, enLeftD, enTopD, mEn, Core.FONT_EN, weightD, paint, 'name-en', matD);
        }
        if (actualPairH === 0) { minLocalY = bandCenterLy; maxLocalY = bandCenterLy; }
      } else ['zh', 'en'].forEach(function (lang, i) {
        var value = s[lang]; if (!value) return;
        var ox = originX + offsets[i][0] * uScale, oy = originY + offsets[i][1] * uScale;
        var weight = isCurrent ? 600 : 400, nominal = (lang === 'zh' ? (isCurrent ? 32 : 28) : (isCurrent ? 16 : 14)) * uScale;
        var asset = model && model[lang], match = asset && (lang === 'zh' || s.en === sample.en);
        var bx = asset ? asset.bounds.x : (lang === 'zh' ? 1.6 : .7), by = asset ? asset.bounds.y : (lang === 'zh' ? 5.05 : 3.725);
        var bottom = asset ? asset.bounds.y + asset.bounds.height : (lang === 'zh' ? (isCurrent ? 35.53 : 31.071) : (isCurrent ? 17.305 : 15.868));
        var edgeClearance = dir === -1 ? W - ox - 2 * u : ox - 2 * u;
        var rawMaxWidth = Math.min((oy - topLimit) * Math.SQRT2 + (by - bx) * uScale, edgeClearance * Math.SQRT2 - (bottom + bx) * uScale);
        var localOffX = i === 0 ? 0 : dir * Q * (offsets[1][1] - Math.abs(offsets[1][0])) * uScale;
        var localOffY = i === 0 ? 0 : Q * (Math.abs(offsets[1][0]) + offsets[1][1]) * uScale;
        var inlineLimit = Number.isFinite(maxNameSpanForInline) ? (maxNameSpanForInline - bx * uScale - Math.max(0, outDir * localOffX)) : Infinity;
        var maxWidth = Math.max(.1, Math.min(rawMaxWidth, inlineLimit));
        var pitchHeightRatio = geo.hasBranches ? (lang === 'zh' ? .38 : .22) : .28;
        var maxHeight = Math.min((lang === 'zh' ? 32 : 16) * uScale, uPitch * pitchHeightRatio);
        var zoom = Math.min(state.fontScale, 1);

        if (match) {
          zoom = Math.min(zoom, maxWidth / asset.bounds.width / uScale, maxHeight / asset.bounds.height / uScale);
          var scale = Math.max(.0001, zoom * uScale), dy = bottom * uScale - bottom * scale, dx = bx * uScale - bx * scale;
          var span = dir === 1 ? (2 * asset.bounds.x + asset.bounds.width) * scale : 0;
          var tx = ox - dir * Q * (dx + dy) - Q * span;
          var ty = oy + Q * (-dx + dy) - Q * span;
          var mat = [Q * scale, dir * Q * scale, -dir * Q * scale, Q * scale, tx, ty];
          var bnd = asset.bounds;
          quads.push(transformPoly(rectPoly(bnd.x, bnd.y, bnd.width, bnd.height, quadPad / Math.max(.001, scale)), mat));
          nameOuterSpan = Math.max(nameOuterSpan, (bx * uScale + bnd.width * scale) + outDir * localOffX);
          minLocalY = Math.min(minLocalY, localOffY + bottom * uScale - bnd.height * scale);
          maxLocalY = Math.max(maxLocalY, localOffY + bottom * uScale);
          if (!dryRun) {
            var label = outlined(asset, paint, 'name-' + lang, mat, value);
            if (isCurrent) label.attrs['font-weight'] = weight;
            if (isCurrent && lang === 'en') {
              label.attrs.stroke = paint; label.attrs['stroke-width'] = .55; label.attrs['stroke-linejoin'] = 'round';
              label.bounds = { x: asset.bounds.x - .275, y: asset.bounds.y - .275, width: asset.bounds.width + .55, height: asset.bounds.height + .55 };
            }
          }
        } else {
          var m = fitted(value, lang === 'zh' ? Core.FONT_ZH : Core.FONT_EN, weight, nominal * zoom, maxWidth, maxHeight);
          var localLeft = dir === -1 ? bx * uScale : -bx * uScale - m.width;
          var localTop = bottom * uScale - m.height;
          var matT = [Q, dir * Q, -dir * Q, Q, ox, oy];
          quads.push(transformPoly(rectPoly(localLeft, localTop, m.width, m.height, quadPad), matT));
          nameOuterSpan = Math.max(nameOuterSpan, (bx * uScale + m.width) + outDir * localOffX);
          minLocalY = Math.min(minLocalY, localOffY + localTop);
          maxLocalY = Math.max(maxLocalY, localOffY + bottom * uScale);
          if (!dryRun) {
            text(value, localLeft, localTop, m, lang === 'zh' ? Core.FONT_ZH : Core.FONT_EN, weight, paint, 'name-' + lang, matT);
          }
        }
      });

      // 当主线换乘与下方支线冲突时，在站名 45° 倾斜外侧端（右行左上角 / 左行右上角）直接排布换乘圆标，不画球棍和「换乘 Transfer」。
      if (inlineTransfers && !dryRun) {
        var lyCenter = Number.isFinite(minLocalY) ? (minLocalY + maxLocalY) / 2 : 20 * uScale;
        var padBound = 4 * u;
        var cxBase = originX - dir * Q * lyCenter, cyBase = originY + Q * lyCenter;
        var maxCenterD = Math.min(
          (cyBase - padBound - rInline) / Q,
          (dir === 1 ? cxBase - padBound - rInline : W - padBound - rInline - cxBase) / Q
        );
        var stepD = 2 * rInline + gapCircles;
        var startD = nameOuterSpan + gapText + rInline;
        var lastD = startD + (inlineTransfers.length - 1) * stepD;
        if (lastD > maxCenterD) {
          startD = Math.max(rInline, maxCenterD - (inlineTransfers.length - 1) * stepD);
        }
        inlineTransfers.forEach(function (t, idx) {
          var dPos = startD + idx * stepD;
          var cx = cxBase - dir * Q * dPos;
          var cy = cyBase - Q * dPos;
          if (t.type === 'text') {
            var zhInline = t.nameZh.trim();
            circle(cx, cy, rInline, t.color, null, 0, 'transfer-text-badge', { 'data-transfer-placement': 'inline' });
            var fg = Core.contrastTextColor(t.color);
            var tm = Core.circleTextMetrics(zhInline, '', measure, cx, cy, rInline);
            // 单字文字线路（如「环」）保持水平正立，双字沿 45° 斜向展示。
            var tiltInline = Array.from(zhInline).length > 1 ? rotateAround45(cx, cy) : null;
            if (tm.zh) text(zhInline, tm.zh.x, tm.zh.y, tm.zh, Core.FONT_ZH, 400, fg, 'transfer-text-zh', tiltInline);
            return;
          }
          circle(cx, cy, rInline, t.color, null, 0, 'transfer-circle', { 'data-transfer-placement': 'inline' });
          numeral(t.number, cx, cy, rInline / 25, Ref.numbers.transfer, 'transfer-number', Core.contrastTextColor(t.color), rInline * 1.28, rInline * 1.6, rInline * 1.28, rInline);
        });
      }

      return quads;
    }

    function computeTransferLayout(s, connector, opts) {
      var barY = opts ? opts.barY : y;
      var localBarH = opts ? opts.barH : barH;
      var isBranch = !!(opts && opts.isBranch);
      var countT = s.transfers.length;
      var scale = connector.scale;
      var start = connector.left;
      var pad = 4 * u;
      var xStart = start + 12 * scale;
      var baseCircleScale = isBranch
        ? textUnit * .82
        : (geo.hasBranches ? Math.max(scale, textUnit * .85) : scale);
      var circleScale = baseCircleScale;
      var stepRatio = 1.6;
      var dropPx;

      if (isBranch) {
        var availBelow = Math.max(12 * u, H - (barY + localBarH) - pad * 1.6);
        var stemFactor = countT === 1 ? .55 : .42;
        var totalFactor = 2 + stemFactor + (countT - 1) * stepRatio;
        var maxRadiusY = availBelow / totalFactor;
        var availX = dir === -1 ? (xStart - pad - localBarH) : (W - pad - xStart - localBarH);
        var maxRadiusX = availX > 0 ? availX / totalFactor : maxRadiusY;
        circleScale = Math.max(.0001, Math.min(baseCircleScale, maxRadiusY / 25, maxRadiusX / 25));
        dropPx = localBarH + (1 + stemFactor) * (25 * circleScale);
      } else if (countT <= 2) {
        dropPx = geo.hasBranches ? Math.max(localBarH + 34 * u, 82 * scale) : 86 * scale;
        var maxR = 25 * circleScale;
        var step2 = 40 * circleScale;
        var lastY = barY + dropPx + (countT - 1) * step2 + maxR;
        var lastXDist = dropPx + (countT - 1) * step2 + maxR;
        var availEdgeX = dir === -1 ? (xStart - pad) : (W - pad - xStart);
        var overflowY = lastY > H - pad;
        var overflowX = countT > 1 && lastXDist > availEdgeX;
        if (overflowY || overflowX) {
          var spanBase = Math.max(.001, dropPx - localBarH * .6 + (countT - 1) * step2 + maxR);
          var shrinkY = overflowY ? (H - pad - barY - localBarH * .6) / spanBase : 1;
          var shrinkX = overflowX ? (availEdgeX - localBarH * .6) / spanBase : 1;
          var shrink = Math.max(.2, Math.min(shrinkY, shrinkX));
          circleScale *= shrink;
          dropPx = localBarH * .6 + (dropPx - localBarH * .6) * shrink;
        }
      } else {
        // 3–4 条换乘沿 45° 斜棍与站名共线排布，按可用垂直与水平净空自适配圆半径。
        var availY3 = Math.max(12 * u, H - pad - (barY + localBarH));
        var stemFactor3 = .62;
        var totalFactor3 = 2 + stemFactor3 + (countT - 1) * stepRatio;
        var maxR3Y = availY3 / totalFactor3;
        var availX3 = dir === -1 ? (xStart - pad - localBarH) : (W - pad - xStart - localBarH);
        var maxR3X = availX3 > 0 ? availX3 / totalFactor3 : maxR3Y;
        circleScale = Math.max(.0001, Math.min(baseCircleScale, maxR3Y / 25, maxR3X / 25));
        dropPx = localBarH + (1 + stemFactor3) * (25 * circleScale);
      }

      var r = 25 * circleScale;
      var step = 40 * circleScale;
      var primary = { x: xStart + dir * dropPx, y: barY + dropPx };
      var centers = s.transfers.map(function (_, i) {
        return { x: primary.x + dir * i * step, y: primary.y + i * step };
      });
      var clearanceHeight = (localBarH / scale + 0.5) / Q;
      var stickHeight = Math.max(clearanceHeight, (dropPx - r * .25) / (Q * scale));
      return {
        scale: scale, start: start, barY: barY, localBarH: localBarH, isBranch: isBranch, countT: countT,
        circleScale: circleScale, r: r, dropPx: dropPx, primary: primary, centers: centers,
        clearanceHeight: clearanceHeight, stickHeight: stickHeight,
      };
    }

    function transfers(s, connector, opts) {
      if (!s.transfers.length) return;
      var tl = computeTransferLayout(s, connector, opts);
      var scale = tl.scale, start = tl.start, barY = tl.barY, circleScale = tl.circleScale, r = tl.r, primary = tl.primary;

      function skew(left, width, height, fill, role) {
        var dx = dir * height * Q * scale, dy = height * Q * scale;
        polygon([[left, barY], [left + width * scale, barY], [left + width * scale + dx, barY + dy], [left + dx, barY + dy]], fill, role);
      }
      skew(start, 24, tl.clearanceHeight, state.background, 'transfer-clearance');
      skew(start + 2 * scale, 20, tl.stickHeight, s.transfers[0].color, 'transfer-branch');

      s.transfers.forEach(function (t, i) {
        var cx = tl.centers[i].x, cy = tl.centers[i].y;
        if (t.type === 'text') {
          var zhLabel = t.nameZh.trim();
          circle(cx, cy, r, t.color, null, 0, 'transfer-text-badge');
          var fg = Core.contrastTextColor(t.color);
          var tm = Core.circleTextMetrics(zhLabel, '', measure, cx, cy, r);
          // 单字文字线路（如「环」）保持水平正立，双字沿 45° 斜向展示。
          var tilt = Array.from(zhLabel).length > 1 ? rotateAround45(cx, cy) : null;
          if (tm.zh) text(zhLabel, tm.zh.x, tm.zh.y, tm.zh, Core.FONT_ZH, 400, fg, 'transfer-text-zh', tilt);
          return;
        }
        circle(cx, cy, r, t.color, null, 0, 'transfer-circle');
        numeral(t.number, cx, cy, circleScale, Ref.numbers.transfer, 'transfer-number', Core.contrastTextColor(t.color), 32 * circleScale, 40 * circleScale, 32 * circleScale, r);
      });

      // 仅单条主线换乘绘制 45°「换乘 / Transfer」字样；多换乘与支线换乘省略以保证圆标清晰且不越界。
      if (tl.countT !== 1 || tl.isBranch) return;
      [['zh', -70, 37.284], ['en', -61.999, 63.284]].forEach(function (p) {
        var asset = Ref.transfer[p[0]], span = 2 * asset.bounds.x + asset.bounds.width;
        var dx = dir === -1 ? p[1] : -p[1] - Q * span;
        var dy = dir === -1 ? p[2] : p[2] - Q * span;
        var ox = primary.x + dx * circleScale, oy = primary.y + dy * circleScale;
        outlined(asset, '#000000', 'transfer-caption', [Q * circleScale, dir * Q * circleScale, -dir * Q * circleScale, Q * circleScale, ox, oy], p[0] === 'zh' ? '换乘' : 'Transfer');
      });
    }

    function drawCurrentBadge(s, cx, cy, uScale, radius, strokeW, badgeFill) {
      var fillColor = badgeFill || state.color;
      var fg = Core.contrastTextColor(fillColor);
      circle(cx, cy, 40 * uScale, fillColor, null, 0, 'badge-fill');
      circle(cx, cy, radius, 'none', state.background, strokeW, 'current-badge');
      polygon([[cx - 37 * uScale, cy + 1.100937 * uScale], [cx + 37 * uScale, cy + 1.100937 * uScale], [cx + 37 * uScale, cy + 3.100937 * uScale], [cx - 37 * uScale, cy + 3.100937 * uScale]], fg, 'badge-divider');
      if (!/^\d+$/.test(state.line)) {
        var bm = Core.badgeTextMetrics(state.line, measure, cx, cy, 40 * uScale);
        text(state.line, bm.x, bm.y, bm, Core.FONT_ZH, 400, fg, 'badge-line');
      }
      else if (state.line === '2') numeral(state.line, cx, cy, uScale, Ref.numbers.badge, 'badge-line', fg, 44 * uScale, 64 * uScale, 32 * uScale);
      else numeral(state.line, cx, cy - 17.518 * uScale, uScale, {}, 'badge-line', fg, 44 * uScale, 64 * uScale, 32 * uScale);
      if (s.code === '06') numeral(s.code, cx, cy, uScale, Ref.numbers.badge, 'badge-code', fg, 36 * uScale, 64 * uScale, 26 * uScale);
      else numeral(s.code, cx, cy + 20.536 * uScale, uScale, {}, 'badge-code', fg, 36 * uScale, 64 * uScale, 26 * uScale);
    }

    function drawStationMarker(s, x, barY, uScale, active, activeColor) {
      var cy = barY - (geo.hasBranches ? 29.5 : 31.118073) * uScale;
      var strokeColor = active ? (activeColor || state.color) : mutedNumber;
      if (s.unopened) {
        circle(x, cy, 22.6 * uScale, mutedName, null, 0, 'station-unopened');
      } else {
        node('ellipse', { cx: x, cy: cy, rx: 21.585743 * uScale, ry: 21 * uScale, r: 21.585743 * uScale, fill: state.background, stroke: strokeColor, 'stroke-width': 2 * uScale, 'data-role': 'station-number' });
        numeral(s.code, x, cy, uScale, Ref.numbers.station, 'station-code', strokeColor, 24 * uScale, 34 * uScale, 22 * uScale);
      }
    }

    var currentBLayout = currentBranchInfo ? geo.branches[currentBranchInfo.branchIndex] : null;
    var enteringMainFromBranch = !!(currentBLayout && dir === -currentBLayout.travelDir);
    var mainActiveStartIdx = currentMainIdx >= 0 ? currentMainIdx : (enteringMainFromBranch ? currentBLayout.junctionIndex : -1);

    function mainStationActive(i) {
      if (mainActiveStartIdx < 0) return false;
      return (i - mainActiveStartIdx) * dir >= 0;
    }

    function branchModeFor(bLayout) {
      var forwardBranch = dir === bLayout.travelDir;
      if (currentMainIdx >= 0) {
        return (forwardBranch && (bLayout.junctionIndex - currentMainIdx) * dir >= 0) ? 'full' : 'none';
      }
      if (currentBLayout === bLayout) {
        return forwardBranch ? 'partial-outward' : 'partial-inward';
      }
      if (enteringMainFromBranch) {
        return (forwardBranch && (bLayout.junctionIndex - currentBLayout.junctionIndex) * dir >= 0) ? 'full' : 'none';
      }
      return 'none';
    }

    // 构建支线路径：斜臂始终与列车行驶方向一致，折角外侧采用平滑圆弧圆角（A），内侧保持干脆锐/钝直折角。
    function branchFullPath(bLayout, slantedEnd) {
      var side = bLayout.side, by = bLayout.y, h = bLayout.barH;
      var topY = y + h;
      var outerTip = bLayout.outerTipX;
      var topOuter = bLayout.topOuterX, topInner = bLayout.topInnerX;
      var elbowTop = bLayout.elbowX, elbowBot = bLayout.elbowBotX;
      var d;
      if (bLayout.isFoldBack) {
        var rFold = Math.max(1, Math.min(h * .58, Math.abs(outerTip - elbowBot) * .35 / (Math.SQRT2 + 1), (by - topY) * .45 / (Q * (Math.SQRT2 + 1))));
        var tFold = rFold * (Math.SQRT2 + 1);
        var fp1x = elbowBot - dir * tFold * Q, fp1y = by + h - tFold * Q;
        var fp2x = elbowBot - dir * tFold, fp2y = by + h;
        if (dir === 1) {
          // 端头斜切角度始终跟随行车方向（dir=+1 为 \，即底缘比顶缘靠右 barH）。
          var tipBotF = slantedEnd ? outerTip + h : outerTip;
          d = 'M ' + topInner + ' ' + topY
            + ' L ' + topOuter + ' ' + topY
            + ' L ' + fp1x + ' ' + fp1y
            + ' A ' + rFold + ' ' + rFold + ' 0 0 1 ' + fp2x + ' ' + fp2y
            + ' L ' + tipBotF + ' ' + (by + h)
            + ' L ' + outerTip + ' ' + by
            + ' L ' + elbowTop + ' ' + by + ' Z';
        } else {
          // 端头斜切角度始终跟随行车方向（dir=-1 为 /，即底缘比顶缘靠左 barH）。
          var tipBotFR = slantedEnd ? outerTip - h : outerTip;
          d = 'M ' + topOuter + ' ' + topY
            + ' L ' + topInner + ' ' + topY
            + ' L ' + elbowTop + ' ' + by
            + ' L ' + outerTip + ' ' + by
            + ' L ' + tipBotFR + ' ' + (by + h)
            + ' L ' + fp2x + ' ' + fp2y
            + ' A ' + rFold + ' ' + rFold + ' 0 0 1 ' + fp1x + ' ' + fp1y + ' Z';
        }
      } else {
        var maxFillet = Math.max(1, Math.min(h * .72, Math.abs(outerTip - elbowBot) * .45, (by - topY) * .45));
        var R = maxFillet / (Math.SQRT2 - 1);
        var p1x = elbowBot - side * maxFillet * Q, p1y = by + h - maxFillet * Q;
        var p2x = elbowBot + side * maxFillet, p2y = by + h;
        if (side === -1) {
          var tipTop = slantedEnd ? outerTip + h : outerTip;
          // 外侧折角：由 (p1x,p1y) 顺时针 (sweep=1) 圆弧转入底部水平边 (p2x,p2y)
          d = 'M ' + topOuter + ' ' + topY
            + ' L ' + topInner + ' ' + topY
            + ' L ' + p1x + ' ' + p1y
            + ' A ' + R + ' ' + R + ' 0 0 1 ' + p2x + ' ' + p2y
            + ' L ' + outerTip + ' ' + (by + h)
            + ' L ' + tipTop + ' ' + by
            + ' L ' + elbowTop + ' ' + by + ' Z';
        } else {
          var tipTopR = slantedEnd ? outerTip - h : outerTip;
          // 外侧折角：由底部水平边 (p2x,p2y) 顺时针 (sweep=1) 圆弧转入斜臂 (p1x,p1y)
          d = 'M ' + topInner + ' ' + topY
            + ' L ' + topOuter + ' ' + topY
            + ' L ' + elbowTop + ' ' + by
            + ' L ' + tipTopR + ' ' + by
            + ' L ' + outerTip + ' ' + (by + h)
            + ' L ' + p2x + ' ' + p2y
            + ' A ' + R + ' ' + R + ' 0 0 1 ' + p1x + ' ' + p1y + ' Z';
        }
      }
      var minX = Math.min(topOuter, topInner, elbowTop, elbowBot, outerTip);
      var maxX = Math.max(topOuter, topInner, elbowTop, elbowBot, outerTip);
      return { d: d, bounds: { x: minX, y: topY, width: maxX - minX, height: by + h - topY } };
    }

    function branchPartialInwardPath(bLayout, bPts) {
      var side = bLayout.side, by = bLayout.y, h = bLayout.barH;
      var topY = y + h;
      var elbowBot = bLayout.elbowBotX;
      var d;
      if (bLayout.isFoldBack) {
        var rFold = Math.max(1, Math.min(h * .58, Math.abs(bPts[bPts.length - 1][0] - elbowBot) * .35 / (Math.SQRT2 + 1), (by - topY) * .45 / (Q * (Math.SQRT2 + 1))));
        var tFold = rFold * (Math.SQRT2 + 1);
        var fp1x = elbowBot - dir * tFold * Q, fp1y = by + h - tFold * Q;
        var fp2x = elbowBot - dir * tFold, fp2y = by + h;
        if (dir === 1) {
          d = 'M ' + bPts[0][0] + ' ' + bPts[0][1]
            + ' L ' + bLayout.elbowX + ' ' + by
            + ' L ' + bLayout.topInnerX + ' ' + topY
            + ' L ' + bLayout.topOuterX + ' ' + topY
            + ' L ' + fp1x + ' ' + fp1y
            + ' A ' + rFold + ' ' + rFold + ' 0 0 1 ' + fp2x + ' ' + fp2y;
          for (var fi = bPts.length - 1; fi >= 1; fi--) d += ' L ' + bPts[fi][0] + ' ' + bPts[fi][1];
          d += ' Z';
        } else {
          d = 'M ' + bLayout.topOuterX + ' ' + topY
            + ' L ' + bLayout.topInnerX + ' ' + topY
            + ' L ' + bLayout.elbowX + ' ' + by;
          for (var fj = 0; fj < bPts.length; fj++) d += ' L ' + bPts[fj][0] + ' ' + bPts[fj][1];
          d += ' L ' + fp2x + ' ' + fp2y
            + ' A ' + rFold + ' ' + rFold + ' 0 0 1 ' + fp1x + ' ' + fp1y + ' Z';
        }
      } else {
        var maxFillet = Math.max(1, Math.min(h * .72, Math.abs(bPts[bPts.length - 1][0] - elbowBot) * .45, (by - topY) * .45));
        var R = maxFillet / (Math.SQRT2 - 1);
        var p1x = elbowBot - side * maxFillet * Q, p1y = by + h - maxFillet * Q;
        var p2x = elbowBot + side * maxFillet, p2y = by + h;
        if (side === -1) {
          d = 'M ' + bPts[0][0] + ' ' + bPts[0][1]
            + ' L ' + bLayout.elbowX + ' ' + by
            + ' L ' + bLayout.topOuterX + ' ' + topY
            + ' L ' + bLayout.topInnerX + ' ' + topY
            + ' L ' + p1x + ' ' + p1y
            + ' A ' + R + ' ' + R + ' 0 0 1 ' + p2x + ' ' + p2y;
          for (var i = bPts.length - 1; i >= 1; i--) d += ' L ' + bPts[i][0] + ' ' + bPts[i][1];
          d += ' Z';
        } else {
          d = 'M ' + bLayout.topInnerX + ' ' + topY
            + ' L ' + bLayout.topOuterX + ' ' + topY
            + ' L ' + bLayout.elbowX + ' ' + by;
          for (var j = 0; j < bPts.length; j++) d += ' L ' + bPts[j][0] + ' ' + bPts[j][1];
          d += ' L ' + p2x + ' ' + p2y
            + ' A ' + R + ' ' + R + ' 0 0 1 ' + p1x + ' ' + p1y + ' Z';
        }
      }
      var minX = Math.min(bLayout.topOuterX, bLayout.topInnerX, bLayout.elbowX, elbowBot, bPts[0][0]);
      var maxX = Math.max(bLayout.topOuterX, bLayout.topInnerX, bLayout.elbowX, elbowBot, bPts[0][0]);
      return { d: d, bounds: { x: minX, y: topY, width: maxX - minX, height: by + h - topY } };
    }

    // 计算下方球棍换乘的几何多边形（与 transfers 共用同一份布局坐标，用于支线冲突检测）
    function transferFootprint(s, connector, opts) {
      if (!s.transfers.length) return [];
      var tl = computeTransferLayout(s, connector, opts);
      var scale = tl.scale, start = tl.start, barY = tl.barY, localBarH = tl.localBarH, circleScale = tl.circleScale, r = tl.r, primary = tl.primary;
      var stickDx = dir * tl.stickHeight * Q * scale, stickDy = tl.stickHeight * Q * scale;
      // 球棍仅检查伸出主线底缘以下的部分，避免在主线横带自身内部误判
      var barCrossShift = dir * localBarH;
      var stickTopLeft = start + 2 * scale + barCrossShift;
      var stickTopRight = start + 22 * scale + barCrossShift;
      var polys = [[
        [stickTopLeft, barY + localBarH],
        [stickTopRight, barY + localBarH],
        [start + 22 * scale + stickDx, barY + stickDy],
        [start + 2 * scale + stickDx, barY + stickDy],
      ]];
      tl.centers.forEach(function (center) {
        polys.push(rectPoly(center.x - r, center.y - r, 2 * r, 2 * r, 2 * u));
      });
      if (tl.countT === 1) {
        [['zh', -70, 37.284], ['en', -61.999, 63.284]].forEach(function (p) {
          var asset = Ref.transfer[p[0]], span = 2 * asset.bounds.x + asset.bounds.width;
          var dx = dir === -1 ? p[1] : -p[1] - Q * span;
          var dy = dir === -1 ? p[2] : p[2] - Q * span;
          var m = [Q * circleScale, dir * Q * circleScale, -dir * Q * circleScale, Q * circleScale, primary.x + dx * circleScale, primary.y + dy * circleScale];
          polys.push(transformPoly(rectPoly(asset.bounds.x, asset.bounds.y, asset.bounds.width, asset.bounds.height, 0), m));
        });
      }
      return polys;
    }

    // 终点引出支线时，主线端头直接以干脆的 45° 直折角衔接斜臂（上端不加圆角，避免多余突出尖角）。
    function mainTerminusBendPath(fromX, bLayout, side) {
      var h = barH;
      var topCorner = bLayout.topCornerX;
      var topOuter = bLayout.topOuterX;
      var d = side === 1
        ? 'M ' + fromX + ' ' + y
          + ' L ' + topCorner + ' ' + y
          + ' L ' + topOuter + ' ' + (y + h)
          + ' L ' + fromX + ' ' + (y + h) + ' Z'
        : 'M ' + fromX + ' ' + y
          + ' L ' + fromX + ' ' + (y + h)
          + ' L ' + topOuter + ' ' + (y + h)
          + ' L ' + topCorner + ' ' + y + ' Z';
      var minX = Math.min(fromX, topOuter, topCorner);
      var maxX = Math.max(fromX, topOuter, topCorner);
      return { d: d, bounds: { x: minX, y: y, width: maxX - minX, height: h } };
    }

    // 终点引出站本身设为本站时，染色带从支线内沿 45° 延长线（完全隐于本站大圆之后）起绘，杜绝圆标下方露出色角。
    function mainTerminusCurrentPath(bLayout, side) {
      var h = barH;
      var innerTop = bLayout.topInnerX - side * h;
      var topCorner = bLayout.topCornerX;
      var topOuter = bLayout.topOuterX;
      var topInner = bLayout.topInnerX;
      var d = side === 1
        ? 'M ' + innerTop + ' ' + y
          + ' L ' + topCorner + ' ' + y
          + ' L ' + topOuter + ' ' + (y + h)
          + ' L ' + topInner + ' ' + (y + h) + ' Z'
        : 'M ' + topCorner + ' ' + y
          + ' L ' + innerTop + ' ' + y
          + ' L ' + topInner + ' ' + (y + h)
          + ' L ' + topOuter + ' ' + (y + h) + ' Z';
      var minX = Math.min(innerTop, topCorner, topOuter, topInner);
      var maxX = Math.max(innerTop, topCorner, topOuter, topInner);
      return { d: d, bounds: { x: minX, y: y, width: maxX - minX, height: h } };
    }

    function drawBranchDiagonalBadge(bLayout, mode) {
      var b = bLayout.branch;
      if (!b.showBadge) return;
      var zh = (b.name || '').trim();
      var en = (b.nameEn || '').trim();
      if (!zh && !en) return;
      var side = bLayout.side, h = bLayout.barH, by = bLayout.y;
      var active = mode !== 'none';
      var fill = active ? (b.color || state.color) : state.muted;
      var fg = Core.contrastTextColor(fill);

      var topMidX = (bLayout.topOuterX + bLayout.topInnerX) / 2;
      var topMidY = y + h;
      var botMidX = (bLayout.elbowX + bLayout.elbowBotX) / 2;
      var botMidY = by + h / 2;
      var mx = (topMidX + botMidX) / 2;
      var my = (topMidY + botMidY) / 2;
      var diagSpan = Math.hypot(botMidX - topMidX, botMidY - topMidY);

      var badgeH = Math.max(h * 1.18, 28 * u);
      var maxBadgeW = Math.max(badgeH * 1.6, diagSpan * .82);
      var padX = badgeH * .32;
      var maxTextW = Math.max(8, maxBadgeW - padX * 2);

      var zhM = zh ? fitted(zh, Core.FONT_ZH, 500, badgeH * (en ? .42 : .56), maxTextW, badgeH * (en ? .44 : .66)) : null;
      var enM = en ? fitted(en, Core.FONT_EN, 400, badgeH * .26, maxTextW, badgeH * .28) : null;
      var gap = zhM && enM ? badgeH * .08 : 0;
      var textW = Math.max(zhM ? zhM.width : 0, enM ? enM.width : 0);
      var badgeW = Core.clamp(textW + padX * 2, badgeH * 1.6, maxBadgeW);
      var rx = badgeH * .26;
      var rot = dir === 1
        ? [Q, Q, -Q, Q, mx - Q * (mx - my), my - Q * (mx + my)]
        : [Q, -Q, Q, Q, mx - Q * (mx + my), my + Q * (mx - my)];

      node('rect', {
        x: mx - badgeW / 2,
        y: my - badgeH / 2,
        width: badgeW,
        height: badgeH,
        rx: rx,
        fill: fill,
        stroke: state.background,
        'stroke-width': Math.max(1.5 * u, 2.2 * unit),
        'data-role': 'branch-badge',
      }, undefined, { x: mx - badgeW / 2, y: my - badgeH / 2, width: badgeW, height: badgeH }, rot);

      var totalH = (zhM ? zhM.height : 0) + gap + (enM ? enM.height : 0);
      var cursorY = my - totalH / 2;
      if (zhM) {
        text(zh, mx - zhM.width / 2, cursorY, zhM, Core.FONT_ZH, 500, fg, 'branch-badge-zh', rot);
        cursorY += zhM.height + gap;
      }
      if (enM) {
        text(en, mx - enM.width / 2, cursorY, enM, Core.FONT_EN, 400, fg, 'branch-badge-en', rot);
      }
    }

    rect(0, 0, W, H, state.background, 'background');

    // 1. 绘制主线底带与活动染色带
    var leftTerminusBranch = geo.branches.find(function (b) { return (b.isTerminus && b.side === -1) || (b.isTerminusFoldBack && b.junctionIndex === 0); }) || null;
    var rightTerminusBranch = geo.branches.find(function (b) { return (b.isTerminus && b.side === 1) || (b.isTerminusFoldBack && b.junctionIndex === state.stations.length - 1); }) || null;

    var left = (dir === -1 ? 32 : 86) * u, right = W - (dir === -1 ? 86 : 32) * u;
    var grayX = (dir === -1 ? 122 : 86) * u, grayRight = W - (dir === -1 ? 86 : 122) * u;
    var mainHasActiveTip = currentMainIdx >= 0 || enteringMainFromBranch;

    if (geo.hasBranches) {
      var leftActiveExt = Math.max(barH * 2.0, 52 * unit);
      var leftFlatExt = Math.max(barH * 1.15, 34 * unit);
      var rightActiveExt = Math.max(barH * 2.0, 52 * unit);
      var rightFlatExt = Math.max(barH * 1.15, 34 * unit);
      left = leftTerminusBranch
        ? leftTerminusBranch.topOuterX
        : Math.max(8 * u, positions[0] - (mainHasActiveTip && dir === -1 ? leftActiveExt : leftFlatExt));
      right = rightTerminusBranch
        ? rightTerminusBranch.topOuterX
        : Math.min(W - 8 * u, positions[positions.length - 1] + (mainHasActiveTip && dir === 1 ? rightActiveExt : rightFlatExt));
      grayX = (!leftTerminusBranch && mainHasActiveTip && dir === -1) ? left + barH : (leftTerminusBranch ? leftTerminusBranch.topCornerX + barH * .2 : left);
      grayRight = (!rightTerminusBranch && mainHasActiveTip && dir === 1) ? right - barH : (rightTerminusBranch ? rightTerminusBranch.topCornerX - barH * .2 : right);
    }
    rect(grayX, y, Math.max(0, grayRight - grayX), barH, state.muted, 'passed-line');

    // 若主线端点为支线引出点，先用平滑圆角折入主线底带，避免多余的直角或突出尖角。
    if (leftTerminusBranch) {
      var lbGray = mainTerminusBendPath(Math.min(grayRight, positions[0]), leftTerminusBranch, -1);
      pathShape(lbGray.d, state.muted, 'passed-line-bend', lbGray.bounds);
    }
    if (rightTerminusBranch) {
      var rbGray = mainTerminusBendPath(Math.max(grayX, positions[positions.length - 1]), rightTerminusBranch, 1);
      pathShape(rbGray.d, state.muted, 'passed-line-bend', rbGray.bounds);
    }

    // 预先检测哪些主线站点的下方球棍换乘会与支线（斜臂、横带、标牌或支线站名/站标）冲突
    var mainBandLeftEst = left, mainBandRightEst = right;
    var mainInlineTransfers = state.stations.map(function () { return false; });
    if (geo.hasBranches) {
      var branchObstacles = [];
      var obsPad = 5 * u;
      var inflateX = obsPad * Math.SQRT2;
      geo.branches.forEach(function (bLayout) {
        var by = bLayout.y, h = bLayout.barH;
        if (bLayout.isFoldBack) {
          // 折返支线覆盖走廊：从支线外端水平延伸至沿行车方向 45° 斜下的外沿，防止主线球棍换乘落入支线站名间隙。
          var foldCorridor = dir === 1
            ? [
                [Math.min(bLayout.outerTipX - obsPad, bLayout.topInnerX - inflateX), y + barH],
                [bLayout.topOuterX + inflateX, y + barH],
                [bLayout.elbowBotX + inflateX, by + h + obsPad],
                [Math.min(bLayout.outerTipX - obsPad, bLayout.topInnerX - inflateX), by + h + obsPad],
              ]
            : [
                [bLayout.topOuterX - inflateX, y + barH],
                [Math.max(bLayout.outerTipX + obsPad, bLayout.topInnerX + inflateX), y + barH],
                [Math.max(bLayout.outerTipX + obsPad, bLayout.topInnerX + inflateX), by + h + obsPad],
                [bLayout.elbowBotX - inflateX, by + h + obsPad],
              ];
          branchObstacles.push(foldCorridor);
        } else {
          // 整个支线覆盖走廊（沿 45° 斜臂外沿至支线末端）：避免主线球棍换乘落入支线上方狭窄空间或压盖支线元素
          var corridorPoly = bLayout.side === 1
            ? [
                [bLayout.topInnerX - inflateX, y + barH],
                [Math.max(bLayout.topOuterX + inflateX, bLayout.outerTipX + obsPad), y + barH],
                [Math.max(bLayout.topOuterX + inflateX, bLayout.outerTipX + obsPad), by + h + obsPad],
                [bLayout.elbowBotX - inflateX, by + h + obsPad],
              ]
            : [
                [Math.min(bLayout.topOuterX - inflateX, bLayout.outerTipX - obsPad), y + barH],
                [bLayout.topInnerX + inflateX, y + barH],
                [bLayout.elbowBotX + inflateX, by + h + obsPad],
                [Math.min(bLayout.topOuterX - inflateX, bLayout.outerTipX - obsPad), by + h + obsPad],
              ];
          branchObstacles.push(corridorPoly);
        }
        // 斜臂线路牌区域
        if (bLayout.branch.showBadge && ((bLayout.branch.name || '').trim() || (bLayout.branch.nameEn || '').trim())) {
          var topMidX = (bLayout.topOuterX + bLayout.topInnerX) / 2;
          var botMidX = (bLayout.elbowX + bLayout.elbowBotX) / 2;
          var bmx = (topMidX + botMidX) / 2, bmy = (y + barH + by + h / 2) / 2;
          var dSpan = Math.hypot(botMidX - topMidX, (by + h / 2) - (y + barH));
          var bh = Math.max(h * 1.18, 28 * u), bw = Math.max(bh * 1.6, dSpan * .75);
          var brot = dir === 1
            ? [Q, Q, -Q, Q, bmx - Q * (bmx - bmy), bmy - Q * (bmx + bmy)]
            : [Q, -Q, Q, Q, bmx - Q * (bmx + bmy), bmy + Q * (bmx - bmy)];
          branchObstacles.push(transformPoly(rectPoly(bmx - bw / 2, bmy - bh / 2, bw, bh, obsPad), brot));
        }
        // 各支线站点的圆标与 45° 站名区域
        var upperBandBottom = bLayout.tier === 0 ? (y + barH) : (geo.branches[0].y + geo.branches[0].barH);
        bLayout.branch.stations.forEach(function (bs, k) {
          var bx = bLayout.positions[k];
          var isBCurr = k === bLayout.currentIndex;
          var rMark = isBCurr ? bLayout.badgeRadius : 22.6 * bLayout.textUnit;
          var cyMark = isBCurr ? bLayout.badgeY : (by - 29.5 * bLayout.textUnit);
          branchObstacles.push(rectPoly(bx - rMark, cyMark - rMark, rMark * 2, rMark * 2, obsPad));
          var underMain = bLayout.tier === 0
            ? (dir === -1 ? (bx < mainBandRightEst - 4 * u && bx + 64 * u > mainBandLeftEst) : (bx > mainBandLeftEst + 4 * u && bx - 64 * u < mainBandRightEst))
            : true;
          var bTopLim = underMain ? (upperBandBottom + 4 * u) : (y * .35);
          var nameQuads = caption(bs, isBCurr ? bLayout.badgeX : bx, isBCurr, '#000000', { barY: by, unit: bLayout.textUnit, pitch: bLayout.pitch, topLimit: bTopLim, dryRun: true, quadPad: obsPad });
          nameQuads.forEach(function (q) { branchObstacles.push(q); });
        });
      });

      state.stations.forEach(function (s, i) {
        if (!s.transfers.length) return;
        var cand = transferFootprint(s, junctionFor(anchors[i], unit), { barY: y, barH: barH });
        var hit = cand.some(function (cp) {
          return branchObstacles.some(function (ob) { return polysOverlap(cp, ob); });
        });
        mainInlineTransfers[i] = hit;
      });
    }

    if (currentMainIdx >= 0) {
      var junction = badgeX + dir * 25 * unit;
      var tangent = !state.stations[currentMainIdx].transfers.length || mainInlineTransfers[currentMainIdx];
      if (dir === -1) {
        if (leftTerminusBranch) {
          if (currentMainIdx === 0) {
            var lbTermCur = mainTerminusCurrentPath(leftTerminusBranch, -1);
            pathShape(lbTermCur.d, state.color, 'active-line-core', lbTermCur.bounds);
          } else {
            var lbStart = tangent ? geo.activeBoundary[0][0] : junction;
            var lbStop = Math.min(lbStart, positions[0]);
            if (tangent) polygon([[lbStop, y]].concat(geo.activeBoundary, [[lbStop, y + barH]]), state.color, 'active-line-core');
            else rect(lbStop, y, Math.max(0, junction - lbStop), barH, state.color, 'active-line-core');
            var lbAct = mainTerminusBendPath(lbStop, leftTerminusBranch, -1);
            pathShape(lbAct.d, state.color, 'active-line-core', lbAct.bounds);
          }
        } else {
          polygon([[left, y + barH], [left + barH, y], [left + 2 * barH, y], [left + barH, y + barH]], state.color, 'active-line');
          if (tangent) polygon([[left + barH, y]].concat(geo.activeBoundary, [[left + barH, y + barH]]), state.color, 'active-line-core');
          else rect(left + barH, y, Math.max(0, junction - left - barH), barH, state.color, 'active-line-core');
        }
      } else {
        if (rightTerminusBranch) {
          if (currentMainIdx === state.stations.length - 1) {
            var rbTermCur = mainTerminusCurrentPath(rightTerminusBranch, 1);
            pathShape(rbTermCur.d, state.color, 'active-line-core', rbTermCur.bounds);
          } else {
            var rbStart = tangent ? geo.activeBoundary[0][0] : junction;
            var rbStop = Math.max(rbStart, positions[positions.length - 1]);
            if (tangent) polygon([geo.activeBoundary[0], [rbStop, y], [rbStop, y + barH]].concat(geo.activeBoundary.slice(1).reverse()), state.color, 'active-line-core');
            else rect(junction, y, Math.max(0, rbStop - junction), barH, state.color, 'active-line-core');
            var rbAct = mainTerminusBendPath(rbStop, rightTerminusBranch, 1);
            pathShape(rbAct.d, state.color, 'active-line-core', rbAct.bounds);
          }
        } else {
          polygon([[right, y + barH], [right - barH, y], [right - 2 * barH, y], [right - barH, y + barH]], state.color, 'active-line');
          if (tangent) polygon([geo.activeBoundary[0], [right - barH, y], [right - barH, y + barH]].concat(geo.activeBoundary.slice(1).reverse()), state.color, 'active-line-core');
          else rect(junction, y, Math.max(0, right - barH - junction), barH, state.color, 'active-line-core');
        }
      }
    } else if (enteringMainFromBranch) {
      var joinTop = currentBLayout.isFoldBack
        ? (currentBLayout.topInnerX - dir * barH)
        : (currentBLayout.topOuterX - currentBLayout.side * barH);
      var joinBot = currentBLayout.isFoldBack ? currentBLayout.topInnerX : currentBLayout.topOuterX;
      if (dir === -1) {
        if (leftTerminusBranch) {
          var enterStopL = Math.min(joinTop, positions[0]);
          polygon([[enterStopL, y], [joinTop, y], [joinBot, y + barH], [enterStopL, y + barH]], state.color, 'active-line-core');
          var lbEnt = mainTerminusBendPath(enterStopL, leftTerminusBranch, -1);
          pathShape(lbEnt.d, state.color, 'active-line-core', lbEnt.bounds);
        } else {
          polygon([[left, y + barH], [left + barH, y], [left + 2 * barH, y], [left + barH, y + barH]], state.color, 'active-line');
          polygon([[left + barH, y], [joinTop, y], [joinBot, y + barH], [left + barH, y + barH]], state.color, 'active-line-core');
        }
      } else {
        if (rightTerminusBranch) {
          var enterStopR = Math.max(joinTop, positions[positions.length - 1]);
          polygon([[joinTop, y], [enterStopR, y], [enterStopR, y + barH], [joinBot, y + barH]], state.color, 'active-line-core');
          var rbEnt = mainTerminusBendPath(enterStopR, rightTerminusBranch, 1);
          pathShape(rbEnt.d, state.color, 'active-line-core', rbEnt.bounds);
        } else {
          polygon([[right, y + barH], [right - barH, y], [right - 2 * barH, y], [right - barH, y + barH]], state.color, 'active-line');
          polygon([[joinTop, y], [right - barH, y], [right - barH, y + barH], [joinBot, y + barH]], state.color, 'active-line-core');
        }
      }
    }

    // 2. 绘制各支线底带、活动染色带与斜臂线路标牌
    geo.branches.forEach(function (bLayout) {
      var mode = branchModeFor(bLayout);
      var side = bLayout.side, by = bLayout.y, h = bLayout.barH;
      var branchColor = bLayout.branch.color || state.color;
      var slantedTip = mode === 'full' || mode === 'partial-outward';
      var basePath = branchFullPath(bLayout, slantedTip);
      pathShape(basePath.d, state.muted, 'branch-passed-line', basePath.bounds);

      if (mode === 'full') {
        var fullAct = branchFullPath(bLayout, true);
        pathShape(fullAct.d, branchColor, 'branch-active-line', fullAct.bounds);
      } else if (mode === 'partial-outward') {
        var bCurr = bLayout.branch.stations[bLayout.currentIndex];
        var useTangent = !bCurr.transfers.length;
        var bJunction = bLayout.badgeX + dir * 25 * bLayout.unit;
        var outerTip = bLayout.outerTipX;
        if (side === -1) {
          var boundaryPts = useTangent ? bLayout.activeBoundary : [[bJunction, by], [bJunction, by + h]];
          var tipTopL = dir === 1 ? outerTip : outerTip + h;
          var tipBotL = dir === 1 ? outerTip + h : outerTip;
          var ptsL = [[tipTopL, by]].concat(boundaryPts, [[tipBotL, by + h]]);
          pathShape('M ' + ptsL.map(function (p) { return p.join(' '); }).join(' L ') + ' Z', branchColor, 'branch-active-line');
        } else {
          var boundaryPtsR = useTangent ? bLayout.activeBoundary : [[bJunction, by], [bJunction, by + h]];
          var tipTopR = dir === 1 ? outerTip - h : outerTip;
          var tipBotR = dir === 1 ? outerTip : outerTip - h;
          var ptsR = [boundaryPtsR[0], [tipTopR, by], [tipBotR, by + h]].concat(boundaryPtsR.slice(1).reverse());
          pathShape('M ' + ptsR.map(function (p) { return p.join(' '); }).join(' L ') + ' Z', branchColor, 'branch-active-line');
        }
      } else if (mode === 'partial-inward') {
        var bCurrIn = bLayout.branch.stations[bLayout.currentIndex];
        var useTangentIn = !bCurrIn.transfers.length;
        var bJunctionIn = bLayout.badgeX + dir * 25 * bLayout.unit;
        var bPts = useTangentIn ? bLayout.activeBoundary : [[bJunctionIn, by], [bJunctionIn, by + h]];
        var inwardAct = branchPartialInwardPath(bLayout, bPts);
        pathShape(inwardAct.d, branchColor, 'branch-active-line', inwardAct.bounds);
      }

      drawBranchDiagonalBadge(bLayout, mode);
    });

    // 3. 绘制主线站点
    state.stations.forEach(function (s, i) {
      var x = positions[i], isCurrent = i === currentMainIdx, active = mainStationActive(i), connector = junctionFor(anchors[i], unit);
      var useInline = mainInlineTransfers[i];
      begin(s);
      if (!isCurrent) {
        var nx = connector.left, notchShift = dir * 32 * Q * unit;
        polygon([[nx, y], [nx + 24 * unit, y], [nx + 24 * unit + notchShift, y + 32 * Q * unit], [nx + notchShift, y + 32 * Q * unit]], state.background, 'station-notch');
      }
      if (!useInline) transfers(s, connector, { barY: y, barH: barH, isBranch: false });
      if (isCurrent) {
        x = badgeX;
        drawCurrentBadge(s, x, geo.badgeY, textUnit, geo.badgeRadius, geo.badgeStroke, state.color);
      } else {
        drawStationMarker(s, x, y, textUnit, active, state.color);
      }
      caption(s, x, isCurrent, isCurrent ? state.color : active ? '#000000' : mutedName, {
        barY: y, unit: textUnit, pitch: pitch, topLimit: 2 * u,
        inlineTransfers: useInline ? s.transfers : null,
      });
      end();
    });

    // 4. 绘制支线站点
    var mainBandLeft = left, mainBandRight = right;
    geo.branches.forEach(function (bLayout) {
      var mode = branchModeFor(bLayout);
      var by = bLayout.y, bUnit = bLayout.unit, bTextUnit = bLayout.textUnit, bPitch = bLayout.pitch;
      var branchColor = bLayout.branch.color || state.color;
      var upperBandBottom = bLayout.tier === 0 ? (y + barH) : (geo.branches[0].y + geo.branches[0].barH);

      bLayout.branch.stations.forEach(function (s, k) {
        var x = bLayout.positions[k];
        var isCurrent = k === bLayout.currentIndex;
        var active = mode === 'full'
          || (mode === 'partial-outward' && k >= bLayout.currentIndex)
          || (mode === 'partial-inward' && k <= bLayout.currentIndex);
        var connector = junctionFor(bLayout.anchors[k], bUnit);
        // 仅当站名斜向上方区域落在主线横带正下方时受主线底缘约束；超出主线范围的站点可自然舒展不压缩字号。
        var underMainBand = bLayout.tier === 0
          ? (dir === -1 ? (x < mainBandRight - 4 * u && x + 64 * u > mainBandLeft) : (x > mainBandLeft + 4 * u && x - 64 * u < mainBandRight))
          : true;
        var stationTopLimit = underMainBand ? (upperBandBottom + 4 * u) : (y * .35);
        begin(s);
        if (!isCurrent) {
          var nx = connector.left, notchShift = dir * 32 * Q * bUnit;
          polygon([[nx, by], [nx + 24 * bUnit, by], [nx + 24 * bUnit + notchShift, by + 32 * Q * bUnit], [nx + notchShift, by + 32 * Q * bUnit]], state.background, 'station-notch');
        }
        transfers(s, connector, { barY: by, barH: bLayout.barH, isBranch: true });
        if (isCurrent) {
          x = bLayout.badgeX;
          drawCurrentBadge(s, x, bLayout.badgeY, bTextUnit, bLayout.badgeRadius, bLayout.badgeStroke, branchColor);
        } else {
          drawStationMarker(s, x, by, bTextUnit, active, branchColor);
        }
        caption(s, x, isCurrent, isCurrent ? branchColor : active ? '#000000' : mutedName, { barY: by, unit: bTextUnit, pitch: bPitch, topLimit: stationTopLimit });
        end();
      });
    });

    var usedFonts = {};
    nodes.forEach(function (n) {
      if (n.tag !== 'text') return;
      if (n.attrs['font-family'] === Core.FONT_NUM) {
        usedFonts.num400 = true;
        if (/[^\x00-\x7F]/.test(n.text)) usedFonts.zh400 = true;
      } else usedFonts['zh' + n.attrs['font-weight']] = true;
    });
    var stationIds = state.stations.map(function (s) { return s.id; });
    geo.branches.forEach(function (b) { b.branch.stations.forEach(function (s) { stationIds.push(s.id); }); });
    return { width: W, height: H, output: output, background: state.background, frame: { scale: 1, x: 0, y: 0 }, nodes: nodes, elements: elements, stationIds: stationIds, usedFonts: usedFonts };
  }

  global.PlatformRoute = { metrics: metrics, layout: layout };
})(typeof window !== 'undefined' ? window : globalThis);
