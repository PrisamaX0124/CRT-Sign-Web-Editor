/* Modified by PrisamaX0124, 2026-10-06: text lines, custom and Beijing palettes, badge ink fitting, railway icon, station glyphs and public release data separation; see docs/fork-changes.md. */
/** Independent platform projects; all edits return new objects. */
(function (global) {
  'use strict';
  var Core = global.SignCore;
  var MODES = ['route', 'station', 'vertical', 'information'];
  var MAX_BRANCHES = 2;
  var MAX_TRANSFERS = 4;
  var MAX_TRANSFER_NUMBER_LENGTH = 4;
  var MAX_TRANSFER_TEXT_HAN_LENGTH = 2;
  var HAN_CHAR_RE = /\p{Script=Han}/u;
  var HAN_TRANSFER_RE = /^\p{Script=Han}{1,2}$/u;
  var DEFAULT_SIZES = { route: { width: 768, height: 192 }, station: { width: 512, height: 192 } };
  function verticalGeometry(count, variant, height) {
    var width=variant==='double'?640:384; height=Math.round(number(height,768,128,8192));
    var contentHeight=height/.75,unit=Math.min(1,(contentHeight-72)/(208+(count-1)*64));
    return {width:width,height:height,contentWidth:width/.75,contentHeight:contentHeight,scale:.75,bodyUnit:unit,first:72+104*unit,last:contentHeight-104*unit};
  }
  function verticalColumnDirections(state) {
    if (state.verticalVariant !== 'double') return [{ side: state.verticalVariant, direction: state.direction }];
    var left = state.verticalSwapped ? -state.direction : state.direction;
    return [{ side: 'left', direction: left }, { side: 'right', direction: -left }];
  }
  function str(value, fallback, limit) {
    return typeof value === 'string' ? value.slice(0, limit || 160) : fallback;
  }
  function number(value, fallback, lo, hi) {
    return typeof value === 'number' && Number.isFinite(value) ? Core.clamp(value, lo, hi) : fallback;
  }
  function stripCodeLineSuffix(raw) {
    var text = typeof raw === 'string' ? raw.normalize('NFKC').trim() : '';
    if (!text) return '';
    var match = /^([A-Za-z0-9]+)(?:\s*号?线)?$/.exec(text);
    return match ? match[1] : '';
  }
  function parseTransferNumber(raw) {
    var code = stripCodeLineSuffix(raw);
    return code && code.length <= MAX_TRANSFER_NUMBER_LENGTH ? code : '';
  }
  function isTransferHanName(raw) {
    return typeof raw === 'string' && HAN_TRANSFER_RE.test(raw.trim());
  }
  function extractTransferHan(raw) {
    if (typeof raw !== 'string') return '';
    return Array.from(raw.trim()).filter(function (ch) { return HAN_CHAR_RE.test(ch); }).slice(0, MAX_TRANSFER_TEXT_HAN_LENGTH).join('');
  }
  function transfer(value, city) {
    if (!value || typeof value !== 'object') return null;
    var rawName = str(value.nameZh, '', 40).trim();
    if (value.type === 'text' || rawName) {
      if (!rawName) return null;
      // 旧存档曾将 S1/O 等非纯数字线路存为文字线路，载入时自动迁移为编号线路。
      var migratedCode = stripCodeLineSuffix(rawName);
      if (migratedCode) {
        var code = migratedCode.slice(0, MAX_TRANSFER_NUMBER_LENGTH);
        var codeColor = Core.lineColorFor(code, city) || Core.lineColorFor(rawName, city);
        return { number: code, color: Core.normalizeHex(value.color) || (codeColor ? codeColor.bg : '#424A52') };
      }
      var han = extractTransferHan(rawName);
      if (!han) return null;
      var namedColor = Core.lineColorFor(rawName, city) || Core.lineColorFor(han, city);
      return { type: 'text', nameZh: han, color: Core.normalizeHex(value.color) || (namedColor ? namedColor.bg : '#424A52') };
    }
    var rawNumber = str(value.number, '', 16).trim();
    if (!rawNumber) return null;
    var codePart = stripCodeLineSuffix(rawNumber);
    if (!codePart) return transfer({ type: 'text', nameZh: rawNumber, color: value.color }, city);
    var n = codePart.slice(0, MAX_TRANSFER_NUMBER_LENGTH);
    var auto = Core.lineColorFor(n, city) || Core.lineColorFor(rawNumber, city);
    return { number: n, color: Core.normalizeHex(value.color) || (auto ? auto.bg : '#424A52') };
  }
  function station(value, i, city, ids) {
    value = value && typeof value === 'object' ? value : {};
    var id = str(value.id, '', 80);
    if (!id || ids.has(id)) id = Core.uuid();
    ids.add(id);
    return {
      id: id, code: str(value.code, String(i + 1).padStart(2, '0'), 8),
      zh: str(value.zh, '新站点', 80), en: str(value.en, '', 160),
      unopened: value.unopened === true,
      transfers: (Array.isArray(value.transfers) ? value.transfers : []).map(function (t) { return transfer(t, city); }).filter(Boolean).slice(0, MAX_TRANSFERS),
    };
  }
  function branch(value, index, city, ids, mainIds, branchIds, fallbackJunctionId) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var rawStations = Array.isArray(value.stations) ? value.stations.slice(0, 60) : [];
    var stations = rawStations.filter(function (record) {
      return record && typeof record === 'object' && !Array.isArray(record);
    }).map(function (record, stationIndex) {
      return station(record, stationIndex, city, ids);
    });
    if (!stations.length) return null;
    var id = str(value.id, '', 80);
    if (!id || branchIds.has(id)) id = Core.uuid();
    branchIds.add(id);
    var junctionId = typeof value.junctionId === 'string' && mainIds.has(value.junctionId)
      ? value.junctionId
      : fallbackJunctionId;
    var name = str(value.name, '', 40).trim() || ('支线 ' + (index + 1));
    var nameEn = str(value.nameEn, '', 80).trim();
    var color = Core.normalizeHex(value.color) || null;
    return {
      id: id,
      name: name,
      nameEn: nameEn,
      showBadge: value.showBadge === true,
      color: color,
      junctionId: junctionId,
      side: value.side === 1 ? 1 : -1,
      stations: stations,
    };
  }
  /**
   * 判定支线的物理可达行车方向（-1 朝首站方向，+1 朝末站方向），
   * 与图上折返/展开的视觉延伸方向 branch.side 解耦：
   * 引出站位于主线左半侧归属左行可达，右半侧归属右行可达，正中站沿 branch.side。
   */
  function branchTravelDirection(stations, b) {
    if (!b || !Array.isArray(stations) || stations.length < 2) return b && b.side === 1 ? 1 : -1;
    var j = stations.findIndex(function (s) { return s.id === b.junctionId; });
    if (j < 0) j = 0;
    var mid = (stations.length - 1) / 2;
    if (j < mid) return -1;
    if (j > mid) return 1;
    return b.side === 1 ? 1 : -1;
  }
  function branchSpanUnits(stations, b, dir) {
    var j = stations.findIndex(function (s) { return s.id === b.junctionId; });
    if (j < 0) j = 0;
    var len = Math.max(1, (b.stations || []).length);
    var side = b.side === 1 ? 1 : -1;
    var foldBack = side !== dir;
    var armSpan = 1.4;
    var elbow = j + (foldBack ? dir : side) * armSpan;
    var startGap = foldBack ? 1.2 : 0.5;
    var tipExt = 0.8;
    var outer = elbow + side * (startGap + (len - 1) + tipExt);
    return {
      junctionIndex: j,
      side: side,
      foldBack: foldBack,
      elbow: elbow,
      minX: Math.min(elbow, outer),
      maxX: Math.max(elbow, outer),
    };
  }
  function branchesConflict(stations, branches, dir) {
    if (!branches || branches.length < 2) return false;
    var a = branchSpanUnits(stations, branches[0], dir);
    var b = branchSpanUnits(stations, branches[1], dir);
    if (a.junctionIndex === b.junctionIndex && a.side === b.side) return true;
    if (a.junctionIndex !== b.junctionIndex) {
      var left = a.junctionIndex < b.junctionIndex ? a : b;
      var right = a.junctionIndex < b.junctionIndex ? b : a;
      // 左支线折角越过右支线折角，或两者在支线层的水平占用区间重叠/间距过窄均视为打架。
      if (left.elbow >= right.elbow - 0.5) return true;
      if (Math.max(left.minX, right.minX) <= Math.min(left.maxX, right.maxX) + 0.6) return true;
    }
    return false;
  }
  function normalizeBranchSides(stations, branches, dir) {
    if (!branches.length) return branches;
    // 单支线完全尊重用户选择的延伸向（支持末站折返缩窄全图）。
    if (branches.length === 1) return branches;
    if (!branchesConflict(stations, branches, dir)) return branches;
    var indexOf = function (id) {
      var idx = stations.findIndex(function (s) { return s.id === id; });
      return idx >= 0 ? idx : 0;
    };
    var j0 = indexOf(branches[0].junctionId), j1 = indexOf(branches[1].junctionId);
    var s0 = j0 <= j1 ? -1 : 1;
    var s1 = -s0;
    return [
      branches[0].side === s0 ? branches[0] : Object.assign({}, branches[0], { side: s0 }),
      branches[1].side === s1 ? branches[1] : Object.assign({}, branches[1], { side: s1 }),
    ];
  }
  function allStationsFrom(stations, branches) {
    var list = stations.slice();
    (branches || []).forEach(function (b) {
      if (b && Array.isArray(b.stations)) list = list.concat(b.stations);
    });
    return list;
  }
  function sanitize(value) {
    if (!value || value.kind !== 'platform-sign' || [1,2,3].indexOf(value.version) < 0) throw new Error('请选择站台标识项目 JSON（版本 1–3）');
    if (!Array.isArray(value.stations) || value.stations.length < 1 || value.stations.length > 120) throw new Error('站点数量须为 1–120');
    var city = Core.isPalette(value.city) ? value.city : 'chongqing';
    var ids = new Set(), stations = value.stations.map(function (record, index) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new Error('第 ' + (index + 1) + ' 个站点的资料有误');
      }
      return station(record, index, city, ids);
    });
    var mainIds = new Set(stations.map(function (s) { return s.id; }));
    var branchIds = new Set();
    var dir = value.direction === 1 ? 1 : -1;
    var branches = normalizeBranchSides(stations, (Array.isArray(value.branches) ? value.branches : []).slice(0, MAX_BRANCHES).map(function (record, index) {
      return branch(record, index, city, ids, mainIds, branchIds, stations[0].id);
    }).filter(Boolean), dir);
    var combinedStations = allStationsFrom(stations, branches);
    const informationVariant = value.informationVariant === 'narrow' ? 'narrow' : 'wall';
    // 横向尺寸固定，切换款式时仍要保留上次设置的纵向高度。
    const informationSize = value.sizes?.information;
    const savedHeight = informationSize?.width === 192 ? informationSize.height : value.informationVerticalHeight;
    const informationVerticalHeight = Math.round(number(savedHeight, 1280, 128, 8192));
    var sizes = {};
    MODES.forEach(function (mode) {
      if (mode === 'information') {
        sizes.information = informationVariant === 'narrow' ? { width: 192, height: informationVerticalHeight } : { width: 512, height: 640 };
        return;
      }
      if(mode==='vertical') {var verticalSize=value.sizes&&value.sizes.vertical||{},geometry=verticalGeometry(stations.length,value.verticalVariant,value.verticalHeightAuto===true?768:verticalSize.height);sizes.vertical={width:geometry.width,height:geometry.height};return;}
      var size = value.sizes && value.sizes[mode] || {};
      if (value.version === 1 && ((mode === 'route' && size.width === 3072 && size.height === 768) || (mode === 'station' && size.width === 1536 && size.height === 768))) size = DEFAULT_SIZES[mode];
      if (value.version < 3 && mode === 'route' && size.width === 768 && size.height === 256) size = { width: 1280, height: 256 };
      sizes[mode] = {
        width: Math.round(number(size.width, DEFAULT_SIZES[mode].width, 128, 8192)),
        height: Math.round(number(size.height, DEFAULT_SIZES[mode].height, 128, 8192)),
      };
    });
    var adjustments = {};
    Object.keys(value.adjustments && typeof value.adjustments === 'object' ? value.adjustments : {}).forEach(function (key) {
      if (!validElementKey(key, stations, branches)) return;
      var offset = value.adjustments[key] || {};
      adjustments[key] = { x: number(offset.x, 0, -128, 128), y: number(offset.y, 0, -128, 128) };
    });
    return {
      kind: 'platform-sign', version: 3,
      informationVariant, informationVerticalHeight,
      mode: MODES.indexOf(value.mode) >= 0 ? value.mode : 'route', city: city,
      line: str(value.line, '10', 40), lineName: str(value.lineName, '10号线', 40),
      color: Core.normalizeHex(value.color) || '#5F249F',
      background: Core.normalizeHex(value.background) || '#FFFFFF',
      muted: Core.normalizeHex(value.muted) || '#A6A6A6',
      direction: value.direction === 1 ? 1 : -1,
      verticalVariant: ['left', 'right', 'double'].indexOf(value.verticalVariant) >= 0 ? value.verticalVariant : 'left',
      verticalSwapped: value.verticalSwapped === true,
      verticalLayout: 'responsive',
      verticalWidthAuto: true, verticalHeightAuto: false,
      currentId: combinedStations.some(function (s) { return s.id === value.currentId; }) ? value.currentId : stations[0].id,
      fontScale: number(value.fontScale, 1, 0.7, 1.4),
      showStationDirection: value.showStationDirection !== false,
      texture: false,
      ...(global.PlatformPatterns ? { linePattern: global.PlatformPatterns.settings(value.linePattern) } : {}),
      routeLayout: 'responsive',
      routeLengthAuto: sizes.route.width === (sizes.route.height === 256 ? 1280 : 768) && (value.version < 3 || value.routeLengthAuto !== false),
      sizes: sizes, stations: stations, branches: branches, adjustments: adjustments,
    };
  }
  function create() {
    var id = Core.uuid();
    return sanitize({ kind: 'platform-sign', version: 3, city: 'chongqing', line: '1', lineName: '1号线', color: Core.lineColorFor('1', 'chongqing').bg, currentId: id,
      stations: [{ id: id, code: '01', zh: '新站点', en: 'New Station', transfers: [] }], branches: [] });
  }
  function allStations(state) {
    return allStationsFrom(state.stations || [], state.branches || []);
  }
  function findStation(state, id) {
    var index = (state.stations || []).findIndex(function (s) { return s.id === id; });
    if (index >= 0) return { station: state.stations[index], branch: null, branchIndex: -1, index: index };
    var branches = state.branches || [];
    for (var b = 0; b < branches.length; b++) {
      var bi = branches[b].stations.findIndex(function (s) { return s.id === id; });
      if (bi >= 0) return { station: branches[b].stations[bi], branch: branches[b], branchIndex: b, index: bi };
    }
    return null;
  }
  function validElementKey(key, stations, branches) {
    var list = branches ? allStationsFrom(stations, branches) : stations;
    return /^information:(wall|narrow):(title|badge)$/.test(key) || ['station:title', 'station:badge', 'station:left', 'station:right', 'station:direction', 'vertical:title', 'vertical:direction:left', 'vertical:direction:right'].indexOf(key) >= 0 || list.some(function (s) { return key === 'route:' + s.id || key === 'vertical:left:' + s.id || key === 'vertical:right:' + s.id || key === 'vertical:transfer:' + s.id; });
  }
  function setVerticalVariant(state, variant) {
    if (['left','right','double'].indexOf(variant) < 0 || variant === state.verticalVariant) return state;
    return settings(state, {verticalVariant:variant});
  }
  function swapVerticalColumns(state) {
    return state.verticalVariant === 'double' ? settings(state,{verticalSwapped:!state.verticalSwapped}) : state;
  }
  function setHangingLength(state, units) {
    if (state.mode === 'information' || state.mode === 'vertical' || !Number.isInteger(units) || units < 1 || units > 15) return state;
    var sizes = Object.assign({}, state.sizes); sizes[state.mode] = Object.assign({}, sizes[state.mode], { width: units * Core.SIGN_GRID_SIZE });
    return settings(state, Object.assign({ sizes: sizes }, state.mode === 'route' ? { routeLengthAuto: false, routeLayout: 'responsive' } : {}));
  }
  function setHangingHeight(state, height) {
    if (state.mode === 'information') return state;
    if (height !== 192 && height !== 256) return state;
    var route = Object.assign({}, state.sizes.route, { height: height });
    if (state.routeLengthAuto) route.width = height === 256 ? 1280 : 768;
    return settings(state, { routeLayout: 'responsive', sizes: Object.assign({}, state.sizes, { route: route, station: Object.assign({}, state.sizes.station, { height: height }) }) });
  }
  function setElementOffset(state, key, patch) {
    if (!validElementKey(key, state.stations, state.branches)) return state;
    var adjustments = Object.assign({}, state.adjustments);
    adjustments[key] = Object.assign({ x: 0, y: 0 }, adjustments[key], patch);
    return settings(state, { adjustments: adjustments });
  }
  function nudgeElement(state, key, dx, dy) {
    var old = state.adjustments[key] || { x: 0, y: 0 };
    return setElementOffset(state, key, { x: old.x + dx, y: old.y + dy });
  }
  function resetElement(state, key) {
    if (!state.adjustments[key]) return state;
    var adjustments = Object.assign({}, state.adjustments); delete adjustments[key];
    return settings(state, { adjustments: adjustments });
  }
  function nudgeElements(state, keys, dx, dy) {
    var adjustments = Object.assign({}, state.adjustments);
    keys.forEach(function (key) {
      if (!validElementKey(key, state.stations, state.branches)) return;
      var old = adjustments[key] || { x: 0, y: 0 };
      adjustments[key] = { x: old.x + dx, y: old.y + dy };
    });
    return settings(state, { adjustments: adjustments });
  }
  function resetElements(state, keys) {
    var adjustments = Object.assign({}, state.adjustments);
    keys.forEach(function (key) { delete adjustments[key]; });
    return settings(state, { adjustments: adjustments });
  }
  function settings(state, patch) {
    var next = Object.assign({}, state, patch), route = patch.sizes && patch.sizes.route;
    if (patch.stations && patch.stations.map(function(s){return s.id;}).join('|') !== state.stations.map(function(s){return s.id;}).join('|')) next.verticalLayout = 'responsive';
    if (route && (route.width !== state.sizes.route.width || route.height !== state.sizes.route.height)) next.routeLayout = 'responsive';
    return next.presets ? { ...sanitize(next), presets: next.presets } : sanitize(next);
  }
  function patchStation(state, id, patch) {
    var found = findStation(state, id);
    if (!found) return state;
    if (!found.branch) {
      return settings(state, { stations: state.stations.map(function (s) { return s.id === id ? Object.assign({}, s, patch, { id: id }) : s; }) });
    }
    var branches = (state.branches || []).map(function (b) {
      if (b.id !== found.branch.id) return b;
      return Object.assign({}, b, {
        stations: b.stations.map(function (s) { return s.id === id ? Object.assign({}, s, patch, { id: id }) : s; }),
      });
    });
    return settings(state, { branches: branches });
  }
  function addStation(state, afterId) {
    var found = afterId ? findStation(state, afterId) : null;
    if (found && found.branch) return addBranchStation(state, found.branch.id, afterId);
    if (state.stations.length >= 120) return state;
    var index = state.stations.findIndex(function (s) { return s.id === afterId; });
    var list = state.stations.slice();
    list.splice(index < 0 ? list.length : index + 1, 0, { id: Core.uuid(), code: String(list.length + 1).padStart(2, '0'), zh: '新站点', en: 'New Station', unopened: false, transfers: [] });
    return settings(state, { stations: list, routeLayout: 'responsive' });
  }
  function removeStation(state, id) {
    return removeStations(state, [id]);
  }
  function removeStations(state, ids) {
    var all = allStations(state);
    if (!all.some(function (s) { return ids.indexOf(s.id) >= 0; })) return state;
    var removeMain = state.stations.some(function (s) { return ids.indexOf(s.id) >= 0; });
    if (removeMain && state.stations.length <= 1 && !(state.branches || []).some(function (b) { return b.stations.some(function (s) { return ids.indexOf(s.id) >= 0; }); })) {
      return state;
    }
    var list = state.stations.filter(function (s) { return ids.indexOf(s.id) < 0; });
    if (!list.length) list = [state.stations.find(function (s) { return s.id === state.currentId; }) || state.stations[0]];
    var listIds = new Set(list.map(function (s) { return s.id; }));
    var branches = (state.branches || []).map(function (b) {
      var remaining = b.stations.filter(function (s) { return ids.indexOf(s.id) < 0; });
      if (!remaining.length) return null;
      var junctionId = b.junctionId;
      if (!listIds.has(junctionId)) {
        var oldIdx = state.stations.findIndex(function (s) { return s.id === b.junctionId; });
        var nearest = state.stations.slice(oldIdx).find(function (s) { return listIds.has(s.id); })
          || state.stations.slice(0, oldIdx).reverse().find(function (s) { return listIds.has(s.id); })
          || list[0];
        junctionId = nearest.id;
      }
      return Object.assign({}, b, { junctionId: junctionId, stations: remaining });
    }).filter(Boolean);
    var combined = allStationsFrom(list, branches);
    var current = combined.find(function (s) { return s.id === state.currentId; });
    if (!current) {
      var index = state.stations.findIndex(function (s) { return s.id === state.currentId; });
      if (index >= 0) {
        var after = state.stations.slice(index).filter(function (s) { return list.indexOf(s) >= 0; });
        current = after.find(function (s) { return !s.unopened; })
          || list.slice().reverse().find(function (s) { return !s.unopened; })
          || after[0]
          || list[list.length - 1];
      } else {
        current = list.find(function (s) { return !s.unopened; }) || list[0];
      }
    }
    return settings(state, { stations: list, branches: branches, routeLayout: 'responsive', currentId: current.id });
  }
  var STATION_OFFSET_PREFIXES = ['route', 'vertical:left', 'vertical:right', 'vertical:transfer'];
  function serializeStations(state, ids) {
    return JSON.stringify({ kind: 'platform-sign-stations', version: 1, city: state.city,
      stations: allStations(state).filter(function (s) { return ids.indexOf(s.id) >= 0; }).map(function (s) {
        var offsets = {};
        STATION_OFFSET_PREFIXES.forEach(function (prefix) { var offset = state.adjustments[prefix + ':' + s.id]; if (offset) offsets[prefix] = offset; });
        return { station: s, offsets: offsets };
      }) });
  }
  function deserializeStations(text) {
    if (typeof text === 'string' && text.length > 2 * 1024 * 1024) throw new Error('站点剪贴板内容过大');
    var value = typeof text === 'string' ? JSON.parse(text) : text;
    if (!value || value.kind !== 'platform-sign-stations' || value.version !== 1 || !Array.isArray(value.stations) || !value.stations.length || value.stations.length > 120) throw new Error('剪贴板中没有有效的站台站点');
    var city = Core.isPalette(value.city) ? value.city : 'chongqing', ids = new Set();
    var entries = value.stations.map(function (entry, index) {
      if (!entry || !entry.station || typeof entry.station !== 'object' || typeof entry.station.zh !== 'string') throw new Error('剪贴板站点格式不正确');
      var offsets = {};
      STATION_OFFSET_PREFIXES.forEach(function (prefix) {
        var offset = entry.offsets && entry.offsets[prefix];
        if (offset) offsets[prefix] = { x: number(offset.x, 0, -128, 128), y: number(offset.y, 0, -128, 128) };
      });
      return { station: station(entry.station, index, city, ids), offsets: offsets };
    });
    return { kind: 'platform-sign-stations', version: 1, city: city, stations: entries };
  }
  function pasteStations(state, data, gap) {
    data = deserializeStations(data);
    if (state.stations.length + data.stations.length > 120) throw new Error('粘贴后站点数量不能超过 120');
    gap = Number.isInteger(gap) ? Core.clamp(gap, 0, state.stations.length) : state.stations.length;
    var adjustments = Object.assign({}, state.adjustments);
    var copies = data.stations.map(function (entry) {
      var copy = Object.assign({}, entry.station, { id: Core.uuid(), transfers: entry.station.transfers.map(function (t) { return Object.assign({}, t); }) });
      Object.keys(entry.offsets).forEach(function (prefix) { adjustments[prefix + ':' + copy.id] = Object.assign({}, entry.offsets[prefix]); });
      return copy;
    });
    var list = state.stations.slice(); list.splice.apply(list, [gap, 0].concat(copies));
    return settings(state, { stations: list, adjustments: adjustments, routeLayout: 'responsive' });
  }
  function moveStation(state, id, delta) {
    var found = findStation(state, id);
    if (!found) return state;
    if (!found.branch) {
      var target = found.index + delta;
      if (target < 0 || target >= state.stations.length) return state;
      var list = state.stations.slice(), item = list.splice(found.index, 1)[0];
      list.splice(target, 0, item);
      return settings(state, { stations: list, routeLayout: 'responsive' });
    }
    var bTarget = found.index + delta;
    if (bTarget < 0 || bTarget >= found.branch.stations.length) return state;
    var bList = found.branch.stations.slice(), bItem = bList.splice(found.index, 1)[0];
    bList.splice(bTarget, 0, bItem);
    var branches = (state.branches || []).map(function (b) {
      return b.id === found.branch.id ? Object.assign({}, b, { stations: bList }) : b;
    });
    return settings(state, { branches: branches, routeLayout: 'responsive' });
  }
  function reorderStation(state, id, gap) {
    var from = state.stations.findIndex(function(s) { return s.id === id; });
    if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > state.stations.length) return state;
    var to = gap > from ? gap - 1 : gap;
    if (to === from) return state;
    var list = state.stations.slice(), item = list.splice(from, 1)[0];
    list.splice(to, 0, item);
    return settings(state, { stations: list, routeLayout: 'responsive' });
  }
  function reverseStations(state) {
    if (state.stations.length < 2) return state;
    var branches = (state.branches || []).map(function (b) {
      return Object.assign({}, b, { side: -b.side });
    });
    return settings(state, { stations: state.stations.slice().reverse(), branches: branches, routeLayout: 'responsive' });
  }
  function addBranch(state, options) {
    options = options || {};
    var existing = state.branches || [];
    if (existing.length >= MAX_BRANCHES) return state;
    var main = state.stations;
    var defaultIdx = existing.length === 1 && existing[0].side === -1
      ? Math.min(main.length - 1, Math.max(0, Math.floor((main.length * 2) / 3)))
      : Math.min(main.length - 1, Math.max(0, Math.floor(main.length / 3)));
    var junctionId = options.junctionId && main.some(function (s) { return s.id === options.junctionId; })
      ? options.junctionId
      : main[defaultIdx].id;
    var junctionIdx = main.findIndex(function (s) { return s.id === junctionId; });
    var side = options.side === 1 || options.side === -1
      ? options.side
      : existing.length === 1
        ? -existing[0].side
        : (junctionIdx <= (main.length - 1) / 2 ? -1 : 1);
    var baseCode = existing.length === 0 ? 41 : 51;
    var stations = Array.isArray(options.stations) && options.stations.length
      ? options.stations
      : [
          { id: Core.uuid(), code: String(baseCode), zh: '支线一站', en: 'Branch Stop 1', unopened: false, transfers: [] },
          { id: Core.uuid(), code: String(baseCode + 1), zh: '支线二站', en: 'Branch Stop 2', unopened: false, transfers: [] },
        ];
    var nextBranch = {
      id: options.id || Core.uuid(),
      name: str(options.name, '', 40).trim() || ('支线 ' + (existing.length + 1)),
      nameEn: str(options.nameEn, '', 80).trim(),
      showBadge: options.showBadge === true,
      color: Core.normalizeHex(options.color) || null,
      junctionId: junctionId,
      side: side,
      stations: stations,
    };
    return settings(state, { branches: existing.concat(nextBranch), routeLayout: 'responsive' });
  }
  function patchBranch(state, branchId, patch) {
    var existing = state.branches || [];
    if (!existing.some(function (b) { return b.id === branchId; })) return state;
    var branches = existing.map(function (b) {
      if (b.id !== branchId) return b;
      return Object.assign({}, b, patch, { id: branchId });
    });
    return settings(state, { branches: branches, routeLayout: 'responsive' });
  }
  function tryPatchBranch(state, branchId, patch) {
    var existing = state.branches || [];
    var idx = existing.findIndex(function (b) { return b.id === branchId; });
    if (idx < 0) return { ok: false, state: state, reason: '找不到目标支线' };
    var nextBranches = existing.map(function (b, i) {
      return i === idx ? Object.assign({}, b, patch, { id: branchId }) : b;
    });
    if (nextBranches.length < 2) {
      return { ok: true, state: settings(state, { branches: nextBranches, routeLayout: 'responsive' }) };
    }
    var otherIdx = idx === 0 ? 1 : 0;
    var other = nextBranches[otherIdx];
    var dir = state.direction;
    if (!branchesConflict(state.stations, nextBranches, dir)) {
      return { ok: true, state: settings(state, { branches: nextBranches, routeLayout: 'responsive' }) };
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'side')) {
      var flippedOther = nextBranches.map(function (b, i) {
        return i === otherIdx ? Object.assign({}, b, { side: -b.side }) : b;
      });
      if (!branchesConflict(state.stations, flippedOther, dir)) {
        return {
          ok: true,
          state: settings(state, { branches: flippedOther, routeLayout: 'responsive' }),
          linkedBranchName: other.name,
          linkedSide: -other.side,
        };
      }
      return {
        ok: false,
        state: state,
        reason: '两条支线在下方空间会互相重叠或交叉，无法设为该方向；请先调整引出站位置或减少支线站数',
      };
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'junctionId')) {
      var jSelf = state.stations.findIndex(function (s) { return s.id === nextBranches[idx].junctionId; });
      var jOther = state.stations.findIndex(function (s) { return s.id === other.junctionId; });
      var sSelf = jSelf <= jOther ? -1 : 1;
      var candidates = [
        { list: nextBranches.map(function (b, i) { return i === idx ? Object.assign({}, b, { side: -b.side }) : b; }), selfChanged: true, otherChanged: false },
        { list: nextBranches.map(function (b, i) { return i === otherIdx ? Object.assign({}, b, { side: -b.side }) : b; }), selfChanged: false, otherChanged: true },
        { list: nextBranches.map(function (b, i) { return Object.assign({}, b, { side: i === idx ? sSelf : -sSelf }); }), selfChanged: true, otherChanged: true },
      ];
      for (var c = 0; c < candidates.length; c++) {
        if (!branchesConflict(state.stations, candidates[c].list, dir)) {
          return {
            ok: true,
            state: settings(state, { branches: candidates[c].list, routeLayout: 'responsive' }),
            linkedBranchName: candidates[c].otherChanged ? other.name : null,
            linkedSide: candidates[c].otherChanged ? candidates[c].list[otherIdx].side : null,
            autoAdjustedSelfSide: candidates[c].selfChanged ? candidates[c].list[idx].side : null,
          };
        }
      }
      return {
        ok: false,
        state: state,
        reason: '该引出站会导致两条支线在下方空间互相重叠，请先调整另一条支线位置或选择其他引出站',
      };
    }
    return { ok: true, state: settings(state, { branches: nextBranches, routeLayout: 'responsive' }) };
  }
  function tryAddBranchStation(state, branchId, afterId) {
    var existing = state.branches || [];
    var idx = existing.findIndex(function (b) { return b.id === branchId; });
    if (idx < 0) return { ok: false, state: state, reason: '找不到目标支线' };
    if (existing[idx].stations.length >= 60) return { ok: false, state: state, reason: '单条支线最多添加 60 个站点' };
    var next = addBranchStation(state, branchId, afterId);
    if (existing.length < 2) return { ok: true, state: next };
    var candidateBranches = existing.map(function (b, i) {
      return i === idx ? Object.assign({}, b, { stations: next.branches[idx].stations }) : b;
    });
    if (!branchesConflict(state.stations, candidateBranches, state.direction)) {
      return { ok: true, state: settings(state, { branches: candidateBranches, routeLayout: 'responsive' }) };
    }
    var otherIdx = idx === 0 ? 1 : 0;
    var flippedSelf = candidateBranches.map(function (b, i) {
      return i === idx ? Object.assign({}, b, { side: -b.side }) : b;
    });
    if (!branchesConflict(state.stations, flippedSelf, state.direction)) {
      return { ok: true, state: settings(state, { branches: flippedSelf, routeLayout: 'responsive' }), autoAdjustedSelfSide: flippedSelf[idx].side };
    }
    var flippedOther = candidateBranches.map(function (b, i) {
      return i === otherIdx ? Object.assign({}, b, { side: -b.side }) : b;
    });
    if (!branchesConflict(state.stations, flippedOther, state.direction)) {
      return { ok: true, state: settings(state, { branches: flippedOther, routeLayout: 'responsive' }), linkedBranchName: existing[otherIdx].name, linkedSide: flippedOther[otherIdx].side };
    }
    return { ok: false, state: state, reason: '继续增加站点会导致两条支线重叠，请先调整引出站位置或延伸方向' };
  }
  function removeBranch(state, branchId) {
    var existing = state.branches || [];
    var target = existing.find(function (b) { return b.id === branchId; });
    if (!target) return state;
    var branches = existing.filter(function (b) { return b.id !== branchId; });
    var onRemoved = target.stations.some(function (s) { return s.id === state.currentId; });
    var currentId = onRemoved ? (target.junctionId || state.stations[0].id) : state.currentId;
    return settings(state, { branches: branches, currentId: currentId, routeLayout: 'responsive' });
  }
  function addBranchStation(state, branchId, afterId) {
    var existing = state.branches || [];
    var target = existing.find(function (b) { return b.id === branchId; });
    if (!target || target.stations.length >= 60) return state;
    var idx = afterId ? target.stations.findIndex(function (s) { return s.id === afterId; }) : -1;
    var numericCodes = target.stations.map(function (s) { return /^\d+$/.test(s.code) ? Number(s.code) : NaN; }).filter(Number.isFinite);
    var nextCode = numericCodes.length ? String(Math.max.apply(null, numericCodes) + 1).padStart(2, '0') : String(target.stations.length + 1).padStart(2, '0');
    var list = target.stations.slice();
    list.splice(idx < 0 ? list.length : idx + 1, 0, {
      id: Core.uuid(), code: nextCode, zh: '新支线站', en: 'New Branch Stop', unopened: false, transfers: [],
    });
    var branches = existing.map(function (b) {
      return b.id === branchId ? Object.assign({}, b, { stations: list }) : b;
    });
    return settings(state, { branches: branches, routeLayout: 'responsive' });
  }
  function reverseBranchStations(state, branchId) {
    var existing = state.branches || [];
    var target = existing.find(function (b) { return b.id === branchId; });
    if (!target || target.stations.length < 2) return state;
    var branches = existing.map(function (b) {
      return b.id === branchId ? Object.assign({}, b, { stations: b.stations.slice().reverse() }) : b;
    });
    return settings(state, { branches: branches, routeLayout: 'responsive' });
  }
  function reorderBranchStation(state, branchId, id, gap) {
    var existing = state.branches || [];
    var target = existing.find(function (b) { return b.id === branchId; });
    if (!target) return state;
    var from = target.stations.findIndex(function (s) { return s.id === id; });
    if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > target.stations.length) return state;
    var to = gap > from ? gap - 1 : gap;
    if (to === from) return state;
    var list = target.stations.slice(), item = list.splice(from, 1)[0];
    list.splice(to, 0, item);
    var branches = existing.map(function (b) {
      return b.id === branchId ? Object.assign({}, b, { stations: list }) : b;
    });
    return settings(state, { branches: branches, routeLayout: 'responsive' });
  }
  function replaceStations(state, stations) {
    return settings(state, { stations: stations, routeLayout: 'responsive' });
  }
  function adjacentOpen(stations, start, step) {
    for (var j = start + step; j >= 0 && j < stations.length; j += step) {
      if (!stations[j].unopened) return stations[j];
    }
    return null;
  }
  function neighbors(state) {
    var found = findStation(state, state.currentId);
    if (!found) return { current: state.stations[0], next: null, previous: null };
    if (!found.branch) {
      var i = found.index;
      return { current: state.stations[i], next: adjacentOpen(state.stations, i, state.direction), previous: adjacentOpen(state.stations, i, -state.direction) };
    }
    var b = found.branch, bi = found.index;
    var jIdx = state.stations.findIndex(function (s) { return s.id === b.junctionId; });
    function towardMain(stepOnMain) {
      var onBranch = adjacentOpen(b.stations, bi, -1);
      if (onBranch) return onBranch;
      if (jIdx >= 0 && !state.stations[jIdx].unopened) return state.stations[jIdx];
      return jIdx >= 0 ? adjacentOpen(state.stations, jIdx, stepOnMain) : null;
    }
    var outward = adjacentOpen(b.stations, bi, 1);
    var travelDir = branchTravelDirection(state.stations, b);
    if (state.direction === travelDir) {
      return { current: found.station, next: outward, previous: towardMain(-travelDir) };
    }
    return { current: found.station, next: towardMain(state.direction), previous: outward };
  }
  function parseTransfers(text, city) {
    if (!text.trim()) return [];
    var items = text.split(/[,，]/).map(function (part) {
      var bits = part.split(':').map(function (value) { return value.trim(); });
      var label = bits[0];
      if (!label || label.indexOf('~') >= 0 || bits.length > 2 || (bits[1] && !Core.isHexColor(bits[1]))) {
        throw new Error('换乘格式：1,S1 或 国博:#F67599（编号最多 4 字符，文字最多 2 个汉字）');
      }
      var codePart = stripCodeLineSuffix(label);
      if (codePart) {
        if (codePart.length > MAX_TRANSFER_NUMBER_LENGTH) {
          throw new Error('编号换乘线路最多填写 ' + MAX_TRANSFER_NUMBER_LENGTH + ' 个字符（数字或字母组合）');
        }
        return transfer({ number: codePart, color: bits[1] }, city);
      }
      if (!isTransferHanName(label)) {
        throw new Error('文字换乘线路最多填写 ' + MAX_TRANSFER_TEXT_HAN_LENGTH + ' 个汉字');
      }
      return transfer({ type: 'text', nameZh: label, color: bits[1] }, city);
    });
    if (items.length > MAX_TRANSFERS) throw new Error('每站最多填写 ' + MAX_TRANSFERS + ' 条换乘线路');
    return items;
  }
  function formatTransfers(items) {
    return items.map(function (t) { return (t.type === 'text' ? t.nameZh : t.number) + ':' + t.color; }).join(',');
  }
  function parseStationStatus(text, lineNumber) {
    var value = (text || '').trim();
    if (!value || value === '已开通' || value.toLowerCase() === 'open') return false;
    if (value === '暂未开通' || value === '暂缓开通' || value === '未开通' || value.toLowerCase() === 'unopened') return true;
    throw new Error('第 ' + lineNumber + ' 行站点状态有误：留空表示已开通，或填「暂未开通」');
  }
  function parseStations(text, city) {
    const stations = [];
    for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
      if (!line.trim()) continue;
      const parts = line.split(line.includes('\t') ? '\t' : '|').map(value => value.trim());
      const [code, zh, en = '', transfers = '', status] = parts;
      if (!stations.length && /^(站点编号|车站编号|编号|站号)$/.test(code) && /^(中文站名|站名|中文名|车站名称)$/.test(zh)) continue;
      const prefix = '第 ' + (index + 1) + ' 行';
      if (!zh || parts.length > 5) throw new Error(prefix + '请按编号、中文站名、英文站名、换乘线路、状态填写，中文站名必填');
      if (code.length > 8) throw new Error(prefix + '编号不能超过 8 个字符');
      if (zh.length > 80 || en.length > 160) throw new Error(prefix + '中文站名最多 80 个字符，英文站名最多 160 个字符');
      const unopened = parseStationStatus(status, index + 1);
      try {
        stations.push({ id: Core.uuid(), code: code || String(stations.length + 1).padStart(2, '0'), zh, en, unopened, transfers: parseTransfers(transfers, city) });
      } catch (error) { throw new Error(prefix + error.message); }
      if (stations.length > 120) throw new Error('请填写 1–120 行站点');
    }
    if (!stations.length) throw new Error('请填写 1–120 行站点');
    return stations;
  }

  function matchStationIds(stations, existingStations) {
    const remaining = new Set(existingStations || []);
    const matched = new Set();
    // 先匹配站名，避免同号线路中改名的站点占用其他站的位置记录。
    for (const requireName of [true, false]) {
      for (const station of stations) {
        if (matched.has(station)) continue;
        const previous = [...remaining].find(item => item.code === station.code && (!requireName || station.zh === item.zh));
        if (!previous) continue;
        station.id = previous.id;
        matched.add(station);
        remaining.delete(previous);
      }
    }
    return stations;
  }

  function applyStationTable(state, text, branchId) {
    const stations = parseStations(text, state.city);
    if (!branchId || branchId === 'main') {
      matchStationIds(stations, state.stations);
      const currentFound = findStation(state, state.currentId);
      const currentId = currentFound && currentFound.branch
        ? state.currentId
        : (stations.find(item => item.id === state.currentId && !item.unopened)
          || stations.find(item => !item.unopened) || stations[0]).id;
      return settings(state, { stations, currentId, routeLayout: 'responsive' });
    }
    const existingBranches = state.branches || [];
    const targetBranch = existingBranches.find(item => item.id === branchId);
    if (!targetBranch) throw new Error('找不到目标支线');
    matchStationIds(stations, targetBranch.stations);
    const branches = existingBranches.map(item => item.id === branchId ? Object.assign({}, item, { stations }) : item);
    const currentFound = findStation(state, state.currentId);
    let currentId = state.currentId;
    if (currentFound && currentFound.branch && currentFound.branch.id === branchId) {
      const kept = stations.find(item => item.id === state.currentId && !item.unopened)
        || stations.find(item => !item.unopened)
        || state.stations.find(item => item.id === targetBranch.junctionId && !item.unopened)
        || state.stations.find(item => !item.unopened)
        || stations[0];
      currentId = kept.id;
    }
    return settings(state, { branches, currentId, routeLayout: 'responsive' });
  }

  function applyStationTables(state, updates) {
    let next = state;
    if (updates && typeof updates.main === 'string') {
      next = applyStationTable(next, updates.main, 'main');
    }
    if (updates && updates.branches && typeof updates.branches === 'object') {
      for (const [branchId, text] of Object.entries(updates.branches)) {
        if (typeof text === 'string') next = applyStationTable(next, text, branchId);
      }
    }
    return next;
  }
  global.PlatformState = {
    MAX_BRANCHES: MAX_BRANCHES,
    MAX_TRANSFERS: MAX_TRANSFERS,
    MAX_TRANSFER_NUMBER_LENGTH: MAX_TRANSFER_NUMBER_LENGTH,
    MAX_TRANSFER_TEXT_HAN_LENGTH: MAX_TRANSFER_TEXT_HAN_LENGTH,
    parseTransferNumber: parseTransferNumber,
    isTransferHanName: isTransferHanName,
    create: create, settings: settings, allStations: allStations, findStation: findStation,
    patchStation: patchStation, addStation: addStation,
    addBranch: addBranch, patchBranch: patchBranch, tryPatchBranch: tryPatchBranch, removeBranch: removeBranch,
    addBranchStation: addBranchStation, tryAddBranchStation: tryAddBranchStation, reverseBranchStations: reverseBranchStations,
    reorderBranchStation: reorderBranchStation, branchesConflict: branchesConflict, branchTravelDirection: branchTravelDirection,
    setVerticalVariant: setVerticalVariant, swapVerticalColumns: swapVerticalColumns,
    verticalGeometry: verticalGeometry, verticalColumnDirections: verticalColumnDirections,
    removeStation: removeStation, removeStations: removeStations, moveStation: moveStation, replaceStations: replaceStations,
    serializeStations: serializeStations, deserializeStations: deserializeStations, pasteStations: pasteStations,
    reorderStation: reorderStation, reverseStations: reverseStations,
    neighbors: neighbors, parseTransfers: parseTransfers, formatTransfers: formatTransfers, parseStations: parseStations, applyStationTable, applyStationTables,
    setHangingLength: setHangingLength, setHangingHeight: setHangingHeight,
    setElementOffset: setElementOffset, nudgeElement: nudgeElement, resetElement: resetElement,
    nudgeElements: nudgeElements, resetElements: resetElements, validElementKey: validElementKey,
    serialize: function (state) { return JSON.stringify(state, null, 2); },
    deserialize: function (text) {
      const value = JSON.parse(text);
      return Core.restoreProjectPresets(sanitize(value), value.presets, sanitize);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
