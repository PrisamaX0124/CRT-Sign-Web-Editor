(function (global) {
  'use strict';

  const minimumScale = 0.25;
  const maximumScale = 4;
  const zoomStops = [25, 50, 75, 100, 125, 150, 200, 300, 400];
  const wheelStep = 1.2;

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function pixelSize(value) {
    return value > 0 ? Math.max(1, Math.round(value)) : 0;
  }

  function fitScale(width, height, availableWidth, availableHeight) {
    return Math.min(Math.max(availableWidth, 1) / width, Math.max(availableHeight, 1) / height);
  }

  function wheelDistance(distance, mode, pageSize) {
    return distance * (mode === 1 ? 32 : mode === 2 ? pageSize : 1);
  }

  function scaleFromWheel(scale, event, pageHeight) {
    const distance = wheelDistance(event.deltaY || event.deltaX, event.deltaMode, pageHeight);
    // 适应比例可能超出手动档位。第一次滚动也应从眼前的比例开始。
    return clamp(scale * wheelStep ** (-clamp(distance, -200, 200) / 100),
      Math.min(minimumScale, scale), Math.max(maximumScale, scale));
  }

  function scaleFromPinch(startScale, startDistance, currentDistance) {
    if (!(startDistance > 0 && currentDistance > 0)) return startScale;
    const next = startScale * (currentDistance / startDistance);
    return clamp(next, Math.min(minimumScale, startScale), Math.max(maximumScale, startScale));
  }

  function interpolate(from, to, progress) { return from + (to - from) * progress; }

  function positionForAnchor(pointer, fraction, displaySize, availableSize) {
    const offset = pointer - fraction * displaySize;
    const space = availableSize - displaySize;
    return {
      margin: clamp(offset, 0, Math.max(space, 0)),
      scroll: clamp(-offset, 0, Math.max(-space, 0)),
    };
  }

  function centeredTop(availableHeight, displayHeight, rowButtonHeight) {
    const spareHeight = Math.max(0, availableHeight - displayHeight);
    // 优先把牌面对准中央。空间不足时，稍向上移以露出添加行按钮。
    return Math.min(spareHeight, (spareHeight + rowButtonHeight) / 2);
  }

  function create({ viewport, stage, paper, graphic, controls, addRow, onChange }) {
    let width = 0;
    let height = 0;
    let scale = 1;
    let fitting = true;
    let left = 0;
    let top = 0;
    let locked = false;
    let lockedScroll = null;
    let drag = null;
    let pinch = null;
    let zoom = null;
    let resizeTimer = 0;
    let lastViewportW = 0;
    let lastViewportH = 0;
    let suppressClick = false;
    let clickTimer;
    const shackleOutline = 'M8 12V7a4 4 0 0 1 8 0v';

    controls.innerHTML = `
      <button type="button" class="preview-position-lock" aria-label="锁定画布位置" aria-pressed="false">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="5" y="12" width="14" height="9" rx="2"/>
          <path d="${shackleOutline}1"/>
          <line x1="12" y1="16" x2="12" y2="17"/>
        </svg>
      </button>
      <button type="button" data-zoom-step="smaller" aria-label="缩小画布" title="缩小画布">−</button>
      <select aria-label="画布缩放比例" title="选择缩放比例。双击牌面外的空白处可重新适应画布">
        <option value="fit">适应画布</option>
        <option value="current" disabled hidden></option>
        ${zoomStops.map(percent => '<option value="' + percent + '">' + percent + '%</option>').join('')}
      </select>
      <button type="button" data-zoom-step="larger" aria-label="放大画布" title="放大画布">+</button>
    `;
    const lock = controls.querySelector('.preview-position-lock');
    const smaller = controls.querySelector('[data-zoom-step="smaller"]');
    const larger = controls.querySelector('[data-zoom-step="larger"]');
    const shackle = lock.querySelector('path');
    const zoomMenu = controls.querySelector('select');
    const fittingOption = zoomMenu.querySelector('[value="fit"]');
    const currentOption = zoomMenu.querySelector('[value="current"]');

    function pixels(style, property) {
      return parseFloat(style[property]) || 0;
    }

    function updateControls() {
      const percent = scale < minimumScale ? Number((scale * 100).toPrecision(3)) : Math.round(scale * 100);
      const showingFit = fitting || zoom?.value === 'fit';
      fittingOption.textContent = showingFit ? '适应画布（' + percent + '%）' : '适应画布';
      currentOption.textContent = percent + '%';
      const exactStop = zoomStops.includes(percent) && Math.abs(scale - percent / 100) < 1e-8;
      zoomMenu.value = showingFit ? 'fit' : exactStop ? String(percent) : 'current';
      zoomMenu.disabled = locked;
      const chosenScale = zoom?.targetScale ?? scale;
      smaller.disabled = locked || chosenScale <= minimumScale;
      larger.disabled = locked || chosenScale >= maximumScale;
      lock.setAttribute('aria-pressed', String(locked));
      shackle.setAttribute('d', shackleOutline + (locked ? '5' : '1'));
      lock.title = locked ? '已锁定位置和比例。点击解锁' : '已解锁。拖动画布空白处，或按住滚轮拖动。点击锁定';
      viewport.dataset.positionLocked = String(locked);
      viewport.dataset.zoomPercent = String(percent);
      viewport.dataset.zoomFitting = String(showingFit);
      if (typeof global.CustomEvent === 'function' && typeof viewport.dispatchEvent === 'function') {
        viewport.dispatchEvent(new global.CustomEvent('preview-zoom-change', {
          detail: { scale, percent, fitting: showingFit, locked },
        }));
      }
    }

    function viewportSpacing() {
      const style = global.getComputedStyle(viewport);
      const paddingLeft = pixels(style, 'paddingLeft');
      const paddingTop = pixels(style, 'paddingTop');
      const paddingRight = pixels(style, 'paddingRight');
      const paddingBottom = pixels(style, 'paddingBottom');
      const borderWidth = pixels(style, 'borderLeftWidth') + pixels(style, 'borderRightWidth');
      const borderHeight = pixels(style, 'borderTopWidth') + pixels(style, 'borderBottomWidth');
      const rowButtonHeight = addRow ? addRow.offsetHeight + pixels(global.getComputedStyle(addRow), 'marginTop') : 0;
      return {
        paddingLeft, paddingTop, paddingRight, paddingBottom, borderWidth, borderHeight, rowButtonHeight,
        horizontalSpace: paddingLeft + paddingRight,
        verticalSpace: paddingTop + paddingBottom + rowButtonHeight,
      };
    }

    let lastMarginLeft = null;
    let lastMarginTop = null;

    function placePaper() {
      const ml = Math.round(left) + 'px';
      const mt = Math.round(top) + 'px';
      if (ml !== lastMarginLeft) { paper.style.marginLeft = ml; lastMarginLeft = ml; }
      if (mt !== lastMarginTop) { paper.style.marginTop = mt; lastMarginTop = mt; }
    }

    function clearGpuTransform() {
      paper.style.transform = '';
      paper.style.transformOrigin = '';
      paper.style.willChange = '';
    }

    function fitGraphicBox() {
      // 预览外框对齐整像素后，让图形铺满外框，避免宽扁牌面按等比缩放时在右缘或底缘留出 1px 缝隙。
      graphic.setAttribute?.('preserveAspectRatio', 'none');
    }

    function fittedScale(spacing) {
      // 滚动条可能随适应比例消失，不能继续用它占据的空间计算。
      return fitScale(width, height, viewport.offsetWidth - spacing.horizontalSpace - spacing.borderWidth,
        viewport.offsetHeight - spacing.verticalSpace - spacing.borderHeight);
    }

    function apply(nextScale, anchor, resetScroll, cachedSpacing) {
      const spacing = cachedSpacing || viewportSpacing();
      if (fitting && !locked) nextScale = fittedScale(spacing);
      scale = nextScale;
      const displayWidth = pixelSize(width * scale);
      const displayHeight = pixelSize(height * scale);
      stage.style.minWidth = paper.style.width = graphic.style.width = displayWidth + 'px';
      paper.style.height = graphic.style.height = displayHeight + 'px';
      fitGraphicBox();
      paper.style.marginLeft = paper.style.marginTop = '0px';
      lastMarginLeft = lastMarginTop = '0px';

      const availableWidth = viewport.clientWidth - spacing.horizontalSpace;
      const availableHeight = viewport.clientHeight - spacing.verticalSpace;
      const spareWidth = Math.max(0, availableWidth - displayWidth);
      const spareHeight = Math.max(0, availableHeight - displayHeight);
      if (fitting && !locked) {
        left = spareWidth / 2;
        top = centeredTop(availableHeight, displayHeight, spacing.rowButtonHeight);
      } else if (anchor) {
        const bounds = anchor.viewportBounds || viewport.getBoundingClientRect();
        const horizontal = positionForAnchor(anchor.x - bounds.left - viewport.clientLeft - spacing.paddingLeft,
          anchor.horizontalFraction, displayWidth, availableWidth);
        const vertical = positionForAnchor(anchor.y - bounds.top - viewport.clientTop - spacing.paddingTop,
          anchor.verticalFraction, displayHeight, availableHeight);
        left = horizontal.margin;
        top = vertical.margin;
        viewport.scrollLeft = horizontal.scroll;
        viewport.scrollTop = vertical.scroll;
      } else {
        left = Math.min(left, spareWidth);
        top = Math.min(top, spareHeight);
      }
      placePaper();
      if (resetScroll) viewport.scrollLeft = viewport.scrollTop = 0;
      updateControls();
      onChange();
    }

    function refresh(nextWidth = width, nextHeight = height) {
      if (!(nextWidth > 0 && nextHeight > 0)) return;
      if (zoom) {
        if (nextWidth === width && nextHeight === height) return;
        fitting = zoom.value === 'fit';
        stopZoom();
      }
      if (locked && nextWidth === width && nextHeight === height) {
        fitGraphicBox();
        onChange();
        return;
      }
      width = nextWidth;
      height = nextHeight;
      apply(scale);
    }

    function anchorAt(pointer) {
      const viewportBounds = viewport.getBoundingClientRect();
      const x = pointer?.clientX ?? viewportBounds.left + viewport.clientLeft + viewport.clientWidth / 2;
      const y = pointer?.clientY ?? viewportBounds.top + viewport.clientTop + viewport.clientHeight / 2;
      const bounds = paper.getBoundingClientRect();
      return { x, y, horizontalFraction: (x - bounds.left) / bounds.width, verticalFraction: (y - bounds.top) / bounds.height };
    }

    function stopZoom(options) {
      if (!zoom) return;
      const previous = zoom;
      global.cancelAnimationFrame(previous.frame);
      previous.clock.cancel();
      zoom = null;
      if (options?.preserveTransform) return;
      if (previous.gpu) clearGpuTransform();
      delete viewport.dataset.zoomTransition;
      if (options?.commitCurrent && previous.gpu && previous.gpu.currentScale > 0) {
        const g = previous.gpu;
        apply(g.currentScale, {
          x: g.originX + g.currentVisX,
          y: g.originY + g.currentVisY,
          horizontalFraction: 0,
          verticalFraction: 0,
          viewportBounds: g.viewportBounds,
        }, false, g.spacing);
        return;
      }
      if (!options?.silent) updateControls();
    }

    function animateView(update, destination, preserveTransform) {
      stopZoom(preserveTransform ? { preserveTransform: true } : undefined);
      const timing = global.EditorMotion.timing(controls);
      if (!timing.duration || !global.KeyframeEffect || !global.Animation) { update(1); return; }
      const clock = new global.Animation(new global.KeyframeEffect(null, [], { ...timing, fill: 'both' }), document.timeline);
      zoom = { ...destination, clock };
      viewport.dataset.zoomTransition = 'true';
      clock.play();
      updateControls();
      function move() {
        const progress = clock.effect.getComputedTiming().progress ?? 0;
        if (progress >= 1) stopZoom({ silent: true });
        update(progress);
        if (zoom?.clock === clock) zoom.frame = global.requestAnimationFrame(move);
      }
      zoom.frame = global.requestAnimationFrame(move);
    }

    function chooseZoom(value, pointer) {
      stopDrag();
      const prevGpu = zoom?.gpu || null;
      const spacing = prevGpu ? prevGpu.spacing : viewportSpacing();
      const fit = value === 'fit';
      const nextScale = fit ? fittedScale(spacing) : Number(value) / 100;
      if (!fit && !fitting && nextScale === scale && !zoom) return;
      const timing = global.EditorMotion.timing(controls);
      if (!timing.duration || !global.KeyframeEffect || !global.Animation) {
        stopZoom({ commitCurrent: !!prevGpu });
        const anchor = anchorAt(pointer);
        if (fit) {
          fitting = true;
          apply(nextScale, null, true, spacing);
        } else {
          fitting = false;
          apply(nextScale, anchor, false, spacing);
        }
        return;
      }

      let baseScale, baseW, baseH, baseVisX, baseVisY;
      let startScale, startVisX, startVisY;
      let bounds, originX, originY, availableWidth, availableHeight, fitAvailableWidth, fitAvailableHeight;
      let anchor;
      if (prevGpu) {
        // 连续滚轮触发时复用已冻结的 GPU 图层基准，避免动画中途反复触发 SVG 布局重排。
        baseScale = prevGpu.baseScale;
        baseW = prevGpu.baseW;
        baseH = prevGpu.baseH;
        baseVisX = prevGpu.baseVisX;
        baseVisY = prevGpu.baseVisY;
        startScale = prevGpu.currentScale;
        startVisX = prevGpu.currentVisX;
        startVisY = prevGpu.currentVisY;
        bounds = prevGpu.viewportBounds;
        originX = prevGpu.originX;
        originY = prevGpu.originY;
        availableWidth = prevGpu.availableWidth;
        availableHeight = prevGpu.availableHeight;
        fitAvailableWidth = prevGpu.fitAvailableWidth;
        fitAvailableHeight = prevGpu.fitAvailableHeight;
        const px = pointer?.clientX ?? bounds.left + viewport.clientLeft + viewport.clientWidth / 2;
        const py = pointer?.clientY ?? bounds.top + viewport.clientTop + viewport.clientHeight / 2;
        const curW = width * startScale;
        const curH = height * startScale;
        anchor = {
          x: px, y: py,
          horizontalFraction: curW > 0 ? (px - (originX + startVisX)) / curW : 0.5,
          verticalFraction: curH > 0 ? (py - (originY + startVisY)) / curH : 0.5,
          viewportBounds: bounds,
        };
      } else {
        stopZoom();
        bounds = viewport.getBoundingClientRect();
        originX = bounds.left + viewport.clientLeft + spacing.paddingLeft;
        originY = bounds.top + viewport.clientTop + spacing.paddingTop;
        baseScale = scale;
        baseW = Math.max(1, pixelSize(width * baseScale));
        baseH = Math.max(1, pixelSize(height * baseScale));
        baseVisX = left - viewport.scrollLeft;
        baseVisY = top - viewport.scrollTop;
        startScale = baseScale;
        startVisX = baseVisX;
        startVisY = baseVisY;
        availableWidth = viewport.clientWidth - spacing.horizontalSpace;
        availableHeight = viewport.clientHeight - spacing.verticalSpace;
        fitAvailableWidth = viewport.offsetWidth - spacing.horizontalSpace - spacing.borderWidth;
        fitAvailableHeight = viewport.offsetHeight - spacing.verticalSpace - spacing.borderHeight;
        anchor = { ...anchorAt(pointer), viewportBounds: bounds };
        paper.style.transformOrigin = '0 0';
        paper.style.willChange = 'transform';
      }

      const toX = Math.max(0, fitAvailableWidth - width * nextScale) / 2;
      const toY = centeredTop(fitAvailableHeight, height * nextScale, spacing.rowButtonHeight);
      const gpu = {
        baseScale, baseW, baseH, baseVisX, baseVisY,
        currentScale: startScale, currentVisX: startVisX, currentVisY: startVisY,
        originX, originY, availableWidth, availableHeight, fitAvailableWidth, fitAvailableHeight,
        viewportBounds: bounds, spacing,
      };
      fitting = false;
      animateView(progress => {
        if (progress >= 1) {
          clearGpuTransform();
          if (fit) {
            fitting = true;
            apply(nextScale, null, true, spacing);
          } else {
            apply(nextScale, anchor, false, spacing);
          }
          return;
        }
        const curScale = interpolate(startScale, nextScale, progress);
        let visX, visY;
        if (fit) {
          visX = interpolate(startVisX, toX, progress);
          visY = interpolate(startVisY, toY, progress);
        } else {
          const curW = width * curScale;
          const curH = height * curScale;
          const hPos = positionForAnchor(anchor.x - originX, anchor.horizontalFraction, curW, availableWidth);
          const vPos = positionForAnchor(anchor.y - originY, anchor.verticalFraction, curH, availableHeight);
          visX = hPos.margin - hPos.scroll;
          visY = vPos.margin - vPos.scroll;
        }
        gpu.currentScale = curScale;
        gpu.currentVisX = visX;
        gpu.currentVisY = visY;
        const dx = visX - baseVisX;
        const dy = visY - baseVisY;
        const sx = (width * curScale) / baseW;
        const sy = (height * curScale) / baseH;
        // 缩放动画中间帧完全交给 GPU 合成层变换，结束后再一次性提交清晰矢量尺寸。
        paper.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})`;
      }, { value, targetScale: nextScale, gpu }, !!prevGpu);
    }

    function scrollHorizontally(distance) {
      if (zoom?.gpu) stopZoom({ commitCurrent: true });
      const availableWidth = viewport.clientWidth - viewportSpacing().horizontalSpace;
      const displayWidth = pixelSize(width * scale);
      const start = left - viewport.scrollLeft;
      const destination = positionForAnchor((zoom?.horizontalTarget ?? start) - distance, 0, displayWidth, availableWidth);
      const finish = destination.margin - destination.scroll;
      if (finish === (zoom?.horizontalTarget ?? start)) return;
      stopDrag();
      fitting = false;
      updateControls();
      animateView(progress => {
        const position = positionForAnchor(interpolate(start, finish, progress), 0, displayWidth, availableWidth);
        left = position.margin;
        placePaper();
        if (viewport.scrollLeft !== position.scroll) viewport.scrollLeft = position.scroll;
        if (progress >= 1) onChange();
      }, { horizontalTarget: finish });
    }

    function chooseAdjacent(direction) {
      const percent = (zoom?.targetScale ?? scale) * 100;
      const next = direction > 0 ? zoomStops.find(stop => stop > percent + 1e-8)
        : zoomStops.findLast(stop => stop < percent - 1e-8);
      if (next && width && !locked) chooseZoom(next);
    }

    function startDrag(event) {
      if (locked || drag || !width || event.isPrimary === false || event.pointerType === 'touch' || (event.button !== 0 && event.button !== 1)) return;
      // 左键仍优先用于编辑元素和操作按钮，按住滚轮可以在元素上平移。
      if (event.button === 0 && (event.shiftKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.('button, input, select, textarea, .row-handle, .element, [data-element-key], [data-station-id], [data-transfer-element]'))) return;
      stopZoom({ commitCurrent: true });
      event.preventDefault();
      event.stopPropagation();
      viewport.setPointerCapture(event.pointerId);
      const spacing = viewportSpacing();
      drag = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
        left: left - viewport.scrollLeft, top: top - viewport.scrollTop,
        availableWidth: viewport.clientWidth - spacing.horizontalSpace,
        availableHeight: viewport.clientHeight - spacing.verticalSpace,
        pendingX: event.clientX, pendingY: event.clientY, frame: 0,
      };
    }

    function paintDrag() {
      if (!drag) return;
      drag.frame = 0;
      const horizontalDistance = drag.pendingX - drag.x;
      const verticalDistance = drag.pendingY - drag.y;
      const horizontal = positionForAnchor(drag.left + horizontalDistance, 0, pixelSize(width * scale), drag.availableWidth);
      const vertical = positionForAnchor(drag.top + verticalDistance, 0, pixelSize(height * scale), drag.availableHeight);
      if (fitting) {
        fitting = false;
        updateControls();
      }
      left = horizontal.margin;
      top = vertical.margin;
      placePaper();
      if (viewport.scrollLeft !== horizontal.scroll) viewport.scrollLeft = horizontal.scroll;
      if (viewport.scrollTop !== vertical.scroll) viewport.scrollTop = vertical.scroll;
    }

    function moveDrag(event) {
      if (drag?.pointer !== event.pointerId) return;
      const horizontalDistance = event.clientX - drag.x;
      const verticalDistance = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(horizontalDistance, verticalDistance) < 5) return;
      drag.moved = true;
      drag.pendingX = event.clientX;
      drag.pendingY = event.clientY;
      viewport.dataset.dragging = 'true';
      if (typeof global.requestAnimationFrame === 'function') {
        if (!drag.frame) drag.frame = global.requestAnimationFrame(paintDrag);
      } else {
        paintDrag();
      }
    }

    function stopDrag(event) {
      if (!drag || (event && drag.pointer !== event.pointerId)) return;
      const finished = drag;
      if (finished.frame) {
        global.cancelAnimationFrame?.(finished.frame);
        finished.frame = 0;
        paintDrag();
      }
      const { pointer, moved } = finished;
      drag = null;
      if (viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
      delete viewport.dataset.dragging;
      if (!moved) return;
      onChange();
      // 指针释放后浏览器还会发出单击，避免把一次拖动当作空白处取消选择。
      suppressClick = true;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => { suppressClick = false; }, 0);
    }

    function toggleLock() {
      stopZoom({ commitCurrent: true });
      stopDrag();
      if (!locked) {
        const spacing = viewportSpacing();
        const scrollbarWidth = viewport.offsetWidth - viewport.clientWidth - spacing.borderWidth;
        const scrollbarHeight = viewport.offsetHeight - viewport.clientHeight - spacing.borderHeight;
        lockedScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
        // 隐藏滚动条时保留它原先占用的空间，避免视图在锁定瞬间跳动。
        viewport.style.paddingRight = (spacing.paddingRight + scrollbarWidth) + 'px';
        viewport.style.paddingBottom = (spacing.paddingBottom + scrollbarHeight) + 'px';
      } else {
        lockedScroll = null;
        viewport.style.paddingRight = viewport.style.paddingBottom = '';
      }
      locked = !locked;
      updateControls();
      if (locked) onChange();
      else refresh();
    }

    lock.addEventListener('click', toggleLock);
    smaller.addEventListener('click', () => chooseAdjacent(-1));
    larger.addEventListener('click', () => chooseAdjacent(1));
    zoomMenu.addEventListener('change', () => {
      if (locked || !width || !height) return;
      if (zoomMenu.value === 'fit' || zoomStops.includes(Number(zoomMenu.value))) chooseZoom(zoomMenu.value);
    });
    viewport.addEventListener('pointerdown', startDrag, true);
    viewport.addEventListener('pointermove', moveDrag);
    viewport.addEventListener('pointerup', stopDrag);
    viewport.addEventListener('pointercancel', stopDrag);
    viewport.addEventListener('lostpointercapture', stopDrag);
    viewport.addEventListener('scroll', () => {
      if (!lockedScroll) return;
      if (viewport.scrollLeft !== lockedScroll.left) viewport.scrollLeft = lockedScroll.left;
      if (viewport.scrollTop !== lockedScroll.top) viewport.scrollTop = lockedScroll.top;
    }, { passive: true });
    viewport.addEventListener('click', event => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    viewport.addEventListener('dblclick', event => {
      if (locked || !width || !height || suppressClick || event.defaultPrevented || event.button !== 0 ||
          event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target !== viewport && event.target !== stage) return;
      // 指针捕获会把牌面内的单击也交给预览区，因此仍需按点击位置判断。
      const bounds = paper.getBoundingClientRect();
      if (event.clientX >= bounds.left && event.clientX < bounds.right && event.clientY >= bounds.top && event.clientY < bounds.bottom) return;
      event.preventDefault();
      chooseZoom('fit');
    });
    viewport.addEventListener('auxclick', event => {
      if (event.button === 1) event.preventDefault();
    });
    viewport.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey || event.defaultPrevented || !event.cancelable || !width || !height) return;
      if (!event.deltaY && !event.deltaX) return;
      event.preventDefault();
      if (locked) return;
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        scrollHorizontally(wheelDistance(event.deltaX || event.deltaY, event.deltaMode, viewport.clientWidth));
        return;
      }
      const pendingScale = zoom?.targetScale ?? scale;
      const nextScale = scaleFromWheel(pendingScale, event, viewport.clientHeight);
      if (nextScale !== pendingScale) chooseZoom(nextScale * 100, event);
    }, { passive: false });
    function touchMetrics(touches) {
      const a = touches[0], b = touches[1];
      return {
        distance: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
      };
    }

    function clearPinchTransform() {
      paper.style.transform = '';
      paper.style.transformOrigin = '';
      paper.style.willChange = '';
    }

    function paintPinchPreview() {
      if (!pinch) return;
      pinch.frame = 0;
      const ratio = pinch.currentScale / pinch.startScale;
      const dx = pinch.currentX - (pinch.paperLeft + pinch.horizontalFraction * pinch.paperWidth * ratio);
      const dy = pinch.currentY - (pinch.paperTop + pinch.verticalFraction * pinch.paperHeight * ratio);
      // 捏合过程中只改 GPU transform，松手后再一次性按最终像素重排 SVG，避免移动端 120Hz 矢量重栅格掉帧。
      paper.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${ratio.toFixed(4)})`;
      const percent = pinch.currentScale < minimumScale
        ? Number((pinch.currentScale * 100).toPrecision(3))
        : Math.round(pinch.currentScale * 100);
      if (percent !== pinch.lastPercent && typeof global.CustomEvent === 'function' && typeof viewport.dispatchEvent === 'function') {
        pinch.lastPercent = percent;
        viewport.dispatchEvent(new global.CustomEvent('preview-zoom-change', {
          detail: { scale: pinch.currentScale, percent, fitting: false, locked },
        }));
      }
    }

    function onPinchTouchMove(event) {
      if (!pinch || locked || event.touches.length !== 2) return;
      const metrics = touchMetrics(event.touches);
      if (!(metrics.distance > 0)) return;
      if (event.cancelable) event.preventDefault();
      fitting = false;
      pinch.currentScale = scaleFromPinch(pinch.startScale, pinch.startDistance, metrics.distance);
      pinch.currentX = metrics.x;
      pinch.currentY = metrics.y;
      if (!pinch.frame) pinch.frame = global.requestAnimationFrame(paintPinchPreview);
    }

    viewport.addEventListener('touchstart', event => {
      if (locked || !width || !height || event.touches.length !== 2) return;
      const metrics = touchMetrics(event.touches);
      if (!(metrics.distance > 0)) return;
      stopZoom({ commitCurrent: true });
      stopDrag();
      const bounds = paper.getBoundingClientRect();
      const horizontalFraction = bounds.width > 0 ? (metrics.x - bounds.left) / bounds.width : 0.5;
      const verticalFraction = bounds.height > 0 ? (metrics.y - bounds.top) / bounds.height : 0.5;
      paper.style.transformOrigin = '0 0';
      paper.style.willChange = 'transform';
      pinch = {
        startScale: scale,
        currentScale: scale,
        startDistance: metrics.distance,
        horizontalFraction,
        verticalFraction,
        paperLeft: bounds.left,
        paperTop: bounds.top,
        paperWidth: bounds.width,
        paperHeight: bounds.height,
        currentX: metrics.x,
        currentY: metrics.y,
        lastPercent: -1,
        frame: 0,
      };
      // 仅在双指捏合期间挂非被动 touchmove，确保平时单指滚动由浏览器合成线程零阻塞处理。
      viewport.addEventListener('touchmove', onPinchTouchMove, { passive: false });
      if (event.cancelable) event.preventDefault();
    }, { passive: false });

    function stopPinch(event) {
      if (!pinch) return;
      if (event && event.touches && event.touches.length >= 2) return;
      const finished = pinch;
      pinch = null;
      viewport.removeEventListener('touchmove', onPinchTouchMove);
      if (finished.frame) global.cancelAnimationFrame(finished.frame);
      clearPinchTransform();
      apply(finished.currentScale, {
        x: finished.currentX,
        y: finished.currentY,
        horizontalFraction: finished.horizontalFraction,
        verticalFraction: finished.verticalFraction,
      });
      suppressClick = true;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => { suppressClick = false; }, 120);
    }

    viewport.addEventListener('touchend', stopPinch, { passive: true });
    viewport.addEventListener('touchcancel', stopPinch, { passive: true });

    function runResizeRefresh() {
      resizeTimer = 0;
      const w = viewport.offsetWidth;
      const h = viewport.offsetHeight;
      if (w === lastViewportW && h === lastViewportH) return;
      lastViewportW = w;
      lastViewportH = h;
      refresh();
    }

    function handleResize() {
      // 浏览器中放到紧随其后的宏任务执行：既杜绝 ResizeObserver 循环告警，又能赶在下一帧绘制前及时更新尺寸；Node 单元测试同步执行。
      if (typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof global.setTimeout === 'function') {
        if (!resizeTimer) resizeTimer = global.setTimeout(runResizeRefresh, 0);
        return;
      }
      runResizeRefresh();
    }

    if (global.ResizeObserver) new global.ResizeObserver(handleResize).observe(viewport);
    else global.addEventListener('resize', handleResize);

    function resetInteraction() {
      stopZoom();
      stopDrag();
      if (pinch) {
        viewport.removeEventListener('touchmove', onPinchTouchMove);
        if (pinch.frame) global.cancelAnimationFrame(pinch.frame);
        pinch = null;
        clearPinchTransform();
      }
      clearTimeout(clickTimer);
      suppressClick = false;
    }

    function resetForProject() {
      resetInteraction();
      fitting = true;
      locked = false;
      lockedScroll = null;
      viewport.style.paddingRight = viewport.style.paddingBottom = '';
      viewport.scrollLeft = viewport.scrollTop = 0;
      updateControls();
    }

    function fit() {
      if (!locked && width && height) chooseZoom('fit');
    }

    function setZoom(value) {
      if (locked || !width || !height) return;
      if (value === 'fit' || (Number.isFinite(Number(value)) && Number(value) >= minimumScale * 100 && Number(value) <= maximumScale * 100)) {
        chooseZoom(value);
      }
    }

    function getState() {
      const activeScale = zoom?.targetScale ?? scale;
      const percent = activeScale < minimumScale ? Number((activeScale * 100).toPrecision(3)) : Math.round(activeScale * 100);
      return {
        scale: activeScale,
        percent,
        fitting: fitting || zoom?.value === 'fit',
        locked,
      };
    }

    return {
      refresh,
      resetInteraction,
      resetForProject,
      fit,
      zoomIn: () => chooseAdjacent(1),
      zoomOut: () => chooseAdjacent(-1),
      setZoom,
      toggleLock,
      getState,
      getScale: () => scale,
    };
  }

  global.PreviewZoom = { create, fitScale, scaleFromWheel, scaleFromPinch, positionForAnchor };
})(typeof window !== 'undefined' ? window : globalThis);
