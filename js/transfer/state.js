(function (global) {
  'use strict';

  const core = global.SignCore;
  const patterns = global.PlatformPatterns;
  const directions = global.SignDirections.names;
  const modeNames = Object.freeze({
    guidance: '版式 A',
    separate: '版式 B',
  });
  const arrangements = {
    guidance: { '1': [1], '2': [2] },
    separate: { '1': [1], '1+1': [1, 1], '1+2': [1, 2], '2+1': [2, 1] },
  };
  const defaultArrangements = { guidance: '2', separate: '1+1' };
  const defaultDirections = { guidance: { upper: 'up' }, separate: { upper: 'left', lower: 'right' } };
  const alignmentNames = Object.freeze({ left: '左对齐', center: '居中', right: '右对齐' });
  const arrowPositionNames = Object.freeze({ left: '箭头在左', right: '箭头在右' });
  const defaultAlignments = {
    '1+1': { upper: 'center', lower: 'center' },
    '1+2': { upper: 'left', lower: 'right' },
    '2+1': { upper: 'left', lower: 'right' },
  };
  const defaultArrowPositions = { upper: 'left', lower: 'right' };
  const minimumWidth = 192;
  const maximumWidth = 6144;
  const maximumFrameWidth = 512;
  const defaultLines = [
    { identifier: 'first', name: '1' },
    { identifier: 'second', name: '10' },
    { identifier: 'third', name: '6' },
  ];

  function lineName(name) {
    return name.normalize('NFKC').trim().replace(/^([0-9]+)\s*号线$/, '$1');
  }

  function choice(value, options, fallback) {
    return typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback;
  }

  function isBoardPalette(value) {
    return typeof value === 'string' && (core.isPalette(value) || /^custom-[\w-]{1,80}$/.test(value));
  }

  function cleanLineText(value, maximumLength, fallback = '') {
    return typeof value === 'string'
      ? Array.from(value.replace(/[\u0000-\u001f]/g, '')).slice(0, maximumLength).join('')
      : fallback;
  }

  function cleanLine(value, fallback, city) {
    const saved = value || {};
    const name = cleanLineText(saved.name, 40, fallback.name);
    return {
      identifier: fallback.identifier,
      name,
      englishName: cleanLineText(saved.englishName, 80),
      largeName: saved.largeName === true,
      color: core.normalizeHex(saved.color) || core.lineColorFor(lineName(name), city)?.bg || '#424A52',
      linePattern: patterns.settings(saved.linePattern),
    };
  }

  function cleanGroupSettings(saved, defaults, options) {
    return Object.fromEntries(Object.entries(defaults).map(([arrangement, groups]) => [
      arrangement, Object.fromEntries(Object.entries(groups).map(([group, fallback]) => [
        group, choice(saved?.[arrangement]?.[group], options, fallback),
      ])),
    ]));
  }

  function defaultArrowPosition(direction, group) {
    if (direction.includes('left')) return 'left';
    if (direction.includes('right')) return 'right';
    return defaultArrowPositions[group];
  }

  function cleanBoard(mode, value = {}) {
    const city = isBoardPalette(value.city) ? value.city : 'chongqing';
    const groupDirections = Object.fromEntries(Object.entries(defaultDirections[mode]).map(([group, direction]) =>
      [group, choice(value.directions?.[group], directions, direction)],
    ));
    const current = {
      arrangement: choice(value.arrangement, arrangements[mode], defaultArrangements[mode]),
      width: Number.isFinite(value.width) ? Math.round(core.clamp(value.width, minimumWidth, maximumWidth)) : 768,
      frameWidth: Number.isFinite(value.frameWidth) ? Math.round(core.clamp(value.frameWidth, 0, maximumFrameWidth)) : 0,
      frameColor: core.normalizeHex(value.frameColor) || core.SIGN_FRAME_COLOR,
      city,
      directions: groupDirections,
      lines: defaultLines.slice(0, mode === 'guidance' ? 2 : 3)
        .map((line, index) => cleanLine(value.lines?.[index], line, city)),
    };
    if (mode === 'separate') {
      current.alignments = cleanGroupSettings(value.alignments, defaultAlignments, alignmentNames);
      current.arrowPositions = cleanGroupSettings(value.arrowPositions, {
        '1+1': {
          upper: defaultArrowPosition(groupDirections.upper, 'upper'),
          lower: defaultArrowPosition(groupDirections.lower, 'lower'),
        },
        '1+2': defaultArrowPositions,
        '2+1': defaultArrowPositions,
      }, arrowPositionNames);
    }
    return current;
  }

  function create() {
    return cleanProject({});
  }

  function board(project) {
    return project.boards[project.mode];
  }

  function replaceBoard(project, current) {
    return { ...project, boards: { ...project.boards, [project.mode]: current } };
  }

  function cleanProject(value) {
    return {
      kind: 'transfer-sign',
      version: 2,
      mode: choice(value.mode, modeNames, 'guidance'),
      boards: {
        guidance: cleanBoard('guidance', value.boards?.guidance || {}),
        separate: cleanBoard('separate', value.boards?.separate || {}),
      },
    };
  }

  function settings(project, changes) {
    const { mode, ...boardChanges } = changes;
    const selected = choice(mode, modeNames, project.mode);
    const nextProject = selected === project.mode ? project : { ...project, mode: selected };
    if (!Object.keys(boardChanges).length) return nextProject;
    const previous = board(nextProject);
    const next = cleanBoard(selected, { ...previous, ...boardChanges });
    next.lines = next.city === previous.city ? previous.lines : previous.lines.map(line => ({
        ...line, color: core.lineColorFor(lineName(line.name), next.city)?.bg || line.color,
    }));
    return replaceBoard(nextProject, next);
  }

  function changeLine(project, identifier, changes) {
    const current = board(project);
    const index = current.lines.findIndex(line => line.identifier === identifier);
    if (index < 0) return project;
    const previous = current.lines[index];
    const line = cleanLine({ ...previous, ...changes }, defaultLines[index], current.city);
    if (lineName(previous.name) !== lineName(line.name) && !Object.hasOwn(changes, 'color')) {
      line.color = core.lineColorFor(lineName(line.name), current.city)?.bg || line.color;
    }
    const lines = current.lines.slice();
    lines[index] = line;
    return replaceBoard(project, { ...current, lines });
  }

  function changeDirection(project, group, direction) {
    const current = board(project);
    if (!choice(group, current.directions, null) || !choice(direction, directions, null)) return project;
    return replaceBoard(project, { ...current, directions: { ...current.directions, [group]: direction } });
  }

  function changeGroupSetting(project, field, group, value, options) {
    const current = board(project);
    const arrangement = current.arrangement;
    const settings = current[field];
    const previous = settings?.[arrangement];
    if (!previous || !choice(group, previous, null) || !choice(value, options, null) || previous[group] === value) return project;
    return replaceBoard(project, {
      ...current, [field]: { ...settings, [arrangement]: { ...previous, [group]: value } },
    });
  }

  function changeAlignment(project, group, alignment) {
    return changeGroupSetting(project, 'alignments', group, alignment, alignmentNames);
  }

  function changeArrowPosition(project, group, position) {
    return changeGroupSetting(project, 'arrowPositions', group, position, arrowPositionNames);
  }

  function displayLine(project, line) {
    const name = lineName(line.name);
    return { ...line, line: name, number: /^[0-9]+$/.test(name) ? name : null,
      englishName: line.englishName.trim(), city: board(project).city };
  }

  function groups(project) {
    const current = board(project);
    let start = 0;
    return arrangements[project.mode][current.arrangement].map((count, index) => {
      const identifier = index === 0 ? 'upper' : 'lower';
      const lines = current.lines.slice(start, start + count).map(line => displayLine(project, line));
      start += count;
      const direction = current.directions[identifier];
      return { identifier, direction, alignment: current.alignments?.[current.arrangement]?.[identifier],
        arrowPosition: current.arrowPositions?.[current.arrangement]?.[identifier] ?? defaultArrowPosition(direction, identifier),
        lines };
    });
  }

  function deserialize(source) {
    const value = JSON.parse(source);
    if (value?.kind !== 'transfer-sign' || ![1, 2].includes(value.version)) {
      throw new Error('无法读取换乘标识项目');
    }
    return core.restoreProjectPresets(restoreProject(value), value.presets, item => deserialize(JSON.stringify(item)));
  }

  function restoreProject(value) {
    if (value.version === 2) return cleanProject(value);
    const lines = [0, 1].map(index => ({ ...value.lines?.[index], linePattern: value.linePattern }));
    return cleanProject({
      mode: value.mode,
      boards: {
        guidance: { ...value, lines, arrangement: value.lineCount === 1 ? '1' : '2', directions: { upper: value.direction } },
        separate: { ...value, lines, arrangement: value.lineCount === 1 ? '1' : '1+1',
          directions: { upper: value.lines?.[0]?.direction, lower: value.lines?.[1]?.direction } },
      },
    });
  }

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function validPattern(value) {
    if (!isRecord(value)) return false;
    const cleaned = patterns.settings(value);
    return ['enabled', 'source', 'size', 'opacity', 'image'].every(field =>
      !Object.hasOwn(value, field) || value[field] === cleaned[field] ||
      (field === 'source' && value.source === 'line-1-alternate' && cleaned.source === 'line-1'));
  }

  function validateLine(line, label, legacy = false) {
    if (!isRecord(line) || line.name !== cleanLineText(line.name, 40) ||
        ((!legacy || Object.hasOwn(line, 'color')) && !core.normalizeHex(line.color)) ||
        (Object.hasOwn(line, 'englishName') && line.englishName !== cleanLineText(line.englishName, 80)) ||
        (Object.hasOwn(line, 'largeName') && typeof line.largeName !== 'boolean')) {
      throw new Error(label + '的名称或颜色有误');
    }
    if (Object.hasOwn(line, 'linePattern') && !validPattern(line.linePattern)) {
      throw new Error(label + '的底纹有误');
    }
    if (legacy && Object.hasOwn(line, 'direction') && !choice(line.direction, directions, false)) {
      throw new Error(label + '的箭头方向有误');
    }
  }

  function validGroupSettings(value, options) {
    return isRecord(value) && Object.entries(value).every(([arrangement, groups]) =>
      Object.hasOwn(defaultAlignments, arrangement) && isRecord(groups) &&
      Object.entries(groups).every(([group, setting]) => Object.hasOwn(defaultArrowPositions, group) && choice(setting, options, false)));
  }

  function validWidth(value) {
    return Number.isInteger(value) && value >= minimumWidth && value <= maximumWidth;
  }

  function validateBoard(value, mode, lineCount) {
    const name = modeNames[mode];
    if (!isRecord(value)) throw new Error('缺少版式设置：' + name);
    if (!choice(value.arrangement, arrangements[mode], false)) throw new Error(name + '的排列方式有误');
    if (!validWidth(value.width)) throw new Error(name + '的宽度有误');
    if (Object.hasOwn(value, 'frameWidth') &&
        (!Number.isInteger(value.frameWidth) || value.frameWidth < 0 || value.frameWidth > maximumFrameWidth)) {
      throw new Error(name + '的灰框宽度有误');
    }
    if (Object.hasOwn(value, 'frameColor') && !core.normalizeHex(value.frameColor)) throw new Error(name + '的灰框颜色有误');
    if (!isBoardPalette(value.city)) throw new Error(name + '的色板有误');
    if (!isRecord(value.directions) || !Object.keys(defaultDirections[mode]).every(group => choice(value.directions[group], directions, false))) {
      throw new Error(name + '的箭头方向有误');
    }
    if (!Array.isArray(value.lines) || value.lines.length !== lineCount) throw new Error(name + '缺少必要的线路资料或线路数量有误');
    value.lines.forEach((line, index) => validateLine(line, name + '第 ' + (index + 1) + ' 条线路'));
    if (Object.hasOwn(value, 'alignments') && !validGroupSettings(value.alignments, alignmentNames)) throw new Error(name + '的分组对齐方式有误');
    if (Object.hasOwn(value, 'arrowPositions') && !validGroupSettings(value.arrowPositions, arrowPositionNames)) throw new Error(name + '的箭头位置有误');
  }

  function deserializeProject(source) {
    let value;
    try {
      value = JSON.parse(source);
    } catch {
      throw new Error('JSON 格式有误');
    }
    if (!isRecord(value) || value.kind !== 'transfer-sign') throw new Error('请选择换乘标识项目');
    if (![1, 2].includes(value.version)) throw new Error('换乘标识项目只支持版本 1 和 2');
    if (!choice(value.mode, modeNames, false)) throw new Error('缺少版式选择或版式有误');
    if (value.version === 2) {
      validateBoard(value.boards?.guidance, 'guidance', 2);
      validateBoard(value.boards?.separate, 'separate', 3);
    } else {
      if (!validWidth(value.width)) throw new Error('旧版项目的宽度有误');
      if (![1, 2].includes(value.lineCount) || !Array.isArray(value.lines) || value.lines.length < value.lineCount || value.lines.length > 2) {
        throw new Error('旧版项目缺少必要的线路资料或线路数量有误');
      }
      if (Object.hasOwn(value, 'direction') && !choice(value.direction, directions, false)) {
        throw new Error('旧版项目的共用箭头方向有误');
      }
      value.lines.forEach((line, index) => validateLine(line, '旧版项目第 ' + (index + 1) + ' 条线路', true));
      if (Object.hasOwn(value, 'linePattern') && !validPattern(value.linePattern)) throw new Error('旧版项目的底纹有误');
    }
    return core.restoreProjectPresets(restoreProject(value), value.presets, item => deserializeProject(JSON.stringify(item)));
  }

  global.TransferState = {
    create, board, replaceBoard, settings, changeLine, changeDirection, changeAlignment, changeArrowPosition,
    displayLine, groups, deserialize, deserializeProject, serialize: JSON.stringify,
    arrangements, directions, alignmentNames, arrowPositionNames, modeNames, minimumWidth, maximumWidth, maximumFrameWidth,
  };
})(typeof window !== 'undefined' ? window : globalThis);
