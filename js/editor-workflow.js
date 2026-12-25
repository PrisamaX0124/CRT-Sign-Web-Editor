(function (global) {
  'use strict';

  const fields = {
    guidance: ['color', 'textColor', 'backgroundColor', 'blockColor', 'bold', 'align', 'padding',
      'nameSink', 'scaleRatio', 'widthRatio', 'heightRatio', 'thicknessRatio'],
    transfer: ['color', 'largeName', 'linePattern'],
    platform: ['color', 'background', 'muted', 'fontScale', 'linePattern'],
  };
  const guidanceTypeLabels = {
    'bilingual-text': '双语文本',
    'small-bilingual-text': '小号双语文本',
    'big-number': '大文本',
    'number-line': '数字线路',
    'text-line': '文本线路',
    'entrance': '出入口',
    'exit': '出口',
    'arrow': '箭头',
    'icon': '图标',
    'divider': '分隔线',
    'space': '空白占位',
  };
  const reviewScopes = {
    guidance: '已检查空行、中英文与编号完整性，以及元素缩放比例。',
    platform: '已检查全线站点编号、中英文站名，以及本站开通状态。',
    transfer: '已检查当前版式可见线路的中英文名称。',
  };
  let copied;

  function style(editor, source) {
    const values = source.props || source;
    return structuredClone(Object.fromEntries(fields[editor].filter(key => Object.hasOwn(values, key))
      .map(key => [key, values[key]])));
  }

  function styleTypeLabel(editor, type) {
    if (editor === 'guidance') return guidanceTypeLabels[type] || '元素';
    if (editor === 'transfer') return '线路色带';
    return '整牌';
  }

  function styleItems(editor, source, apply) {
    const type = source.type || editor;
    const typeLabel = styleTypeLabel(editor, type);
    const canPaste = copied?.type === type;
    const pasteTitle = canPaste
      ? '应用已复制的' + typeLabel + '样式（保留文字与编号）'
      : (copied ? '已复制「' + copied.typeLabel + '」样式，仅可粘贴到同类对象' : '请先复制样式');
    return [
      {
        id: 'copy-style',
        label: '复制样式',
        icon: 'copy-style',
        title: '复制当前' + typeLabel + '的外观样式',
        action() {
          copied = { type, typeLabel, values: style(editor, source) };
          global.EditorNotifications?.show('已复制' + typeLabel + '样式', 'success');
        },
      },
      {
        id: 'paste-style',
        label: '粘贴样式',
        icon: 'paste-style',
        disabled: !canPaste,
        title: pasteTitle,
        action() {
          if (copied?.type !== type) return;
          const result = apply(structuredClone(copied.values));
          if (result === false) global.EditorNotifications?.show('当前样式相同，未作更改', 'information');
          else global.EditorNotifications?.show('已粘贴样式', 'success');
        },
      },
    ];
  }

  function inspectDetails(editor, project, layout) {
    const items = [];
    if (editor === 'platform') {
      const codes = new Map();
      const entries = (project.stations || []).map((station, index) => ({ station, prefix: '第 ' + (index + 1) + ' 站' }));
      (project.branches || []).forEach(branch => {
        (branch.stations || []).forEach((station, index) => {
          entries.push({ station, prefix: branch.name + ' 第 ' + (index + 1) + ' 站' });
        });
      });
      entries.forEach(({ station, prefix }) => {
        const name = (station.zh || '').trim();
        const location = name ? prefix + ' · ' + name : prefix;
        const code = (station.code || '').trim();
        const target = station.id ? { kind: 'station', id: station.id } : null;
        if (!code) {
          items.push({ message: prefix + '没有编号', location, detail: '缺少站点编号', target });
        } else if (codes.has(code)) {
          const detail = '与' + codes.get(code) + '编号相同（' + code + '）';
          items.push({ message: prefix + detail, location, detail, target });
        } else {
          codes.set(code, prefix);
        }
        if (!name) items.push({ message: prefix + '没有中文站名', location, detail: '缺少中文站名', target });
        if (!(station.en || '').trim()) items.push({ message: prefix + '没有英文站名', location, detail: '缺少英文站名', target });
        if (station.id === project.currentId && station.unopened) {
          items.push({ message: prefix + '设为本站，但尚未开通', location, detail: '设为本站，但标记为暂未开通', target });
        }
      });
    } else if (editor === 'transfer') {
      global.TransferState.groups(project).flatMap(group => group.lines).forEach((line, index) => {
        const prefix = '第 ' + (index + 1) + ' 条线路';
        const name = (line.line || line.name || '').trim();
        const location = name ? prefix + ' · ' + name : prefix;
        const target = line.identifier ? { kind: 'line', id: line.identifier } : null;
        if (!line.line && !line.englishName) {
          items.push({ message: prefix + '没有名称', location, detail: '缺少线路名称', target });
        } else if (!line.number && !line.englishName) {
          items.push({ message: prefix + '没有英文名称', location, detail: '文字线路缺少英文名称', target });
        }
      });
    } else {
      (project.rows || []).forEach((row, index) => {
        const rowPrefix = '第 ' + (index + 1) + ' 行';
        const rowTarget = row.id ? { kind: 'row', id: row.id } : null;
        if (!row.elements.some(element => element.type !== 'space')) {
          items.push({ message: rowPrefix + '没有内容', location: rowPrefix, detail: '此行尚无元素内容', target: rowTarget });
        }
        const shrunkIndex = layout?.rows?.[index]?.elements?.findIndex(slot => slot.scale < 0.8) ?? -1;
        if (shrunkIndex >= 0) {
          const shrunkElement = row.elements[shrunkIndex];
          const shrunkTarget = shrunkElement?.id ? { kind: 'element', id: shrunkElement.id } : rowTarget;
          items.push({
            message: rowPrefix + '有元素缩小到了原尺寸的 80% 以下',
            location: rowPrefix,
            detail: '有元素缩小到了原尺寸的 80% 以下',
            target: shrunkTarget,
          });
        }
        row.elements.forEach((element, position) => {
          const { type, props } = element;
          const itemPrefix = rowPrefix + '第 ' + (position + 1) + ' 个元素';
          const typeLabel = guidanceTypeLabels[type] || ('元素 ' + (position + 1));
          const location = rowPrefix + ' · ' + typeLabel + '（#' + (position + 1) + '）';
          const target = element.id ? { kind: 'element', id: element.id } : rowTarget;
          if ('textEn' in props && !props.textEn.trim()) items.push({ message: itemPrefix + '没有英文', location, detail: '缺少英文内容', target });
          if ('textZh' in props && !props.textZh.trim()) items.push({ message: itemPrefix + '没有中文', location, detail: '缺少中文内容', target });
          if ('text' in props && !props.text.trim()) items.push({ message: itemPrefix + '没有文字', location, detail: '缺少文字内容', target });
          if ('code' in props && !props.code.trim()) {
            items.push({ message: itemPrefix + '没有编号', location, detail: type === 'entrance' ? '缺少出入口编号' : '缺少出口编号', target });
          }
          if (type === 'number-line' && props.lines.some(line => !line.number.trim())) {
            items.push({ message: itemPrefix + '没有线路编号', location, detail: '存在空线路编号', target });
          }
        });
      });
    }
    return items;
  }

  function inspect(editor, project, layout) {
    return inspectDetails(editor, project, layout).map(item => item.message);
  }

  function syncTrigger(button, count, options) {
    if (!button) return;
    const hasWarnings = count > 0;
    const compact = Boolean(options?.compact);
    const sig = count + ':' + (compact ? '1' : '0');
    if (button._reviewTriggerSig === sig) return;
    button._reviewTriggerSig = sig;
    const badgeText = hasWarnings
      ? (compact ? count + ' 处' : count + ' 处待确认')
      : (compact ? '' : '已通过');
    const titleText = compact ? (hasWarnings ? '检查' : '检查通过') : '导出前检查';
    const fullLabel = hasWarnings ? '导出前检查，' + count + ' 处待确认' : '导出前检查，未发现问题';
    button.classList?.toggle('has-warnings', hasWarnings);
    if (button.dataset) {
      button.dataset.reviewState = hasWarnings ? 'warning' : 'ok';
      button.dataset.reviewCount = String(count);
    }
    button.setAttribute?.('aria-label', fullLabel);
    button.title = hasWarnings ? '导出前检查：' + count + ' 处待确认，点击查看详情' : '导出前检查：未发现问题，点击查看详情';
    if (typeof button.replaceChildren === 'function' && typeof document !== 'undefined') {
      const icon = document.createElement('span');
      icon.className = 'export-review-icon';
      icon.setAttribute('aria-hidden', 'true');
      const title = document.createElement('span');
      title.className = 'export-review-title';
      title.textContent = titleText;
      const nodes = [icon, title];
      if (badgeText) {
        const badge = document.createElement('span');
        badge.className = 'export-review-badge';
        badge.textContent = badgeText;
        nodes.push(badge);
      }
      if (!compact) {
        const chevron = document.createElement('span');
        chevron.className = 'export-review-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        nodes.push(chevron);
      }
      button.replaceChildren(...nodes);
    } else {
      button.textContent = hasWarnings ? '导出前检查 · ' + count + ' 处待确认' : '导出前检查 · 未发现问题';
    }
  }

  function locateTarget(editor, target) {
    if (!target || typeof document === 'undefined') return;
    const closeMobileExport = document.querySelector('.ml-export-sheet:not([hidden]) .ml-sheet-close');
    if (closeMobileExport) closeMobileExport.click();
    if (editor === 'platform' && target.kind === 'station') {
      global.App?.select?.(target.id);
      global.EditorPanels?.expand?.('platform-properties');
      document.querySelector('#platform-properties [data-property-tab-button="edit"]')?.click?.();
      document.querySelector('#station-list [data-id="' + target.id + '"]')?.scrollIntoView?.({ block: 'nearest' });
    } else if (editor === 'transfer' && target.kind === 'line') {
      const lineBtn = document.querySelector('#transfer-groups [data-select-transfer="line:' + target.id + '"]')
        || document.querySelector('#transfer-sign [data-transfer-element="line:' + target.id + '"]');
      lineBtn?.dispatchEvent?.(new MouseEvent('click', { bubbles: true }));
      global.EditorPanels?.expand?.('transfer-properties');
      document.querySelector('#transfer-properties [data-property-tab-button="edit"]')?.click?.();
    } else if (editor === 'guidance') {
      if (target.kind === 'element') {
        global.App?.select?.(target.id);
        global.EditorPanels?.expand?.('right-panel');
        document.querySelector('#right-panel [data-property-tab-button="edit"]')?.click?.();
        document.querySelector('#sign-svg g.element[data-element-id="' + target.id + '"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      } else if (target.kind === 'row') {
        global.App?.select?.(null);
        document.querySelector('#sign-svg [data-row-id="' + target.id + '"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    }
  }

  function openReviewDialog(editor, items) {
    document.querySelector?.('.export-review-dialog')?.remove?.();
    const hasWarnings = items.length > 0;
    const dialog = document.createElement('dialog');
    dialog.className = 'export-review-dialog';
    dialog.setAttribute('aria-label', '导出前检查');
    if (dialog.dataset) dialog.dataset.reviewState = hasWarnings ? 'warning' : 'ok';

    const header = document.createElement('header');
    header.className = 'export-review-header';
    const headingGroup = document.createElement('div');
    headingGroup.className = 'export-review-heading-group';
    const statusBadge = document.createElement('span');
    statusBadge.className = 'export-review-status-icon';
    statusBadge.setAttribute('aria-hidden', 'true');
    const titleWrap = document.createElement('div');
    titleWrap.className = 'export-review-title-wrap';
    const heading = document.createElement('h2');
    heading.textContent = hasWarnings ? '导出前检查 · ' + items.length + ' 处待确认' : '导出前检查';
    const summary = document.createElement('p');
    summary.className = 'export-review-summary';
    summary.textContent = hasWarnings ? '点击下方条目可快速定位到对应内容' : '当前牌面未发现常见问题，可直接导出';
    titleWrap.append(heading, summary);
    headingGroup.append(statusBadge, titleWrap);

    const closeIcon = document.createElement('button');
    closeIcon.type = 'button';
    closeIcon.className = 'dialog-close';
    closeIcon.setAttribute('data-control-icon', 'close');
    closeIcon.setAttribute('aria-label', '关闭导出前检查');
    closeIcon.onclick = () => dialog.close();
    header.append(headingGroup, closeIcon);

    const body = document.createElement('div');
    body.className = 'export-review-body';
    if (hasWarnings) {
      const list = document.createElement('ul');
      list.className = 'export-review-list';
      for (const entry of items) {
        const li = document.createElement('li');
        const row = document.createElement(entry.target ? 'button' : 'div');
        row.className = 'export-review-item';
        if (entry.target) {
          row.type = 'button';
          row.onclick = () => {
            dialog.close();
            dialog.remove();
            locateTarget(editor, entry.target);
          };
        }
        const dot = document.createElement('span');
        dot.className = 'export-review-item-dot';
        dot.setAttribute('aria-hidden', 'true');
        const content = document.createElement('span');
        content.className = 'export-review-item-content';
        const location = document.createElement('span');
        location.className = 'export-review-item-location';
        location.textContent = entry.location;
        const detail = document.createElement('span');
        detail.className = 'export-review-item-detail';
        detail.textContent = entry.detail;
        content.append(location, detail);
        row.append(dot, content);
        if (entry.target) {
          const action = document.createElement('span');
          action.className = 'export-review-item-locate';
          action.textContent = '定位';
          row.append(action);
        }
        li.append(row);
        list.append(li);
      }
      body.append(list);
    } else {
      const empty = document.createElement('div');
      empty.className = 'export-review-empty';
      const emblem = document.createElement('span');
      emblem.className = 'export-review-empty-icon';
      emblem.setAttribute('aria-hidden', 'true');
      const strong = document.createElement('strong');
      strong.textContent = '未发现问题';
      const note = document.createElement('p');
      note.textContent = reviewScopes[editor] || '未发现需要确认的问题。';
      empty.append(emblem, strong, note);
      body.append(empty);
    }

    const footer = document.createElement('footer');
    footer.className = 'export-review-footer';
    const description = document.createElement('p');
    description.className = 'export-review-note';
    description.textContent = '检查仅供参考，不会阻止导出。';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-primary export-review-close';
    close.textContent = '返回编辑器';
    close.onclick = () => dialog.close();
    footer.append(description, close);

    dialog.append(header, body, footer);
    dialog.addEventListener?.('click', event => {
      if (event.target === dialog) dialog.close();
    });
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }

  function review(editor, project, layout) {
    const button = document.getElementById(editor + '-review');
    if (!button) return;
    const items = inspectDetails(editor, project, layout);
    syncTrigger(button, items.length, { compact: true });
    const mobileButton = document.querySelector?.('[data-ml-review]');
    if (mobileButton && !mobileButton.closest?.('.ml-export-sheet[hidden]')) {
      syncTrigger(mobileButton, items.length, { compact: false });
    }
    button.onclick = () => openReviewDialog(editor, items);
  }

  global.EditorWorkflow = { style, styleItems, inspect, inspectDetails, review, syncTrigger };
})(globalThis);
