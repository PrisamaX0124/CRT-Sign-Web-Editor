/** Pure metrics produce a scene; draw only consumes that scene, including text baselines. */
(function (global) {
  'use strict';
  var Core = global.SignCore;
  var CIRCLE_ENCLOSED_ROLES = {
    'vertical-station-code': true,
    'vertical-badge-code': true,
    'vertical-badge-line': true,
    'vertical-transfer-number': true,
  };
  function metrics(state, measure) {
    var scene = state.mode === 'information' ? global.PlatformInformation.metrics(state, measure)
      : state.mode === 'vertical' ? global.PlatformVertical.metrics(state, measure) : global.PlatformHanging.metrics(state, measure);
    var patterns = global.PlatformPatterns && global.PlatformPatterns.metrics(state, scene);
    if (patterns) scene.patterns = patterns;
    return scene;
  }
  function draw(svg, scene, options) {
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + scene.output.width + ' ' + scene.output.height);
    svg.setAttribute('width', scene.output.width); svg.setAttribute('height', scene.output.height);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    var background = document.createElementNS(Core.SVG_NS, 'rect');
    background.setAttribute('width', scene.output.width); background.setAttribute('height', scene.output.height); background.setAttribute('fill', scene.background);
    svg.appendChild(background);
    var patternFills = scene.patterns && global.PlatformPatterns.draw(svg, scene.patterns);
    // 先在离屏分组中装配全部 SVG 节点与热区，最后一次性挂入画布减少增量重排。
    var group = document.createElementNS(Core.SVG_NS, 'g');
    group.setAttribute('transform', 'translate(' + scene.frame.x + ' ' + scene.frame.y + ') scale(' + scene.frame.scale + ')');
    group.setAttribute('class', 'platform-art');
    var clean = !!(options && options.clean);
    var hitNodes = clean ? null : [];
    for (var index = 0; index < scene.nodes.length; index++) {
      var n = scene.nodes[index];
      var el = document.createElementNS(Core.SVG_NS, n.tag);
      var attrs = n.attrs;
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key)) el.setAttribute(key, attrs[key]);
      }
      if (n.text !== undefined) el.textContent = n.text;
      group.appendChild(el);
      if (patternFills && patternFills[index]) {
        // 整条底色先铺实，重复的小块之间才不会露出牌面背景。
        var overlay = el.cloneNode(false);
        overlay.removeAttribute('data-role');
        overlay.removeAttribute('data-element-key');
        overlay.removeAttribute('data-station-id');
        overlay.setAttribute('fill', patternFills[index]);
        overlay.setAttribute('pointer-events', 'none');
        group.appendChild(overlay);
      }
      // 圆标内的数字轮廓已完全落在大圆热区内，跳过逐位数字热区以显著减少多站时的 SVG 节点数。
      if (hitNodes && n.bounds && attrs['data-element-key'] && !CIRCLE_ENCLOSED_ROLES[attrs['data-role']]) {
        hitNodes.push(n);
      }
    }
    if (hitNodes) {
      for (var h = 0; h < hitNodes.length; h++) {
        var hn = hitNodes[h], box = hn.bounds, hattrs = hn.attrs;
        var hit = document.createElementNS(Core.SVG_NS, 'rect');
        hit.setAttribute('x', box.x); hit.setAttribute('y', box.y); hit.setAttribute('width', box.width); hit.setAttribute('height', box.height);
        hit.setAttribute('fill', 'transparent'); hit.setAttribute('class', 'platform-hitbox'); hit.setAttribute('data-element-key', hattrs['data-element-key']);
        if (hattrs.transform) hit.setAttribute('transform', hattrs.transform);
        if (hattrs['data-station-id']) hit.setAttribute('data-station-id', hattrs['data-station-id']);
        group.appendChild(hit);
      }
    }
    svg.appendChild(group);
    return scene;
  }
  global.PlatformRender = { metrics: metrics, draw: draw };
})(typeof window !== 'undefined' ? window : globalThis);
