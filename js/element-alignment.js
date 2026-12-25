(function (global) {
  'use strict';

  const snapDistance = 6;
  const matchEpsilon = 0.05;
  const equalEpsilon = 0.6;
  const horizontalEpsilon = 1.0;
  const svgNamespace = 'http://www.w3.org/2000/svg';

  const guideLabels = {
    'canvas-center': '牌面中线',
    'gap-center': '空隙居中',
    'content-edge': '内容对齐',
    'content-center': '内容居中',
    'frame-edge': '灰框内缘',
  };

  function selectionBounds(boxes) {
    const left = Math.min(...boxes.map(box => box.x));
    const right = Math.max(...boxes.map(box => box.x + box.width));
    return { x: left, width: right - left };
  }

  function selectionRect(boxes) {
    const left = Math.min(...boxes.map(box => box.x));
    const right = Math.max(...boxes.map(box => box.x + box.width));
    const top = Math.min(...boxes.map(box => box.y || 0));
    const bottom = Math.max(...boxes.map(box => (box.y || 0) + (box.height || 0)));
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function limitsWithinCanvas(boxes, canvasWidth) {
    let left = -Infinity;
    let right = Infinity;
    for (const box of boxes) {
      const start = -box.x;
      const end = canvasWidth - box.x - box.width;
      // 超宽元素需要保留尽可能多的可见部分，方便再次选中。
      left = Math.max(left, Math.min(start, end));
      right = Math.min(right, Math.max(start, end));
    }
    return left <= right ? { left, right } : { left: 0, right: 0 };
  }

  function formatDistance(value) {
    const rounded = Math.round(value);
    if (Math.abs(value - rounded) < 0.05) return String(rounded);
    return String(Math.round(value * 10) / 10);
  }

  function groupByRow(others) {
    const rows = new Map();
    for (const other of others) {
      const key = Number.isInteger(other.rowIndex) ? other.rowIndex : 'default';
      let items = rows.get(key);
      if (!items) {
        items = [];
        rows.set(key, items);
      }
      items.push(other);
    }
    for (const items of rows.values()) items.sort((first, second) => first.x - second.x);
    return rows;
  }

  function contentBoxFor(box, insets) {
    if (!insets) return null;
    const left = insets.left || 0;
    const right = insets.right || 0;
    const top = insets.top || 0;
    const bottom = insets.bottom || 0;
    if (left <= 0.5 && right <= 0.5 && top <= 0.5 && bottom <= 0.5) return null;
    return {
      x: box.x + left,
      y: (box.y || 0) + top,
      width: Math.max(1, box.width - left - right),
      height: Math.max(1, (box.height || 0) - top - bottom),
    };
  }

  function buildDragMeasurements(activeBox, sameRowOthers, canvasWidth) {
    if (!activeBox) return [];
    const sorted = sameRowOthers.slice().sort((first, second) => first.x - second.x);
    const activeLeft = activeBox.x;
    const activeRight = activeBox.x + activeBox.width;
    const midY = (activeBox.y || 0) + (activeBox.height || 0) / 2;

    let leftNeighbor = null;
    let rightNeighbor = null;
    for (const item of sorted) {
      if (item.x + item.width <= activeLeft + 0.5) leftNeighbor = item;
      else if (item.x >= activeRight - 0.5 && !rightNeighbor) rightNeighbor = item;
    }

    const leftRef = leftNeighbor ? leftNeighbor.x + leftNeighbor.width : 0;
    const rightRef = rightNeighbor ? rightNeighbor.x : canvasWidth;
    const leftGap = activeLeft - leftRef;
    const rightGap = rightRef - activeRight;
    const measurements = [];

    let leftMeasure = null;
    let rightMeasure = null;
    if (leftGap >= 0.5) {
      leftMeasure = {
        orientation: 'horizontal',
        x1: leftRef,
        x2: activeLeft,
        y: midY,
        value: leftGap,
        side: 'left',
        equal: false,
        extensions: [],
      };
      measurements.push(leftMeasure);
    }
    if (rightGap >= 0.5) {
      rightMeasure = {
        orientation: 'horizontal',
        x1: activeRight,
        x2: rightRef,
        y: midY,
        value: rightGap,
        side: 'right',
        equal: false,
        extensions: [],
      };
      measurements.push(rightMeasure);
    }

    if (leftMeasure && rightMeasure && Math.abs(leftGap - rightGap) <= equalEpsilon) {
      leftMeasure.equal = true;
      rightMeasure.equal = true;
    }

    const addedKeys = new Set();
    function addCompanionGap(x1, x2, y, value) {
      const key = Math.round(x1 * 10) + ':' + Math.round(x2 * 10);
      if (addedKeys.has(key)) return;
      addedKeys.add(key);
      measurements.push({
        orientation: 'horizontal',
        x1,
        x2,
        y,
        value,
        side: 'companion',
        equal: true,
        extensions: [],
      });
    }

    for (let index = 0; index < sorted.length - 1; index++) {
      const first = sorted[index];
      const second = sorted[index + 1];
      const gapStart = first.x + first.width;
      const gapEnd = second.x;
      if (activeLeft >= gapStart - 0.5 && activeRight <= gapEnd + 0.5) continue;
      const gap = gapEnd - gapStart;
      if (gap < 0.5) continue;
      const matchesLeft = leftMeasure && Math.abs(gap - leftGap) <= equalEpsilon;
      const matchesRight = rightMeasure && Math.abs(gap - rightGap) <= equalEpsilon;
      if (matchesLeft || matchesRight) {
        if (matchesLeft) leftMeasure.equal = true;
        if (matchesRight) rightMeasure.equal = true;
        const pairY = (first.y || activeBox.y || 0) + (first.height || activeBox.height || 0) / 2;
        addCompanionGap(gapStart, gapEnd, pairY, gap);
      }
    }

    if (sorted.length >= 1) {
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const activeIsRightmost = !rightNeighbor && activeLeft >= last.x + last.width - 0.5;
      const activeIsLeftmost = !leftNeighbor && activeRight <= first.x + 0.5;
      if (activeIsRightmost && rightMeasure && first.x >= 0.5 && Math.abs(first.x - rightGap) <= equalEpsilon) {
        rightMeasure.equal = true;
        addCompanionGap(0, first.x, (first.y || activeBox.y || 0) + (first.height || activeBox.height || 0) / 2, first.x);
      }
      const trailingMargin = canvasWidth - (last.x + last.width);
      if (activeIsLeftmost && leftMeasure && trailingMargin >= 0.5 && Math.abs(trailingMargin - leftGap) <= equalEpsilon) {
        leftMeasure.equal = true;
        addCompanionGap(last.x + last.width, canvasWidth, (last.y || activeBox.y || 0) + (last.height || activeBox.height || 0) / 2, trailingMargin);
      }
    }

    return measurements;
  }

  function collectHorizontalGuides(activeContent, sameRowOthers, addAnchor) {
    if (!activeContent || !sameRowOthers.length) return [];
    const horizontalGuides = [];
    const ay1 = activeContent.y;
    const ay2 = activeContent.y + activeContent.height;
    const acy = (ay1 + ay2) / 2;
    const ax1 = activeContent.x;
    const ax2 = activeContent.x + activeContent.width;

    const buckets = [
      { y: ay1, type: 'top', minX: ax1, maxX: ax2, matched: false, points: [] },
      { y: acy, type: 'center', minX: ax1, maxX: ax2, matched: false, points: [] },
      { y: ay2, type: 'bottom', minX: ax1, maxX: ax2, matched: false, points: [] },
    ];

    for (const peer of sameRowOthers) {
      const pc = peer.contentBox;
      if (!pc) continue;
      const py1 = pc.y;
      const py2 = pc.y + pc.height;
      const pcy = (py1 + py2) / 2;
      const px1 = pc.x;
      const px2 = pc.x + pc.width;

      if (Math.abs(py1 - ay1) <= horizontalEpsilon) {
        buckets[0].matched = true;
        buckets[0].minX = Math.min(buckets[0].minX, px1);
        buckets[0].maxX = Math.max(buckets[0].maxX, px2);
        buckets[0].points.push(px1 < ax1 ? px2 : px1);
      }
      if (Math.abs(pcy - acy) <= horizontalEpsilon) {
        buckets[1].matched = true;
        buckets[1].minX = Math.min(buckets[1].minX, px1);
        buckets[1].maxX = Math.max(buckets[1].maxX, px2);
      }
      if (Math.abs(py2 - ay2) <= horizontalEpsilon) {
        buckets[2].matched = true;
        buckets[2].minX = Math.min(buckets[2].minX, px1);
        buckets[2].maxX = Math.max(buckets[2].maxX, px2);
        buckets[2].points.push(px1 < ax1 ? px2 : px1);
      }
    }

    for (const bucket of buckets) {
      if (!bucket.matched) continue;
      horizontalGuides.push({
        y: bucket.y,
        x1: bucket.minX,
        x2: bucket.maxX,
        type: bucket.type,
      });
      if (bucket.type !== 'center') {
        for (const px of bucket.points) addAnchor(px, bucket.y, 'edge');
      }
    }
    return horizontalGuides;
  }

  function collectDynamicGuidesAndAnchors(activeBox, activeContent, others, canvasWidth, canvasHeight, frameWidth, primaryGuide, primaryType) {
    const guidesByX = new Map();
    const anchors = [];
    const anchorKeys = new Set();

    function addAnchor(x, y, kind = 'edge') {
      const key = Math.round(x * 10) + ',' + Math.round(y * 10) + ':' + kind;
      if (anchorKeys.has(key)) return;
      anchorKeys.add(key);
      anchors.push({ x, y, kind });
    }

    function addGuide(x, yStart, yEnd, type) {
      const key = Math.round(x * 20);
      const existing = guidesByX.get(key);
      if (existing) {
        existing.yStart = Math.min(existing.yStart, yStart);
        existing.yEnd = Math.max(existing.yEnd, yEnd);
        if (type === 'canvas-center' || type === 'canvas-edge' || type === 'frame-edge') existing.type = type;
      } else {
        guidesByX.set(key, { x, yStart, yEnd, type });
      }
    }

    const ax1 = activeBox.x;
    const ax2 = activeBox.x + activeBox.width;
    const acx = ax1 + activeBox.width / 2;
    const ay1 = activeBox.y || 0;
    const ay2 = ay1 + (activeBox.height || 0);
    const acy = (ay1 + ay2) / 2;
    const fullHeight = Math.max(canvasHeight || 0, ay2);

    const cx1 = activeContent ? activeContent.x : null;
    const cx2 = activeContent ? activeContent.x + activeContent.width : null;
    const ccx = activeContent ? activeContent.x + activeContent.width / 2 : null;
    const cy1 = activeContent ? activeContent.y : ay1;
    const cy2 = activeContent ? activeContent.y + activeContent.height : ay2;

    if (primaryGuide !== null) {
      // 1. 牌面中线与外边缘：锚点只落在命中的边/中轴上
      if (Math.abs(acx - canvasWidth / 2) <= matchEpsilon) {
        addGuide(canvasWidth / 2, 0, fullHeight, 'canvas-center');
        addAnchor(acx, ay1, 'center');
        addAnchor(acx, ay2, 'center');
      }
      if (Math.abs(ax1) <= matchEpsilon) {
        addGuide(0, 0, fullHeight, 'canvas-edge');
        addAnchor(0, ay1, 'edge');
        addAnchor(0, ay2, 'edge');
      }
      if (Math.abs(ax2 - canvasWidth) <= matchEpsilon) {
        addGuide(canvasWidth, 0, fullHeight, 'canvas-edge');
        addAnchor(canvasWidth, ay1, 'edge');
        addAnchor(canvasWidth, ay2, 'edge');
      }

      // 2. 灰框内缘对齐
      if (frameWidth >= 4) {
        const innerLeft = frameWidth;
        const innerRight = canvasWidth - frameWidth;
        if (Math.abs(ax1 - innerLeft) <= matchEpsilon) {
          addGuide(innerLeft, 0, fullHeight, 'frame-edge');
          addAnchor(innerLeft, ay1, 'frame');
          addAnchor(innerLeft, ay2, 'frame');
        }
        if (Math.abs(ax2 - innerRight) <= matchEpsilon) {
          addGuide(innerRight, 0, fullHeight, 'frame-edge');
          addAnchor(innerRight, ay1, 'frame');
          addAnchor(innerRight, ay2, 'frame');
        }
        if (cx1 !== null && Math.abs(cx1 - innerLeft) <= matchEpsilon && Math.abs(ax1 - innerLeft) > matchEpsilon) {
          addGuide(innerLeft, 0, fullHeight, 'frame-edge');
          addAnchor(innerLeft, cy1, 'frame');
          addAnchor(innerLeft, cy2, 'frame');
        }
        if (cx2 !== null && Math.abs(cx2 - innerRight) <= matchEpsilon && Math.abs(ax2 - innerRight) > matchEpsilon) {
          addGuide(innerRight, 0, fullHeight, 'frame-edge');
          addAnchor(innerRight, cy1, 'frame');
          addAnchor(innerRight, cy2, 'frame');
        }
      }

      // 3. 外框与视觉内容区跨行/同行对齐：动态在对齐双方的命中边上放置锚点
      for (const other of others) {
        const ox1 = other.x;
        const ox2 = other.x + other.width;
        const ocx = ox1 + other.width / 2;
        const oy1 = other.y || 0;
        const oy2 = oy1 + (other.height || activeBox.height || 0);
        const spanStart = Math.min(ay1, oy1);
        const spanEnd = Math.max(ay2, oy2);

        if (!other.sameRow) {
          if (Math.abs(ax1 - ox1) <= matchEpsilon) {
            addGuide(ox1, spanStart, spanEnd, 'element-edge');
            addAnchor(ax1, ay1, 'edge');
            addAnchor(ax1, ay2, 'edge');
            addAnchor(ox1, oy1, 'edge');
            addAnchor(ox1, oy2, 'edge');
          }
          if (Math.abs(ax2 - ox2) <= matchEpsilon) {
            addGuide(ox2, spanStart, spanEnd, 'element-edge');
            addAnchor(ax2, ay1, 'edge');
            addAnchor(ax2, ay2, 'edge');
            addAnchor(ox2, oy1, 'edge');
            addAnchor(ox2, oy2, 'edge');
          }
          if (Math.abs(acx - ocx) <= matchEpsilon) {
            addGuide(ocx, spanStart, spanEnd, 'element-center');
            addAnchor(acx, ay1, 'center');
            addAnchor(acx, ay2, 'center');
            addAnchor(ocx, oy1, 'center');
            addAnchor(ocx, oy2, 'center');
          }

          // 视觉内容边界 / 内容中心齐平（跨行不同 padding 时让文字与图标真正视觉齐平）
          const oc = other.contentBox;
          if (activeContent && oc) {
            const ocx1 = oc.x;
            const ocx2 = oc.x + oc.width;
            const occx = oc.x + oc.width / 2;
            const ocy1 = oc.y;
            const ocy2 = oc.y + oc.height;
            const contentSpanStart = Math.min(cy1, ocy1);
            const contentSpanEnd = Math.max(cy2, ocy2);

            if (Math.abs(cx1 - ocx1) <= matchEpsilon && Math.abs(ax1 - ox1) > matchEpsilon) {
              addGuide(ocx1, contentSpanStart, contentSpanEnd, 'content-edge');
              addAnchor(cx1, cy1, 'content');
              addAnchor(cx1, cy2, 'content');
              addAnchor(ocx1, ocy1, 'content');
              addAnchor(ocx1, ocy2, 'content');
            }
            if (Math.abs(cx2 - ocx2) <= matchEpsilon && Math.abs(ax2 - ox2) > matchEpsilon) {
              addGuide(ocx2, contentSpanStart, contentSpanEnd, 'content-edge');
              addAnchor(cx2, cy1, 'content');
              addAnchor(cx2, cy2, 'content');
              addAnchor(ocx2, ocy1, 'content');
              addAnchor(ocx2, ocy2, 'content');
            }
            if (Math.abs(ccx - occx) <= matchEpsilon && Math.abs(acx - ocx) > matchEpsilon) {
              addGuide(occx, contentSpanStart, contentSpanEnd, 'content-center');
              addAnchor(ccx, cy1, 'content');
              addAnchor(ccx, cy2, 'content');
              addAnchor(occx, ocy1, 'content');
              addAnchor(occx, ocy2, 'content');
            }
          }
        }

        // 同行或跨行紧贴对齐
        if (Math.abs(ax1 - ox2) <= matchEpsilon) {
          addGuide(ox2, spanStart, spanEnd, 'element-flush');
          addAnchor(ax1, ay1, 'edge');
          addAnchor(ax1, acy, 'edge');
          addAnchor(ax1, ay2, 'edge');
          if (!other.sameRow) {
            addAnchor(ox2, oy1, 'edge');
            addAnchor(ox2, oy2, 'edge');
          }
        }
        if (Math.abs(ax2 - ox1) <= matchEpsilon) {
          addGuide(ox1, spanStart, spanEnd, 'element-flush');
          addAnchor(ax2, ay1, 'edge');
          addAnchor(ax2, acy, 'edge');
          addAnchor(ax2, ay2, 'edge');
          if (!other.sameRow) {
            addAnchor(ox1, oy1, 'edge');
            addAnchor(ox1, oy2, 'edge');
          }
        }
      }

      // 4. 空隙中点居中
      const rows = groupByRow(others);
      for (const items of rows.values()) {
        for (let index = 0; index < items.length - 1; index++) {
          const left = items[index];
          const right = items[index + 1];
          const gapStart = left.x + left.width;
          const gapEnd = right.x;
          if (gapEnd - gapStart <= 1e-6) continue;
          const mid = (gapStart + gapEnd) / 2;
          if (Math.abs(acx - mid) <= matchEpsilon) {
            const pairTop = Math.min(left.y || 0, right.y || 0, ay1);
            const pairBottom = Math.max((left.y || 0) + (left.height || activeBox.height || 0),
              (right.y || 0) + (right.height || activeBox.height || 0), ay2);
            addGuide(mid, pairTop, pairBottom, 'gap-center');
            addAnchor(acx, ay1, 'center');
            addAnchor(acx, ay2, 'center');
          }
        }
      }

      // 5. 等距分布 / 对称边距命中的动态边
      if (!guidesByX.has(Math.round(primaryGuide * 20))) {
        addGuide(primaryGuide, ay1, ay2, primaryType || 'snap');
        addAnchor(primaryGuide, ay1, 'edge');
        addAnchor(primaryGuide, ay2, 'edge');
      }
    }

    const sameRowOthers = others.filter(item => item.sameRow);
    const horizontalGuides = collectHorizontalGuides(activeContent, sameRowOthers, addAnchor);

    return {
      guides: Array.from(guidesByX.values()),
      horizontalGuides,
      anchors,
      addAnchor,
    };
  }

  function computeSmartAlignment(moving, others, canvasWidth, movement, scale, limits, enabled, context = {}) {
    const bounded = Math.max(limits.left, Math.min(limits.right, movement));
    let guide = null;
    let guideType = null;
    let bestPriority = Infinity;
    let closest = snapDistance / (scale || 1);
    let alignedMovement = bounded;
    const frameWidth = Number(context.frameWidth) || 0;
    const movingContent = contentBoxFor(moving, context.contentInsets);

    if (enabled) {
      function consider(start, target, type, priority = 0) {
        const aligned = target - start;
        const distance = Math.abs(aligned - bounded);
        // 拖回起点时，靠近参考线也应回到原位。
        if (movement === 0 && distance > 0) return;
        if (aligned < limits.left || aligned > limits.right || distance > closest) return;
        if (guide !== null) {
          if (Math.abs(distance - closest) < 1e-6) {
            if (priority >= bestPriority) return;
          } else if (distance > closest) {
            return;
          }
        }
        alignedMovement = aligned;
        closest = distance;
        guide = target;
        guideType = type;
        bestPriority = priority;
      }

      const start = moving.x;
      const end = start + moving.width;
      const center = start + moving.width / 2;

      consider(center, canvasWidth / 2, 'canvas-center', 0);
      consider(start, 0, 'canvas-edge', 0);
      consider(end, canvasWidth, 'canvas-edge', 0);

      // 牌面灰框内缘吸附
      if (frameWidth >= 4) {
        const innerLeft = frameWidth;
        const innerRight = canvasWidth - frameWidth;
        consider(start, innerLeft, 'frame-edge', 1);
        consider(end, innerRight, 'frame-edge', 1);
        if (movingContent) {
          consider(movingContent.x, innerLeft, 'frame-edge', 1);
          consider(movingContent.x + movingContent.width, innerRight, 'frame-edge', 1);
        }
      }

      for (const other of others) {
        const otherStart = other.x;
        const otherEnd = otherStart + other.width;
        // 同行元素无法重叠，屏蔽中心和同侧对齐可消除拖过邻居时的无形顿挫。
        if (!other.sameRow) {
          consider(center, otherStart + other.width / 2, 'element-center', 0);
          consider(start, otherStart, 'element-edge', 0);
          consider(end, otherEnd, 'element-edge', 0);

          // 跨行视觉内容边界与内容中心吸附（应对不同左右内边距的视觉齐平）
          const oc = other.contentBox;
          if (movingContent && oc) {
            consider(movingContent.x, oc.x, 'content-edge', 1);
            consider(movingContent.x + movingContent.width, oc.x + oc.width, 'content-edge', 1);
            consider(movingContent.x + movingContent.width / 2, oc.x + oc.width / 2, 'content-center', 1);
          }
        }
        consider(start, otherEnd, 'element-flush', 0);
        consider(end, otherStart, 'element-flush', 0);
      }

      const rows = groupByRow(others);
      for (const items of rows.values()) {
        if (items.length >= 2) {
          for (let index = 0; index < items.length - 1; index++) {
            const left = items[index];
            const right = items[index + 1];
            const gapStart = left.x + left.width;
            const gapEnd = right.x;
            const gapWidth = gapEnd - gapStart;
            if (gapWidth <= 1e-6) continue;
            // 同行空隙放不下当前选区时跳过，避免吸附后触发邻居避让导致顿挫和错位。
            if ((left.sameRow || right.sameRow) && gapWidth < moving.width - 1e-6) continue;
            consider(center, (gapStart + gapEnd) / 2, 'gap-center', 0);
          }
        }

        if (items.some(item => item.sameRow)) {
          const sameRowItems = items.filter(item => item.sameRow);
          for (let index = 0; index < sameRowItems.length - 1; index++) {
            const left = sameRowItems[index];
            const right = sameRowItems[index + 1];
            const gap = right.x - (left.x + left.width);
            if (gap <= 1) continue;

            const rightCandidateLeft = right.x + right.width + gap;
            const nextItem = sameRowItems[index + 2];
            if (rightCandidateLeft + moving.width <= canvasWidth + 1e-6 &&
                (!nextItem || rightCandidateLeft + moving.width <= nextItem.x + 1e-6)) {
              consider(start, rightCandidateLeft, 'equal-spacing', 1);
            }

            const leftCandidateRight = left.x - gap;
            const prevItem = sameRowItems[index - 1];
            if (leftCandidateRight - moving.width >= -1e-6 &&
                (!prevItem || leftCandidateRight - moving.width >= prevItem.x + prevItem.width - 1e-6)) {
              consider(end, leftCandidateRight, 'equal-spacing', 1);
            }
          }

          if (sameRowItems.length >= 1) {
            const first = sameRowItems[0];
            const last = sameRowItems[sameRowItems.length - 1];
            if (first.x > 1 && first.x < canvasWidth / 3) {
              const targetRight = canvasWidth - first.x;
              if (targetRight - moving.width >= last.x + last.width - 1e-6) {
                consider(end, targetRight, 'symmetric-margin', 1);
              }
            }
            const rightMargin = canvasWidth - (last.x + last.width);
            if (rightMargin > 1 && rightMargin < canvasWidth / 3) {
              const targetLeft = rightMargin;
              if (targetLeft + moving.width <= first.x + 1e-6) {
                consider(start, targetLeft, 'symmetric-margin', 1);
              }
            }
          }
        }
      }
    }

    const activeBox = context.activeBox || {
      x: moving.x + alignedMovement,
      y: moving.y || 0,
      width: moving.width,
      height: moving.height || 0,
    };
    const activeContentBox = context.activeContentBox || contentBoxFor(activeBox, context.contentInsets);
    const resolvedOthers = context.resolvedOthers || others;
    const sameRowOthers = resolvedOthers.filter(item => item.sameRow);
    const measurements = buildDragMeasurements(activeBox, sameRowOthers, canvasWidth);
    const { guides, horizontalGuides, anchors, addAnchor } = collectDynamicGuidesAndAnchors(
      activeBox,
      activeContentBox,
      resolvedOthers,
      canvasWidth,
      context.canvasHeight || (activeBox.y + activeBox.height),
      frameWidth,
      enabled ? guide : null,
      guideType,
    );

    // 实时间距箭头的落点动态打上交叉锚点
    for (const measure of measurements) {
      if (measure.orientation === 'horizontal') {
        addAnchor(measure.x1, measure.y, 'measure');
        addAnchor(measure.x2, measure.y, 'measure');
      }
    }

    return {
      distance: alignedMovement,
      guide: enabled ? guide : null,
      guideType: enabled ? guideType : null,
      guides,
      horizontalGuides,
      anchors,
      measurements,
      activeBox,
      activeContentBox,
    };
  }

  function alignMovement(moving, others, canvasWidth, movement, scale, limits, enabled) {
    const result = computeSmartAlignment(moving, others, canvasWidth, movement, scale, limits, enabled);
    return { distance: result.distance, guide: result.guide };
  }

  function measureInspection(selectedBox, targetBox, sameRowOthers, canvasWidth, canvasHeight, options = {}) {
    const measurements = [];
    const anchors = [];
    const horizontalGuides = [];
    const anchorKeys = new Set();
    function addAnchor(x, y, kind = 'measure') {
      const key = Math.round(x * 10) + ',' + Math.round(y * 10) + ':' + kind;
      if (anchorKeys.has(key)) return;
      anchorKeys.add(key);
      anchors.push({ x, y, kind });
    }

    const ax1 = selectedBox.x;
    const ax2 = selectedBox.x + selectedBox.width;
    const acx = ax1 + selectedBox.width / 2;
    const ay1 = selectedBox.y || 0;
    const ay2 = ay1 + (selectedBox.height || 0);
    const acy = (ay1 + ay2) / 2;

    if (!targetBox) {
      const horizontal = buildDragMeasurements(selectedBox, sameRowOthers || [], canvasWidth);
      measurements.push(...horizontal);
      for (const m of horizontal) {
        addAnchor(m.x1, m.y, 'measure');
        addAnchor(m.x2, m.y, 'measure');
      }
      if (ay1 >= 0.5) {
        measurements.push({
          orientation: 'vertical', x: acx, y1: 0, y2: ay1, value: ay1, equal: false, extensions: [],
        });
        addAnchor(acx, 0, 'measure');
        addAnchor(acx, ay1, 'measure');
      }
      const bottomGap = (canvasHeight || ay2) - ay2;
      if (bottomGap >= 0.5) {
        measurements.push({
          orientation: 'vertical', x: acx, y1: ay2, y2: canvasHeight, value: bottomGap, equal: false, extensions: [],
        });
        addAnchor(acx, ay2, 'measure');
        addAnchor(acx, canvasHeight, 'measure');
      }
      return { activeBox: selectedBox, targetBox: null, guides: [], horizontalGuides, anchors, measurements };
    }

    const bx1 = targetBox.x;
    const bx2 = targetBox.x + targetBox.width;
    const by1 = targetBox.y || 0;
    const by2 = by1 + (targetBox.height || 0);

    // 水平距离
    if (bx1 >= ax2 - 0.5) {
      const gap = bx1 - ax2;
      if (gap >= 0.5) {
        const extensions = [];
        if (by1 > acy + 0.5) extensions.push({ x1: bx1, y1: acy, x2: bx1, y2: by1 });
        else if (by2 < acy - 0.5) extensions.push({ x1: bx1, y1: by2, x2: bx1, y2: acy });
        measurements.push({
          orientation: 'horizontal', x1: ax2, x2: bx1, y: acy, value: gap, equal: false, extensions,
        });
        addAnchor(ax2, acy, 'measure');
        addAnchor(bx1, acy, 'measure');
      }
    } else if (ax1 >= bx2 - 0.5) {
      const gap = ax1 - bx2;
      if (gap >= 0.5) {
        const extensions = [];
        if (by1 > acy + 0.5) extensions.push({ x1: bx2, y1: acy, x2: bx2, y2: by1 });
        else if (by2 < acy - 0.5) extensions.push({ x1: bx2, y1: by2, x2: bx2, y2: acy });
        measurements.push({
          orientation: 'horizontal', x1: bx2, x2: ax1, y: acy, value: gap, equal: false, extensions,
        });
        addAnchor(bx2, acy, 'measure');
        addAnchor(ax1, acy, 'measure');
      }
    } else {
      const leftDiff = Math.abs(ax1 - bx1);
      if (leftDiff >= 0.5) {
        const x1 = Math.min(ax1, bx1);
        const x2 = Math.max(ax1, bx1);
        const refX = bx1;
        const extensions = [];
        if (by1 > acy + 0.5) extensions.push({ x1: refX, y1: acy, x2: refX, y2: by1 });
        else if (by2 < acy - 0.5) extensions.push({ x1: refX, y1: by2, x2: refX, y2: acy });
        measurements.push({
          orientation: 'horizontal', x1, x2, y: acy, value: leftDiff, equal: false, extensions,
        });
        addAnchor(x1, acy, 'measure');
        addAnchor(x2, acy, 'measure');
      }
    }

    // 竖直距离（外框跨行间距；相邻行外框相贴时自动切到内容区真实视觉间距）
    if (by1 >= ay2 - 0.5) {
      const boxGap = by1 - ay2;
      if (boxGap >= 0.5) {
        const extensions = [];
        if (bx1 > acx + 0.5) extensions.push({ x1: acx, y1: by1, x2: bx1, y2: by1 });
        else if (bx2 < acx - 0.5) extensions.push({ x1: bx2, y1: by1, x2: acx, y2: by1 });
        measurements.push({
          orientation: 'vertical', x: acx, y1: ay2, y2: by1, value: boxGap, equal: false, extensions,
        });
        addAnchor(acx, ay2, 'measure');
        addAnchor(acx, by1, 'measure');
      } else if (options.selectedContent && options.targetContent) {
        const sc = options.selectedContent;
        const tc = options.targetContent;
        const contentGap = tc.y - (sc.y + sc.height);
        if (contentGap >= 0.5) {
          const mx = sc.x + sc.width / 2;
          const extensions = [];
          if (tc.x > mx + 0.5) extensions.push({ x1: mx, y1: tc.y, x2: tc.x, y2: tc.y });
          else if (tc.x + tc.width < mx - 0.5) extensions.push({ x1: tc.x + tc.width, y1: tc.y, x2: mx, y2: tc.y });
          measurements.push({
            orientation: 'vertical', x: mx, y1: sc.y + sc.height, y2: tc.y, value: contentGap, equal: false, extensions,
          });
          addAnchor(mx, sc.y + sc.height, 'content');
          addAnchor(mx, tc.y, 'content');
        }
      }
    } else if (ay1 >= by2 - 0.5) {
      const boxGap = ay1 - by2;
      if (boxGap >= 0.5) {
        const extensions = [];
        if (bx1 > acx + 0.5) extensions.push({ x1: acx, y1: by2, x2: bx1, y2: by2 });
        else if (bx2 < acx - 0.5) extensions.push({ x1: bx2, y1: by2, x2: acx, y2: by2 });
        measurements.push({
          orientation: 'vertical', x: acx, y1: by2, y2: ay1, value: boxGap, equal: false, extensions,
        });
        addAnchor(acx, by2, 'measure');
        addAnchor(acx, ay1, 'measure');
      } else if (options.selectedContent && options.targetContent) {
        const sc = options.selectedContent;
        const tc = options.targetContent;
        const contentGap = sc.y - (tc.y + tc.height);
        if (contentGap >= 0.5) {
          const mx = sc.x + sc.width / 2;
          const extensions = [];
          if (tc.x > mx + 0.5) extensions.push({ x1: mx, y1: tc.y + tc.height, x2: tc.x, y2: tc.y + tc.height });
          else if (tc.x + tc.width < mx - 0.5) extensions.push({ x1: tc.x + tc.width, y1: tc.y + tc.height, x2: mx, y2: tc.y + tc.height });
          measurements.push({
            orientation: 'vertical', x: mx, y1: tc.y + tc.height, y2: sc.y, value: contentGap, equal: false, extensions,
          });
          addAnchor(mx, tc.y + tc.height, 'content');
          addAnchor(mx, sc.y, 'content');
        }
      }
    }

    return { activeBox: selectedBox, targetBox, guides: [], horizontalGuides, anchors, measurements };
  }

  function svgNode(documentRef, tag, attrs) {
    const node = documentRef.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attrs)) {
      node.setAttribute(name, String(value));
    }
    return node;
  }

  function crisp(value) {
    return Math.round(value) + 0.5;
  }

  function renderSketchOverlay(svg, data, layoutWidth, layoutHeight, screenWidth, screenHeight) {
    svg.replaceChildren();
    if (!data || !layoutWidth || !layoutHeight || !screenWidth || !screenHeight) {
      svg.setAttribute('hidden', '');
      return;
    }
    svg.removeAttribute('hidden');
    svg.setAttribute('viewBox', '0 0 ' + screenWidth + ' ' + screenHeight);
    const scaleX = screenWidth / layoutWidth;
    const scaleY = screenHeight / layoutHeight;
    const doc = global.document;
    const nodes = [];

    const sx = x => crisp(x * scaleX);
    const sy = y => crisp(y * scaleY);

    // 0. 拖动期间活动元素的克制边界（极淡细边 + 四角 L 形取景角标），不抢吸附参考线层级
    if (data.showActiveFrame && data.activeBox) {
      const box = data.activeBox;
      const bx1 = sx(box.x);
      const bx2 = sx(box.x + box.width);
      const by1 = sy(box.y || 0);
      const by2 = sy((box.y || 0) + (box.height || layoutHeight));
      const bw = Math.max(1, bx2 - bx1);
      const bh = Math.max(1, by2 - by1);
      nodes.push(svgNode(doc, 'rect', {
        class: 'snap-active-box',
        x: bx1,
        y: by1,
        width: bw,
        height: bh,
      }));
      const arm = Math.min(6, bw / 4, bh / 4);
      if (arm >= 2) {
        nodes.push(svgNode(doc, 'path', {
          class: 'snap-active-corner',
          d: 'M' + bx1 + ' ' + (by1 + arm) + ' V' + by1 + ' H' + (bx1 + arm) +
            ' M' + (bx2 - arm) + ' ' + by1 + ' H' + bx2 + ' V' + (by1 + arm) +
            ' M' + bx1 + ' ' + (by2 - arm) + ' V' + by2 + ' H' + (bx1 + arm) +
            ' M' + (bx2 - arm) + ' ' + by2 + ' H' + bx2 + ' V' + (by2 - arm),
        }));
      }
    }

    // 1. 仅在真正对齐的同行元素间绘制水平参考导轨（顶/中/底内容齐平）
    for (const hGuide of data.horizontalGuides || []) {
      const hy = sy(hGuide.y);
      nodes.push(svgNode(doc, 'line', {
        class: 'snap-horizontal-guide',
        'data-horizontal-type': hGuide.type || 'edge',
        x1: sx(hGuide.x1),
        y1: hy,
        x2: sx(hGuide.x2),
        y2: hy,
      }));
    }

    // 2. Alt 查距时的悬停目标红框
    if (data.targetBox) {
      const target = data.targetBox;
      const tx = target.x * scaleX;
      const ty = (target.y || 0) * scaleY;
      const tw = Math.max(1, target.width * scaleX);
      const th = Math.max(1, (target.height || 0) * scaleY);
      nodes.push(svgNode(doc, 'rect', {
        class: 'snap-target-box',
        x: tx.toFixed(1),
        y: ty.toFixed(1),
        width: tw.toFixed(1),
        height: th.toFixed(1),
      }));
    }

    // 3. 多样化竖直对齐参考线（按语义区分为实线、点划线、玫瑰内容虚线、琥珀灰框线，且仅跨越对齐范围）
    const placedTags = [];
    for (const guide of data.guides || []) {
      const gx = sx(guide.x);
      const gy1 = sy(guide.yStart);
      const gy2 = sy(guide.yEnd);
      nodes.push(svgNode(doc, 'line', { class: 'snap-line-halo', x1: gx, y1: gy1, x2: gx, y2: gy2 }));
      nodes.push(svgNode(doc, 'line', { class: 'snap-line', x1: gx, y1: gy1, x2: gx, y2: gy2, 'data-guide-type': guide.type || 'snap' }));

      const tagLabel = guideLabels[guide.type];
      if (tagLabel && placedTags.length < 2) {
        const tagW = tagLabel.length * 10 + 10;
        const tagH = 16;
        const tagX = Math.max(2, Math.min(screenWidth - tagW - 2, gx - tagW / 2));
        const tagY = gy1 > 20 ? gy1 - tagH - 4 : Math.max(-tagH - 5, -21);
        const collides = placedTags.some(t => tagX < t.x + t.w + 4 && tagX + tagW + 4 > t.x);
        if (!collides) {
          placedTags.push({ x: tagX, w: tagW });
          const tagGroup = svgNode(doc, 'g', { class: 'snap-tag', 'data-guide-type': guide.type });
          tagGroup.append(
            svgNode(doc, 'rect', {
              class: 'snap-tag-rect',
              x: tagX.toFixed(1),
              y: tagY.toFixed(1),
              width: tagW.toFixed(1),
              height: tagH.toFixed(1),
              rx: '4',
            }),
            (() => {
              const text = svgNode(doc, 'text', {
                class: 'snap-tag-text',
                x: (tagX + tagW / 2).toFixed(1),
                y: (tagY + tagH / 2 + 0.5).toFixed(1),
              });
              text.textContent = tagLabel;
              return text;
            })(),
          );
          nodes.push(tagGroup);
        }
      }
    }

    // 4. 间距测量箭头、虚线延长线与防重叠红色胶囊
    const placedBadges = [];
    const pillHeight = 18;
    function overlapsExisting(rect) {
      return placedBadges.some(existing =>
        rect.x < existing.x + existing.width + 4 &&
        rect.x + rect.width + 4 > existing.x &&
        rect.y < existing.y + existing.height + 3 &&
        rect.y + rect.height + 3 > existing.y,
      );
    }

    for (const measure of data.measurements || []) {
      for (const ext of measure.extensions || []) {
        nodes.push(svgNode(doc, 'line', {
          class: 'snap-extension',
          x1: sx(ext.x1),
          y1: sy(ext.y1),
          x2: sx(ext.x2),
          y2: sy(ext.y2),
        }));
      }

      const label = formatDistance(measure.value);
      const pillWidth = Math.max(22, label.length * 7 + 10);

      if (measure.orientation === 'horizontal') {
        const x1 = sx(measure.x1);
        const x2 = sx(measure.x2);
        const y = sy(measure.y);
        const span = x2 - x1;
        if (span < 1.5) continue;

        nodes.push(svgNode(doc, 'line', { class: 'snap-measure-line', x1, y1: y, x2, y2: y }));
        if (span >= 10) {
          const head = Math.min(4.5, span / 3);
          nodes.push(svgNode(doc, 'path', {
            class: 'snap-arrow',
            d: 'M' + (x1 + head) + ' ' + (y - 3.5) + ' L' + (x1 + 0.5) + ' ' + y + ' L' + (x1 + head) + ' ' + (y + 3.5) +
              ' M' + (x2 - head) + ' ' + (y - 3.5) + ' L' + (x2 - 0.5) + ' ' + y + ' L' + (x2 - head) + ' ' + (y + 3.5),
          }));
        } else {
          nodes.push(svgNode(doc, 'path', {
            class: 'snap-arrow',
            d: 'M' + x1 + ' ' + (y - 3.5) + ' L' + x1 + ' ' + (y + 3.5) + ' M' + x2 + ' ' + (y - 3.5) + ' L' + x2 + ' ' + (y + 3.5),
          }));
        }

        const rawX = (x1 + x2) / 2 - pillWidth / 2;
        const clampedX = Math.max(-4, Math.min(screenWidth - pillWidth + 4, rawX));
        let badgeRect = { x: clampedX, y: y + 6, width: pillWidth, height: pillHeight };
        if (badgeRect.y + pillHeight > screenHeight + 6 || overlapsExisting(badgeRect)) {
          const above = { x: clampedX, y: y - pillHeight - 6, width: pillWidth, height: pillHeight };
          if (!overlapsExisting(above)) badgeRect = above;
        }
        placedBadges.push(badgeRect);

        const group = svgNode(doc, 'g', {
          class: 'snap-badge',
          'data-value': label,
          'data-equal': String(Boolean(measure.equal)),
        });
        group.append(
          svgNode(doc, 'rect', {
            class: 'snap-badge-rect',
            x: badgeRect.x.toFixed(1),
            y: badgeRect.y.toFixed(1),
            width: badgeRect.width.toFixed(1),
            height: badgeRect.height.toFixed(1),
            rx: '4',
          }),
          (() => {
            const text = svgNode(doc, 'text', {
              class: 'snap-badge-text',
              x: (badgeRect.x + badgeRect.width / 2).toFixed(1),
              y: (badgeRect.y + badgeRect.height / 2 + 0.5).toFixed(1),
            });
            text.textContent = label;
            return text;
          })(),
        );
        nodes.push(group);
      } else {
        const x = sx(measure.x);
        const y1 = sy(measure.y1);
        const y2 = sy(measure.y2);
        const span = y2 - y1;
        if (span < 1.5) continue;

        nodes.push(svgNode(doc, 'line', { class: 'snap-measure-line', x1: x, y1, x2: x, y2 }));
        if (span >= 10) {
          const head = Math.min(4.5, span / 3);
          nodes.push(svgNode(doc, 'path', {
            class: 'snap-arrow',
            d: 'M' + (x - 3.5) + ' ' + (y1 + head) + ' L' + x + ' ' + (y1 + 0.5) + ' L' + (x + 3.5) + ' ' + (y1 + head) +
              ' M' + (x - 3.5) + ' ' + (y2 - head) + ' L' + x + ' ' + (y2 - 0.5) + ' L' + (x + 3.5) + ' ' + (y2 - head),
          }));
        } else {
          nodes.push(svgNode(doc, 'path', {
            class: 'snap-arrow',
            d: 'M' + (x - 3.5) + ' ' + y1 + ' L' + (x + 3.5) + ' ' + y1 + ' M' + (x - 3.5) + ' ' + y2 + ' L' + (x + 3.5) + ' ' + y2,
          }));
        }

        const midY = (y1 + y2) / 2 - pillHeight / 2;
        let badgeRect = { x: x + 6, y: midY, width: pillWidth, height: pillHeight };
        if (badgeRect.x + pillWidth > screenWidth + 6 || overlapsExisting(badgeRect)) {
          badgeRect = { x: x - pillWidth - 6, y: midY, width: pillWidth, height: pillHeight };
        }
        placedBadges.push(badgeRect);

        const group = svgNode(doc, 'g', {
          class: 'snap-badge',
          'data-value': label,
          'data-equal': String(Boolean(measure.equal)),
        });
        group.append(
          svgNode(doc, 'rect', {
            class: 'snap-badge-rect',
            x: badgeRect.x.toFixed(1),
            y: badgeRect.y.toFixed(1),
            width: badgeRect.width.toFixed(1),
            height: badgeRect.height.toFixed(1),
            rx: '4',
          }),
          (() => {
            const text = svgNode(doc, 'text', {
              class: 'snap-badge-text',
              x: (badgeRect.x + badgeRect.width / 2).toFixed(1),
              y: (badgeRect.y + badgeRect.height / 2 + 0.5).toFixed(1),
            });
            text.textContent = label;
            return text;
          })(),
        );
        nodes.push(group);
      }
    }

    // 5. 动态转移锚点（中心轴用菱形 ◇，边/内容/灰框/标尺落点用精准交叉 ×）
    const r = 3;
    const dr = 3.5;
    for (const anchor of data.anchors || []) {
      const ax = sx(anchor.x);
      const ay = sy(anchor.y);
      const kind = anchor.kind || 'edge';
      if (kind === 'center') {
        nodes.push(svgNode(doc, 'polygon', {
          class: 'snap-diamond',
          'data-anchor-kind': kind,
          points: ax + ',' + (ay - dr) + ' ' + (ax + dr) + ',' + ay + ' ' + ax + ',' + (ay + dr) + ' ' + (ax - dr) + ',' + ay,
        }));
      } else {
        nodes.push(svgNode(doc, 'path', {
          class: 'snap-cross',
          'data-anchor-kind': kind,
          d: 'M' + (ax - r) + ' ' + (ay - r) + ' L' + (ax + r) + ' ' + (ay + r) +
            ' M' + (ax + r) + ' ' + (ay - r) + ' L' + (ax - r) + ' ' + (ay + r),
        }));
      }
    }

    svg.append(...nodes);
  }

  function create(options) {
    const { paper, graphic, toggle } = options;
    const preview = document.createElementNS(graphic.namespaceURI, 'svg');
    preview.classList.add('position-preview');
    preview.setAttribute('aria-hidden', 'true');
    preview.setAttribute('hidden', '');
    const guides = document.createElement('div');
    guides.className = 'alignment-guides';
    guides.setAttribute('aria-hidden', 'true');
    const guide = document.createElement('div');
    guide.className = 'alignment-guide-vertical';
    guide.hidden = true;
    const sketchLayer = document.createElementNS(svgNamespace, 'svg');
    sketchLayer.classList.add('alignment-sketch-overlay');
    sketchLayer.setAttribute('aria-hidden', 'true');
    sketchLayer.setAttribute('hidden', '');
    guides.append(guide, sketchLayer);
    paper.append(preview, guides);

    let session = null;
    let frame = null;
    let enabled = toggle.getAttribute('aria-pressed') === 'true';
    let guidePosition = null;
    let guideAnimation;
    let touchMoveBlocking = false;

    function blockTouchScroll(event) {
      if (session?.pointerType === 'touch' && event.touches.length === 1 && event.cancelable) event.preventDefault();
    }

    function setTouchScrollBlock(active) {
      if (active === touchMoveBlocking) return;
      touchMoveBlocking = active;
      if (active) document.addEventListener('touchmove', blockTouchScroll, { capture: true, passive: false });
      else document.removeEventListener('touchmove', blockTouchScroll, true);
    }

    function showOverlay(overlayData, layoutWidth, layoutHeight, cachedBounds) {
      if (!overlayData) {
        sketchLayer.replaceChildren();
        sketchLayer.setAttribute('hidden', '');
        delete paper.dataset.sketchOverlay;
        return;
      }
      const bounds = cachedBounds || graphic.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      paper.dataset.sketchOverlay = 'true';
      renderSketchOverlay(sketchLayer, overlayData, layoutWidth, layoutHeight || bounds.height, bounds.width, bounds.height);
    }

    function showGuide(position, width, overlayData, layoutHeight, cachedBounds) {
      if (overlayData !== undefined) {
        showOverlay(overlayData, width, layoutHeight, cachedBounds);
      } else if (position === null) {
        showOverlay(null);
      }
      if (position === guidePosition) return;
      guidePosition = position;
      const previous = guideAnimation;
      const opacity = guide.hidden ? 0 : 1;
      previous?.cancel();
      if (position === null) {
        const fade = guideAnimation = global.EditorMotion.play(guide, [{ opacity }, { opacity: 0 }], 'dismiss');
        if (!fade) { guide.hidden = true; return; }
        fade.finished.then(() => { if (guideAnimation === fade) guide.hidden = true; }, () => {});
      } else {
        guide.hidden = false;
        guide.style.left = position / width * 100 + '%';
        guideAnimation = global.EditorMotion.play(guide, [
          { opacity: .55, boxShadow: '0 0 0 2px #fff' }, { opacity: 1, boxShadow: '0 0 0 1px #fff' },
        ]);
      }
    }

    function cancel() {
      if (!session) return;
      const { pointer, selection } = session;
      session = null;
      setTouchScrollBlock(false);
      if (paper.hasPointerCapture(pointer)) paper.releasePointerCapture(pointer);
      if (!selection) return;
      if (frame !== null) global.cancelAnimationFrame(frame);
      frame = null;
      showGuide(null);
      preview.setAttribute('hidden', '');
      preview.replaceChildren();
      delete paper.dataset.movingElements;
    }

    function start(event) {
      if (session || event.button !== 0 || event.isPrimary === false || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const identifier = options.identifierAt(event.target);
      if (!identifier) return;
      if (guidePosition === null && !guide.hidden) {
        guideAnimation?.cancel();
        guide.hidden = true;
      }
      const bounds = graphic.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      session = {
        identifier, pointer: event.pointerId, pointerType: event.pointerType, startBounds: bounds,
        startX: event.clientX, startY: event.clientY, bypassSnap: Boolean(event.altKey),
      };
      if (event.pointerType === 'touch') setTouchScrollBlock(true);
      if (event.pointerType === 'mouse') event.preventDefault();
    }

    function movementAt(point, cachedBounds) {
      const { canvasWidth, canvasHeight, frameWidth, contentInsets, moving, others, limits, selectedRows } = session.selection;
      const bounds = cachedBounds || graphic.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return null;
      const scale = bounds.width / canvasWidth;
      const initial = session.startBounds;
      const anchorX = bounds.left + (session.startX - initial.left) * (bounds.width / initial.width);
      const rowDistance = options.rowDistance(session.selection, (point.clientY - bounds.top) / scale);
      const targetRows = selectedRows ? new Set(selectedRows.map(index => index + rowDistance)) : null;
      const references = targetRows
        ? others.map(other => Number.isInteger(other.rowIndex)
          ? { ...other, sameRow: targetRows.has(other.rowIndex) } : other)
        : others;
      const snapActive = enabled && !session.bypassSnap;
      const rawMovement = (point.clientX - anchorX) / scale;
      const aligned = computeSmartAlignment(moving, references, canvasWidth, rawMovement, scale, limits, snapActive, {
        canvasHeight: canvasHeight || (bounds.height / scale),
        frameWidth: frameWidth || 0,
        contentInsets,
      });
      return { ...aligned, rowDistance, references, snapActive, bounds, scale };
    }

    function draw() {
      frame = null;
      if (!session?.selection || !session.point) return;
      // 单帧内只读取一次画布几何并透传给后续对齐与辅助线渲染，避免写后读强制回流。
      const bounds = graphic.getBoundingClientRect();
      const movement = movementAt(session.point, bounds);
      if (!movement) { cancel(); return; }
      if (movement.distance !== session.previousDistance || movement.rowDistance !== session.previousRowDistance) {
        preview.removeAttribute('hidden');
        paper.dataset.movingElements = 'true';
        const previewResult = options.preview(preview, session.selection, movement.distance, movement.rowDistance);
        if (previewResult && typeof previewResult === 'object') {
          session.guideFits = previewResult.fits !== false;
          session.previewSnapshot = previewResult;
        } else {
          session.guideFits = previewResult !== false;
          session.previewSnapshot = null;
        }
      }
      session.previousDistance = movement.distance;
      session.previousRowDistance = movement.rowDistance;

      const canvasWidth = session.selection.canvasWidth;
      const canvasHeight = session.previewSnapshot?.canvasHeight || session.selection.canvasHeight;
      if (!enabled) {
        showGuide(null, canvasWidth, null, canvasHeight, bounds);
        return;
      }

      let overlayData = null;
      if (session.previewSnapshot?.activeBox) {
        const snapshot = session.previewSnapshot;
        const resolved = computeSmartAlignment(
          session.selection.moving,
          movement.references,
          canvasWidth,
          movement.distance,
          movement.scale,
          session.selection.limits,
          movement.snapActive && session.guideFits,
          {
            activeBox: snapshot.activeBox,
            activeContentBox: snapshot.activeContentBox,
            resolvedOthers: snapshot.others,
            canvasHeight: snapshot.canvasHeight,
            frameWidth: session.selection.frameWidth || 0,
            contentInsets: session.selection.contentInsets,
          },
        );
        overlayData = {
          activeBox: snapshot.activeBox,
          showActiveFrame: true,
          guides: movement.snapActive && session.guideFits ? resolved.guides : [],
          horizontalGuides: resolved.horizontalGuides,
          anchors: resolved.anchors,
          measurements: resolved.measurements,
        };
      } else if (movement.snapActive && session.guideFits && movement.guide !== null) {
        overlayData = {
          activeBox: movement.activeBox,
          showActiveFrame: true,
          guides: movement.guides,
          horizontalGuides: movement.horizontalGuides,
          anchors: movement.anchors,
          measurements: movement.measurements,
        };
      }
      showGuide(movement.snapActive && session.guideFits ? movement.guide : null, canvasWidth, overlayData, canvasHeight, bounds);
    }

    function queueDraw() {
      if (frame === null) frame = global.requestAnimationFrame(draw);
    }

    function move(event) {
      if (session?.pointer !== event.pointerId) return;
      if (typeof event.altKey === 'boolean') session.bypassSnap = event.altKey;
      if (!session.selection) {
        if (Math.hypot(event.clientX - session.startX, event.clientY - session.startY) <= 5) return;
        session.selection = options.select(session.identifier);
        if (!session.selection) { cancel(); return; }
        if (event.isTrusted) paper.setPointerCapture(event.pointerId);
      }
      session.point = event;
      queueDraw();
    }

    function finish(event) {
      if (session?.pointer !== event.pointerId) return;
      if (typeof event.altKey === 'boolean') session.bypassSnap = event.altKey;
      const { selection } = session;
      const movement = selection && event.type === 'pointerup' && movementAt(event);
      cancel();
      if (movement && (movement.distance || movement.rowDistance)) options.commit(selection, movement.distance, movement.rowDistance);
    }

    toggle.addEventListener('click', () => {
      enabled = !enabled;
      toggle.setAttribute('aria-pressed', String(enabled));
      if (session?.selection) queueDraw();
    });
    graphic.addEventListener('pointerdown', start);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
    document.addEventListener('touchstart', event => {
      if (session?.pointerType === 'touch' && event.touches.length > 1) cancel();
    }, { capture: true, passive: true });
    // 触摸开始时由图形接收指针，控制交给牌面后，图形也会发出失去控制的事件。
    paper.addEventListener('lostpointercapture', event => {
      if (event.target === paper) finish(event);
    });
    global.addEventListener('blur', cancel);
    document.addEventListener('keydown', event => {
      if (!session?.selection) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        cancel();
        return;
      }
      if (event.key === 'Alt' && !session.bypassSnap) {
        event.preventDefault();
        session.bypassSnap = true;
        queueDraw();
      }
    }, true);
    document.addEventListener('keyup', event => {
      if (!session?.selection) return;
      if (event.key === 'Alt' && session.bypassSnap) {
        event.preventDefault();
        session.bypassSnap = false;
        queueDraw();
      }
    }, true);

    return {
      cancel,
      cancelActive() { if (session?.selection) cancel(); },
      showGuide,
      showOverlay,
      isAlignmentEnabled() { return enabled; },
      isDragging() { return Boolean(session?.selection); },
    };
  }

  global.ElementAlignment = {
    selectionBounds,
    selectionRect,
    limitsWithinCanvas,
    formatDistance,
    computeSmartAlignment,
    alignMovement,
    measureInspection,
    renderSketchOverlay,
    create,
  };
})(typeof window !== 'undefined' ? window : globalThis);
