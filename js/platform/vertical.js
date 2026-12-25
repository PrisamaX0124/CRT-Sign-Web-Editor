/* Modified by PrisamaX0124, 2026-10-06: text lines, custom and Beijing palettes, badge ink fitting, railway icon, station glyphs and public release data separation; see docs/fork-changes.md. */
/** Reference-derived vertical maps. Geometry and ink bounds are computed once for preview/export. */
(function(global) {
  'use strict';
  var Core=global.SignCore, Ref=global.PlatformVerticalReference;
  function branchAutoTransfer(b, fallbackColor) {
    if (!b) return null;
    var raw = (b.name || '').trim();
    if (!raw) return null;
    if (!b.showBadge && /^支线\s*\d+$/.test(raw)) return null;
    var stem = raw.replace(/(?:支线|号线|线)$/, '').trim() || raw;
    var color = b.color || fallbackColor;
    if (/^[A-Za-z0-9]{1,4}$/.test(stem)) return { number: stem, color: color };
    var han = Array.from(stem).filter(function (ch) { return /\p{Script=Han}/u.test(ch); }).slice(0, 2).join('');
    if (!han) return null;
    return { type: 'text', nameZh: han, color: color };
  }
  function buildVerticalBranchPath(sx, jy, bx, endY, bW, vDir, slantedEnd) {
    var hSign = bx >= sx ? 1 : -1;
    var dxAbs = Math.max(4, Math.abs(bx - sx));
    var dyAbs = Math.max(4, Math.abs(endY - jy));
    var maxR = Math.max(2, Math.min(dxAbs - 1, dyAbs - bW * .35));
    var R = Math.min(Math.max(bW * .65, Math.min(dxAbs * .72, dyAbs * .65, bW * 1.15)), maxR);
    var Ro = R + bW / 2;
    var Ri = Math.max(1.5, R - bW / 2);
    var cx = bx - hSign * R;
    var cy = jy + vDir * R;
    var o1x = cx, o1y = jy - vDir * bW / 2;
    var o2x = bx + hSign * bW / 2, o2y = cy;
    var i2x = bx - hSign * bW / 2, i2y = cy;
    var i1x = cx, i1y = jy + vDir * bW / 2;
    var sweepOuter = ((o1x - cx) * (o2y - cy) - (o1y - cy) * (o2x - cx)) > 0 ? 1 : 0;
    var sweepInner = ((i2x - cx) * (i1y - cy) - (i2y - cy) * (i1x - cx)) > 0 ? 1 : 0;
    var eOutY = endY;
    var eInY = slantedEnd ? (endY - vDir * bW * .7) : endY;
    var d = 'M ' + sx + ' ' + o1y
      + ' L ' + o1x + ' ' + o1y
      + ' A ' + Ro + ' ' + Ro + ' 0 0 ' + sweepOuter + ' ' + o2x + ' ' + o2y
      + ' L ' + o2x + ' ' + eOutY
      + ' L ' + i2x + ' ' + eInY
      + ' L ' + i2x + ' ' + i2y
      + ' A ' + Ri + ' ' + Ri + ' 0 0 ' + sweepInner + ' ' + i1x + ' ' + i1y
      + ' L ' + sx + ' ' + i1y + ' Z';
    var minX = Math.min(sx, bx - bW / 2, bx + bW / 2);
    var maxX = Math.max(sx, bx - bW / 2, bx + bW / 2);
    var minY = Math.min(jy - bW / 2, jy + bW / 2, eOutY, eInY);
    var maxY = Math.max(jy - bW / 2, jy + bW / 2, eOutY, eInY);
    return { d: d, R: R, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
  }
  function metrics(state,measure) {
    var State = global.PlatformState;
    var mainStations = state.stations;
    var branches = Array.isArray(state.branches) ? state.branches.filter(function (b) { return b && b.stations && b.stations.length; }) : [];
    var hasBranches = branches.length > 0;
    var currentMainIdx = mainStations.findIndex(function (s) { return s.id === state.currentId; });
    var currentBranchInfo = null;
    if (currentMainIdx < 0) {
      for (var bi = 0; bi < branches.length; bi++) {
        var si = branches[bi].stations.findIndex(function (s) { return s.id === state.currentId; });
        if (si >= 0) { currentBranchInfo = { branchIndex: bi, stationIndex: si, branch: branches[bi] }; break; }
      }
    }
    var current = currentMainIdx >= 0 ? currentMainIdx : 0;
    var count = mainStations.length;
    var double = state.verticalVariant === 'double';

    var branchMetas = branches.map(function (b, idx) {
      var jIdx = mainStations.findIndex(function (s) { return s.id === b.junctionId; });
      if (jIdx < 0) jIdx = 0;
      var travelDir = State && State.branchTravelDirection ? State.branchTravelDirection(mainStations, b) : (b.side === 1 ? 1 : -1);
      var slots = b.stations.map(function (_, k) { return jIdx + travelDir * (k + 1); });
      var slotMin = Math.min(jIdx, slots[slots.length - 1]);
      var slotMax = Math.max(jIdx, slots[slots.length - 1]);
      return {
        branch: b, index: idx, junctionIndex: jIdx, travelDir: travelDir,
        slots: slots, slotMin: slotMin, slotMax: slotMax,
        autoTransfer: branchAutoTransfer(b, state.color),
      };
    });

    var minSlot = 0, maxSlot = Math.max(0, count - 1);
    branchMetas.forEach(function (bm) {
      if (bm.slotMin < minSlot) minSlot = bm.slotMin;
      if (bm.slotMax > maxSlot) maxSlot = bm.slotMax;
    });
    var totalSlots = hasBranches ? (maxSlot - minSlot + 1) : count;
    var geometry = State.verticalGeometry(totalSlots, state.verticalVariant, state.sizes.vertical.height);
    var W = geometry.contentWidth, H = geometry.contentHeight, unit = geometry.bodyUnit;
    var nodes = [], elements = [], columns = [], context = null, origin = 0, mirror = false;
    var reference = !hasBranches && state.verticalLayout === 'reference', first = geometry.first, last = geometry.last;
    var stepY = totalSlots > 1 ? (last - first) / (totalSlots - 1) : 0;
    function slotY(slot) {
      return totalSlots === 1 ? (72 + H) / 2 : last - (slot - minSlot) * stepY;
    }
    // Rotate the horizontal reading order: list start is below, list end is above.
    var positions = hasBranches
      ? mainStations.map(function (_, i) { return slotY(i); })
      : mainStations.map(function (_, i) { return count === 1 ? (72 + H) / 2 : reference ? first + (Ref.stations[i].y - 144) * (last - first) / 645 : first + i * (last - first) / (count - 1); }).reverse();
    branchMetas.forEach(function (bm) {
      bm.positions = bm.slots.map(slotY);
      bm.junctionY = positions[bm.junctionIndex];
    });
    var currentBranch = currentBranchInfo ? currentBranchInfo.branch : null;
    var lineColor = (currentBranch && currentBranch.color) || state.color;
    var mainLineColor = state.color;
    var fg = Core.contrastTextColor(lineColor);
    var mainMarkerLocal = !hasBranches ? 218 : (double ? 195 : 258);
    var branchCenterLocal = double
      ? (mainMarkerLocal + Math.round(118 + 62 * unit))
      : (mainMarkerLocal - Math.round(104 + 28 * unit));
    var mainNameLeft = mainMarkerLocal + 73;

    function effectiveTransfers(s) {
      var list = (s.transfers || []).slice();
      branchMetas.forEach(function (bm) {
        if (bm.branch.junctionId !== s.id || !bm.autoTransfer) return;
        var at = bm.autoTransfer;
        var exists = list.some(function (t) {
          return (at.type === 'text' && t.type === 'text' && t.nameZh === at.nameZh)
            || (at.number && t.number === at.number);
        });
        if (!exists && list.length < (State.MAX_TRANSFERS || 4)) list.push(at);
      });
      return list;
    }
    function mainInBranchSpan(i) {
      return branchMetas.some(function (bm) { return i >= bm.slotMin && i <= bm.slotMax; });
    }
    function mainIsBranchJunction(i) {
      return branchMetas.find(function (bm) { return bm.junctionIndex === i; }) || null;
    }
    function tint(factor) {return '#'+state.muted.slice(1).match(/../g).map(function(v){return Math.round(parseInt(v,16)*factor).toString(16).padStart(2,'0');}).join('');}
    function x(left,width) {return origin+(mirror?512-left-width:left);}
    function point(left) {return origin+(mirror?512-left:left);}
    function node(tag,attrs,text,bounds,matrix,label) {
      if(context) {attrs['data-element-key']=context.key; if(context.id)attrs['data-station-id']=context.id;}
      var n={tag:tag,attrs:attrs}; if(text!==undefined)n.text=text;if(bounds)n.bounds=bounds;
      if(matrix){n.matrix=matrix;attrs.transform='matrix('+matrix.join(' ')+')';}if(label){n.label=label;attrs['aria-label']=label;}
      nodes.push(n);return n;
    }
    function rect(left,top,width,height,fill,role) {node('rect',{x:left,y:top,width:width,height:height,fill:fill,'data-role':role});}
    function circle(cx,cy,r,fill,stroke,sw,role) {node('circle',{cx:cx,cy:cy,r:r,fill:fill,stroke:stroke||'none','stroke-width':sw||0,'data-role':role});}
    function outline(asset,left,top,k,fill,role,label) {
      var b=asset.bounds, width=b.width*k;
      node('path',{d:asset.d,fill:fill,'fill-rule':'nonzero','data-role':role},undefined,b,[k,0,0,k,x(left,width)-b.x*k,top-b.y*k],label);
    }
    function fitted(value,size,maxWidth,maxHeight,weight,family) {
      var m;
      for(var i=0;i<6;i++) {
        var b=measure.ink(value,family,weight,size),a=measure.ascent(value,family,weight,size),d=measure.descent(value,family,weight,size);
        m={size:size,abl:b.abl,width:b.abl+b.abr,height:a+d,ascent:a};
        var k=Math.min(1,maxWidth/Math.max(.001,m.width),maxHeight/Math.max(.001,m.height));
        if(k>=.9999)break;size*=k*.999;
      }
      return m;
    }
    function text(value,left,top,size,maxWidth,maxHeight,fill,weight,role,align,family,scaleFont) {
      if(!value)return;family=family||Core.FONT_ZH;weight=weight||400;
      var m=fitted(value,size*(scaleFont===false?1:state.fontScale),maxWidth,maxHeight,weight,family);
      if(align==='center')left+=(maxWidth-m.width)/2;
      node('text',{x:x(left,m.width)+m.abl,y:top+m.ascent,fill:fill,'font-size':m.size,'font-family':family,'font-weight':weight,'data-role':role},value,{x:x(left,m.width),y:top,width:m.width,height:m.height,maxWidth:maxWidth});
    }
    function lettering(value,asset,left,top,maxWidth,maxHeight,fill,weight,role,align,size,assetScale) {
      if(!value)return;
      if(asset) {
        var k=Math.min((assetScale||1)*state.fontScale,maxWidth/asset.bounds.width,maxHeight/asset.bounds.height);
        if(align==='center')left+=(maxWidth-asset.bounds.width*k)/2;
        outline(asset,left,top,k,fill,role,value);
      } else text(value,left,top,size||24,maxWidth,maxHeight,fill,weight,role,align);
    }
    function box(n) {
      var a=n.attrs,b=n.bounds,m=n.matrix;
      if(b) {
        if(!m)return b;
        var corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]];
        var xs=corners.map(function(p){return p[0]*m[0]+p[1]*m[2]+m[4];}),ys=corners.map(function(p){return p[0]*m[1]+p[1]*m[3]+m[5];});
        return{x:Math.min.apply(null,xs),y:Math.min.apply(null,ys),width:Math.max.apply(null,xs)-Math.min.apply(null,xs),height:Math.max.apply(null,ys)-Math.min.apply(null,ys)};
      }
      if(n.tag==='circle'){var r=a.r+(a['stroke-width']||0)/2;return{x:a.cx-r,y:a.cy-r,width:r*2,height:r*2};}
      if(n.tag==='rect')return{x:a.x,y:a.y,width:a.width,height:a.height};
      if(n.tag==='line'){var s=(a['stroke-width']||0)/2;return{x:Math.min(a.x1,a.x2)-s,y:Math.min(a.y1,a.y2)-s,width:Math.abs(a.x2-a.x1)+s*2,height:Math.abs(a.y2-a.y1)+s*2};}
      var pts=a.points.split(' ').map(function(p){return p.split(',').map(Number);});
      var xx=pts.map(function(p){return p[0];}),yy=pts.map(function(p){return p[1];});
      return{x:Math.min.apply(null,xx),y:Math.min.apply(null,yy),width:Math.max.apply(null,xx)-Math.min.apply(null,xx),height:Math.max.apply(null,yy)-Math.min.apply(null,yy)};
    }
    function placeInk(n,k,dx,dy) {
      // Keep SVG geometry and the ink used by selection/export in the same coordinates.
      if(n.matrix||n.tag==='text') {
        var m=n.matrix||[1,0,0,1,0,0];
        n.matrix=m.map(function(v,i){return v*k+(i===4?dx:i===5?dy:0);});
        n.attrs.transform='matrix('+n.matrix.join(' ')+')';
      } else if(n.tag==='circle') {
        n.attrs.cx=n.attrs.cx*k+dx;n.attrs.cy=n.attrs.cy*k+dy;n.attrs.r*=k;
        n.attrs['stroke-width']*=k;
      } else if(n.tag==='rect') {
        n.attrs.x=n.attrs.x*k+dx;n.attrs.y=n.attrs.y*k+dy;n.attrs.width*=k;n.attrs.height*=k;
        if(n.attrs.rx)n.attrs.rx*=k;
      } else if(n.tag==='line') {
        ['x1','x2'].forEach(function(a){n.attrs[a]=n.attrs[a]*k+dx;});
        ['y1','y2'].forEach(function(a){n.attrs[a]=n.attrs[a]*k+dy;});n.attrs['stroke-width']*=k;
      }
    }
    function begin(key,id,label,kind) {context={key:key,id:id,label:label,kind:kind,start:nodes.length};}
    function end() {
      var slice=nodes.slice(context.start);if(!slice.length){context=null;return;}
      var boxes=slice.map(box),left=Math.min.apply(null,boxes.map(function(b){return b.x;})),top=Math.min.apply(null,boxes.map(function(b){return b.y;}));
      var right=Math.max.apply(null,boxes.map(function(b){return b.x+b.width;})),bottom=Math.max.apply(null,boxes.map(function(b){return b.y+b.height;}));
      var offset=state.adjustments[context.key]||{x:0,y:0};
      slice.forEach(function(n){if(offset.x||offset.y)n.attrs.transform='translate('+offset.x+' '+offset.y+') '+(n.attrs.transform||'');});
      elements.push({key:context.key,stationId:context.id,label:context.label,kind:context.kind,box:{x:left+offset.x,y:top+offset.y,width:right-left,height:bottom-top}});context=null;
    }
    function fittedInCircle(value,size,radius,maxHeight,weight,family) {
      var safe=radius*.86,m;
      for(var i=0;i<10;i++) {
        var b=measure.ink(value,family,weight,size),a=measure.ascent(value,family,weight,size),d=measure.descent(value,family,weight,size);
        m={size:size,abl:b.abl,width:Math.max(.001,b.abl+b.abr),height:Math.max(.001,a+d),ascent:a};
        var corner=Math.hypot(m.width/2,m.height/2);
        var k=Math.min(1,safe/Math.max(.001,corner),maxHeight/m.height,(safe*1.92)/m.width);
        if(k>=.9999)break;size*=Math.max(.1,k)*.995;
      }
      return m;
    }
    function numeral(value,cx,cy,fill,role,collection,height,width,circleRadius) {
      var asset=collection[value];
      if(asset){var b=asset.bounds,k=Math.min(1,height/b.height,width/b.width);outline(asset,cx+(b.x-asset.center[0])*k,cy+(b.y-asset.center[1])*k,k,fill,role,value);}
      else if(/^\d+$/.test(value)&&(role==='vertical-station-code'||role==='vertical-badge-code')) {
        var digits=value.split('').map(function(c){return Ref.stationDigits[c];}),gap=2;
        var total=digits.reduce(function(w,d){return w+d.bounds.width;},0)+gap*(digits.length-1);
        var normalHeight=Ref.numbers['01'].bounds.height;
        var target=role==='vertical-station-code'?normalHeight:Math.min(height,role==='vertical-badge-code'||role==='vertical-badge-line'?Ref.badge['07'].bounds.height:height);
        var scale=Math.min(target/normalHeight,width/total),left=cx-total*scale/2;
        if(mirror)left=cx+total*scale/2;
        digits.forEach(function(d,i){
          var offset=mirror?left-d.bounds.width*scale:left;
          outline(d,offset,cy+(d.bounds.y-d.baseline+9)*scale,scale,fill,role,value[i]);
          left+=(mirror?-1:1)*(d.bounds.width+gap)*scale;
        });
      }
      else {
        var family=/^[A-Za-z0-9]+$/.test(value)?Core.FONT_NUM:Core.FONT_ZH;
        var m=circleRadius?fittedInCircle(value,height/.9,circleRadius,height,400,family):fitted(value,height/.9,width,height,400,family);
        node('text',{x:point(cx)-m.width/2+m.abl,y:cy-m.height/2+m.ascent,fill:fill,'font-size':m.size,'font-family':family,'font-weight':400,'data-role':role},value,{x:point(cx)-m.width/2,y:cy-m.height/2,width:m.width,height:m.height,maxWidth:width});
      }
    }
    function caption(s,y,isCurrent,paint,opts) {
      var sample=!hasBranches && Ref.stations.find(function(r){return r.zh===s.zh;}), assets=sample&&sample.normal;
      var sourceY=sample&&sample.y;
      var customLeft = opts && opts.left !== undefined ? opts.left : null;
      var customRight = opts && opts.right !== undefined ? opts.right : null;
      var alignRight = !!(opts && opts.alignRight);
      var zhMaxH = opts && opts.zhMaxH ? opts.zhMaxH : (isCurrent ? 26 : 23);
      var enMaxH = opts && opts.enMaxH ? opts.enMaxH : (isCurrent ? 16 : 15);
      var zhSize = opts && opts.zhSize ? opts.zhSize : (isCurrent ? 28 : 24);
      var enSize = opts && opts.enSize ? opts.enSize : 16;
      var zhOffY = opts && opts.zhOffY !== undefined ? opts.zhOffY : (isCurrent ? -24 : -21);
      var enOffY = opts && opts.enOffY !== undefined ? opts.enOffY : (isCurrent ? 11 : 9);
      ['zh','en'].forEach(function(lang) {
        var value = s[lang]; if (!value) return;
        var asset = customLeft === null && assets && (!sample || s[lang] === sample[lang]) && assets[lang];
        var left = asset ? asset.bounds.x - 4 : (customLeft !== null ? customLeft : mainNameLeft);
        var right = customRight !== null ? customRight : (isCurrent ? 464 : 504);
        var maxW = Math.max(12, right - left);
        var top = asset ? y + asset.bounds.y - 4 - sourceY : y + (lang === 'zh' ? zhOffY : enOffY);
        var maxH = lang === 'zh' ? zhMaxH : enMaxH;
        var size = lang === 'zh' ? zhSize : enSize;
        if (alignRight) {
          var fam = lang === 'zh' ? Core.FONT_ZH : Core.FONT_EN;
          var wt = isCurrent ? 600 : 400;
          var m = fitted(value, size * state.fontScale, maxW, maxH, wt, fam);
          var rx = right - m.width;
          node('text', { x: x(rx, m.width) + m.abl, y: top + m.ascent, fill: paint, 'font-size': m.size, 'font-family': fam, 'font-weight': wt, 'data-role': 'vertical-station-' + lang }, value, { x: x(rx, m.width), y: top, width: m.width, height: m.height, maxWidth: maxW });
        } else {
          lettering(value, asset, left, top, maxW, maxH, paint, isCurrent ? 600 : 400, 'vertical-station-' + lang, null, size);
        }
      });
    }
    function transfer(s,y,center,safeLeft,safeRight,itemsOverride,onBar) {
      var items = itemsOverride || s.transfers;
      if(!items.length)return;
      // Lay out in positive reading coordinates, then scale the whole secondary assembly.
      var previousOrigin=origin,previousMirror=mirror,start=nodes.length;origin=0;mirror=false;
      var textColor = onBar ? onBar.fg : '#000000';
      var ringColor = onBar ? onBar.fg : null;
      var ringWidth = onBar ? 2.5 : 0;
      ['zh','en'].forEach(function(lang){var a=Ref.transfer[lang];outline(a,a.bounds.x-4,y+a.bounds.y-4-655,1,textColor,'vertical-transfer-'+lang,lang==='zh'?'换乘':'Transfer');});
      var n=items.length,r=20,step=n<=2?48:46;
      items.forEach(function(t,i) {
        var cx=106+step*i,cy=y;
        if(t.type==='text') {
          circle(point(cx),cy,r,t.color,ringColor,ringWidth,'vertical-transfer-text-badge');
          var fg=Core.contrastTextColor(t.color);
          var tm=Core.circleTextMetrics(t.nameZh,'',measure,point(cx),cy,r);
          if(tm.zh) node('text',{x:tm.zh.x+tm.zh.abl,y:tm.zh.y+tm.zh.ascent,fill:fg,'font-size':tm.zh.size,'font-family':Core.FONT_ZH,'font-weight':400,'data-role':'vertical-transfer-text-zh'},t.nameZh.trim(),{x:tm.zh.x,y:tm.zh.y,width:tm.zh.width,height:tm.zh.height,maxWidth:tm.zh.width});
          return;
        }
        circle(point(cx),cy,r,t.color,ringColor,ringWidth,'vertical-transfer-circle');
        numeral(t.number,cx,cy,Core.contrastTextColor(t.color),'vertical-transfer-number',Ref.transferNumbers,r*1.1,r*1.7,r);
      });
      var lastTransfer=items[n-1],suffixShift=(n-1)*step;
      if(lastTransfer.type!=='text') {
        ['lineZh','lineEn'].forEach(function(lang){var a=Ref.transfer[lang];outline(a,a.bounds.x-4+suffixShift,y+a.bounds.y-4-655,1,textColor,'vertical-transfer-label',lang==='lineZh'?'号线':'Line');});
      } else if(!lastTransfer.nameZh.trim().endsWith('线')) {
        var zhAsset=Ref.transfer.lineZh,enAsset=Ref.transfer.lineEn;
        var suffixLeft=zhAsset.bounds.x-4+suffixShift;
        var mLine=fitted('线',26,28,zhAsset.bounds.height,400,Core.FONT_ZH);
        var lineTop=y+zhAsset.bounds.y-4-655+(zhAsset.bounds.height-mLine.height)/2;
        node('text',{x:point(suffixLeft)+mLine.abl,y:lineTop+mLine.ascent,fill:textColor,'font-size':mLine.size,'font-family':Core.FONT_ZH,'font-weight':400,'data-role':'vertical-transfer-label'},'线',{x:point(suffixLeft),y:lineTop,width:mLine.width,height:mLine.height,maxWidth:28});
        outline(enAsset,enAsset.bounds.x-4+suffixShift,y+enAsset.bounds.y-4-655,1,textColor,'vertical-transfer-label','Line');
      }
      var assembly=nodes.slice(start),boxes=assembly.map(box);
      var left=Math.min.apply(null,boxes.map(function(b){return b.x;})),right=Math.max.apply(null,boxes.map(function(b){return b.x+b.width;}));
      var topB=Math.min.apply(null,boxes.map(function(b){return b.y;})),botB=Math.max.apply(null,boxes.map(function(b){return b.y+b.height;}));
      var span=Math.max(1,right-left), hSpan=Math.max(1,botB-topB);
      var maxSpan=Math.max(1,safeRight-safeLeft);
      var k=Math.min(.75*Math.min(1,state.fontScale),maxSpan/span);
      if (onBar && onBar.maxHeight) k = Math.min(k, onBar.maxHeight / hSpan);
      var placedLeft=Core.clamp(center-span*k/2,safeLeft,safeRight-span*k);
      var dx=placedLeft-left*k,dy=y*(1-k);
      assembly.forEach(function(n){placeInk(n,k,dx,dy);});
      origin=previousOrigin;mirror=previousMirror;
    }
    function column(which,dir,reverse) {
      origin=double&&which==='right'?W-512:0;mirror=reverse;
      var top=positions[count-1],bottom=positions[0],verticalDir=-dir;
      var markerX=point(mainMarkerLocal),barLeft=markerX+(x(mainMarkerLocal,64)-markerX)*unit;
      var currentBM = currentBranchInfo ? branchMetas[currentBranchInfo.branchIndex] : null;
      var enteringMainFromBranch = !!(currentBM && dir === -currentBM.travelDir);
      var mainStartIdx = currentMainIdx >= 0 ? currentMainIdx : (enteringMainFromBranch ? currentBM.junctionIndex : -1);
      var cy = mainStartIdx >= 0 ? positions[mainStartIdx] : positions[0];
      var terminal = mainStartIdx >= 0 ? (mainStartIdx === (dir === 1 ? count - 1 : 0)) : true;
      var initial = mainStartIdx >= 0 ? (mainStartIdx === (dir === 1 ? 0 : count - 1)) : false;
      var barTop=top-(!terminal&&verticalDir===-1?3.059:40)*unit,barBottom=bottom+(!terminal&&verticalDir===1?3.059:40)*unit;
      columns.push({side:which,direction:dir,verticalDirection:verticalDir,positions:positions.slice(),markerX:markerX,badgeX:markerX+(point(mainMarkerLocal+32)-markerX)*unit,unit:unit});
      rect(barLeft,barTop,64*unit,barBottom-barTop,state.muted,'vertical-bar');
      if(!terminal) {
        var activeTop=initial||verticalDir===-1?barTop:cy,activeBottom=initial||verticalDir===1?barBottom:cy;
        rect(barLeft,activeTop,64*unit,activeBottom-activeTop,mainLineColor,'vertical-active-bar');
        var endpoint=(dir===1?top:bottom)-verticalDir*25.941*unit;
        var pts=[[mainMarkerLocal,1.941],[mainMarkerLocal+64,-35],[mainMarkerLocal+64,29],[mainMarkerLocal,65.941]].map(function(p,i){var py=endpoint+p[1]*unit*verticalDir;return[markerX+(point(p[0])-markerX)*unit,i<2?Core.clamp(py,barTop,barBottom):py];});
        node('polygon',{points:pts.map(function(p){return p.join(',');}).join(' '),fill:mainLineColor,'data-role':'vertical-tail','data-column-side':which,'data-direction':dir});
      }

      // 绘制各支线圆弧拐臂与竖带（单列向换乘侧弯出，双列向外翼弯出，与官方高架站纵向图一致）
      function branchModeFor(bm) {
        var forwardBranch = dir === bm.travelDir;
        if (currentMainIdx >= 0) {
          return (forwardBranch && (bm.junctionIndex - currentMainIdx) * dir >= 0) ? 'full' : 'none';
        }
        if (currentBM === bm) {
          return forwardBranch ? 'partial-outward' : 'partial-inward';
        }
        if (enteringMainFromBranch) {
          return (forwardBranch && (bm.junctionIndex - currentBM.junctionIndex) * dir >= 0) ? 'full' : 'none';
        }
        return 'none';
      }
      var bBarW = 36 * unit;
      var branchBarCenterX = point(branchCenterLocal);
      var mainBarCenterX = barLeft + 32 * unit;
      var colBranchRender = {};
      branchMetas.forEach(function (bm) {
        var bMode = branchModeFor(bm);
        var bColor = bm.branch.color || mainLineColor;
        var bVDir = -bm.travelDir; // travelDir=+1 向上(-1)，travelDir=-1 向下(+1)
        var lastY = bm.positions[bm.positions.length - 1];
        var endY = lastY + bVDir * 32 * unit;
        var slanted = bMode === 'full' || bMode === 'partial-outward';
        var fullShape = buildVerticalBranchPath(mainBarCenterX, bm.junctionY, branchBarCenterX, endY, bBarW, bVDir, slanted);
        colBranchRender[bm.index] = {
          mode: bMode,
          barFill: (bMode === 'full' || bMode === 'partial-inward') ? bColor : state.muted,
          R: fullShape.R,
        };
        node('path', { d: fullShape.d, fill: state.muted, 'data-role': 'vertical-branch-bar', 'data-column-side': which }, undefined, fullShape.bounds);
        if (bMode === 'full') {
          node('path', { d: fullShape.d, fill: bColor, 'data-role': 'vertical-branch-active-bar', 'data-column-side': which }, undefined, fullShape.bounds);
        } else if (bMode === 'partial-outward' && currentBranchInfo) {
          var bCurY = bm.positions[currentBranchInfo.stationIndex];
          var eInY = endY - bVDir * bBarW * .7;
          var hSign = branchBarCenterX >= mainBarCenterX ? 1 : -1;
          var xOut = branchBarCenterX + hSign * bBarW / 2;
          var xIn = branchBarCenterX - hSign * bBarW / 2;
          var dOut = 'M ' + xOut + ' ' + bCurY + ' L ' + xOut + ' ' + endY + ' L ' + xIn + ' ' + eInY + ' L ' + xIn + ' ' + bCurY + ' Z';
          node('path', { d: dOut, fill: bColor, 'data-role': 'vertical-branch-active-bar', 'data-column-side': which }, undefined, { x: Math.min(xOut, xIn), y: Math.min(bCurY, endY), width: bBarW, height: Math.abs(endY - bCurY) });
        } else if (bMode === 'partial-inward' && currentBranchInfo) {
          var bInY = bm.positions[currentBranchInfo.stationIndex];
          var inwardShape = buildVerticalBranchPath(mainBarCenterX, bm.junctionY, branchBarCenterX, bInY, bBarW, bVDir, false);
          node('path', { d: inwardShape.d, fill: bColor, 'data-role': 'vertical-branch-active-bar', 'data-column-side': which }, undefined, inwardShape.bounds);
        }
      });

      mainStations.forEach(function(s,i) {
        var y=positions[i],active=mainStartIdx>=0&&(i-mainStartIdx)*dir>=0,ink=active?'#000000':tint(.7),marker=active?mainLineColor:tint(.8),start=nodes.length;
        var isCurrent = i === currentMainIdx;
        begin('vertical:'+which+':'+s.id,s.id,s.zh||s.code,'vertical-station');
        var nameOpts = null;
        var captionInk = ink;
        var jBM = hasBranches ? mainIsBranchJunction(i) : null;
        if (hasBranches && double && mainInBranchSpan(i) && !isCurrent) {
          // 双列模式中，处于支线垂直覆盖区间的主线站名限宽在主线柱与支线柱之间的夹缝内，
          // 按 unit 反推缩放前限宽，避免多站压缩时白白浪费夹缝空间；分岔站站名则直接反白叠放在水平支线横臂内，避免挤压相邻站。
          if (jBM) {
            var jInfo = colBranchRender[jBM.index];
            var straightRight = mainMarkerLocal + (branchCenterLocal - jInfo.R - 4 - mainMarkerLocal) / unit;
            captionInk = Core.contrastTextColor(jInfo.barFill);
            nameOpts = {
              left: mainNameLeft, right: Math.max(mainNameLeft + 24, straightRight),
              zhMaxH: 16, enMaxH: 10,
              zhSize: 18, enSize: 11,
              zhOffY: -13.5, enOffY: 3.5,
            };
          } else {
            var gapRight = mainMarkerLocal + (branchCenterLocal - 22 * unit - mainMarkerLocal) / unit;
            nameOpts = {
              left: mainNameLeft, right: Math.max(mainNameLeft + 24, gapRight),
              zhMaxH: 21, enMaxH: 13,
              zhSize: 22, enSize: 14,
              zhOffY: -19, enOffY: 7,
            };
          }
        }
        if(isCurrent) {
          var curFg = Core.contrastTextColor(mainLineColor);
          var badgeLocalX = mainMarkerLocal + 32;
          rect(x(badgeLocalX, 512 - badgeLocalX),y-32,512 - badgeLocalX,64,mainLineColor,'vertical-current-band');
          circle(point(badgeLocalX),y,32,mainLineColor,null,0,'vertical-badge');
          circle(point(badgeLocalX),y,31,'none',curFg,2,'vertical-badge-ring');
          node('line',{x1:point(badgeLocalX-28),y1:y,x2:point(badgeLocalX+28),y2:y,stroke:curFg,'stroke-width':2,'stroke-linecap':'square','data-role':'vertical-badge-divider'});
          if(/^\d+$/.test(state.line))numeral(state.line,badgeLocalX,y-14,curFg,'vertical-badge-line',Ref.badge,24,50);
          else {
            var bm=Core.badgeTextMetrics(state.line,measure,point(badgeLocalX),y,30);
            node('text',{x:bm.x+bm.abl,y:bm.y+bm.ascent,fill:curFg,'font-size':bm.size,'font-family':Core.FONT_ZH,'font-weight':400,'data-role':'vertical-badge-line'},state.line,{x:bm.x,y:bm.y,width:bm.width,height:bm.height,maxWidth:bm.width});
          }
          numeral(s.code,badgeLocalX,y+14,curFg,'vertical-badge-code',Ref.badge,24,50);
          caption(s,y,true,curFg,nameOpts);
          var a=Ref.header.arrow,b=a.bounds,ax=b.x+b.width/2,ay=b.y+b.height/2;
          node('path',{d:a.d,fill:curFg,'data-role':'vertical-current-arrow','data-direction':dir,'data-column-side':which},undefined,b,[0,dir,-dir,0,point(488)+dir*ay,y-dir*ax]);
        } else {
          if(s.unopened) {
            circle(point(mainMarkerLocal),y,22,tint(.8),null,0,'vertical-station-unopened');
          } else {
            circle(point(mainMarkerLocal),y,20,state.background,null,0,'vertical-station-circle');
            circle(point(mainMarkerLocal),y,21,'none',marker,2,'vertical-station-ring');
            numeral(s.code,mainMarkerLocal,y,marker,'vertical-station-code',Ref.numbers,18,34);
          }
          caption(s,y,false,captionInk,nameOpts);
        }
        if(!double) {
          var tItems = effectiveTransfers(s);
          if (tItems.length) {
            var inSpan = hasBranches && mainInBranchSpan(i);
            var safeL, safeR, tCenter, onBarOpt = null;
            if (!hasBranches) {
              safeL = reverse ? 320 : 4; safeR = reverse ? 508 : 192; tCenter = reverse ? 406 : 106;
            } else if (jBM) {
              // 单列分岔站的换乘直接反白叠放在水平支线横臂直段内，并限高在横臂内部。
              var sjInfo = colBranchRender[jBM.index];
              var scrBarL = branchCenterLocal + sjInfo.R + 4;
              var scrBarR = mainMarkerLocal - 24 * unit;
              var scrL = reverse ? (512 - scrBarR) : scrBarL;
              var scrR = reverse ? (512 - scrBarL) : scrBarR;
              safeL = markerX + (scrL - markerX) / unit;
              safeR = markerX + (scrR - markerX) / unit;
              tCenter = (safeL + safeR) / 2;
              onBarOpt = { fg: Core.contrastTextColor(sjInfo.barFill), maxHeight: 36 * .84 };
            } else if (inSpan) {
              // 支线垂直覆盖区间内的主线换乘避开外侧支线柱，按实际夹缝反推缩放前限宽。
              var scrGapL = branchCenterLocal + 22 * unit;
              var scrGapR = mainMarkerLocal - 24 * unit;
              var gL = reverse ? (512 - scrGapR) : scrGapL;
              var gR = reverse ? (512 - scrGapL) : scrGapR;
              safeL = markerX + (gL - markerX) / unit;
              safeR = markerX + (gR - markerX) / unit;
              tCenter = (safeL + safeR) / 2;
            } else {
              var scrFullR = mainMarkerLocal - 24 * unit;
              var scrFullL = Math.max(4, scrFullR - 190 * unit);
              var fL = reverse ? (512 - scrFullR) : scrFullL;
              var fR = reverse ? (512 - scrFullL) : scrFullR;
              safeL = markerX + (fL - markerX) / unit;
              safeR = markerX + (fR - markerX) / unit;
              tCenter = (safeL + safeR) / 2;
            }
            transfer(s,y+(reference&&s.id===state.currentId?3:0),tCenter,safeL,safeR,tItems,onBarOpt);
          }
        }
        if(unit<1)nodes.slice(start).forEach(function(n){placeInk(n,unit,markerX*(1-unit),y*(1-unit));});
        end();
      });

      // 绘制各支线站点圆标、本站状态与外侧站名
      branchMetas.forEach(function (bm) {
        var bMode = branchModeFor(bm);
        var bColor = bm.branch.color || mainLineColor;
        var bCurFg = Core.contrastTextColor(bColor);
        var bIsCurBranch = currentBM === bm;
        bm.branch.stations.forEach(function (bs, k) {
          var by = bm.positions[k];
          var isBCurr = bIsCurBranch && currentBranchInfo && currentBranchInfo.stationIndex === k;
          var bActive = bMode === 'full'
            || (bMode === 'partial-outward' && currentBranchInfo && k >= currentBranchInfo.stationIndex)
            || (bMode === 'partial-inward' && currentBranchInfo && k <= currentBranchInfo.stationIndex);
          var bInk = bActive ? '#000000' : tint(.7);
          var bMarker = bActive ? bColor : tint(.8);
          var bStart = nodes.length;
          begin('vertical:' + which + ':' + bs.id, bs.id, bs.zh || bs.code, 'vertical-station');
          var bNameOpts = double
            ? { left: branchCenterLocal + 22, right: branchCenterLocal + (506 - branchCenterLocal) / unit, alignRight: false, zhMaxH: isBCurr ? 22 : 20, enMaxH: 13, zhSize: isBCurr ? 23 : 21, enSize: 14, zhOffY: -19, enOffY: 6 }
            : { left: branchCenterLocal - (branchCenterLocal - 6) / unit, right: branchCenterLocal - 22, alignRight: true, zhMaxH: isBCurr ? 22 : 20, enMaxH: 13, zhSize: isBCurr ? 23 : 21, enSize: 14, zhOffY: -19, enOffY: 6 };
          if (isBCurr) {
            circle(point(branchCenterLocal), by, 22, bColor, null, 0, 'vertical-badge');
            circle(point(branchCenterLocal), by, 21, 'none', bCurFg, 2, 'vertical-badge-ring');
            numeral(bs.code, branchCenterLocal, by, bCurFg, 'vertical-badge-code', Ref.badge, 18, 32);
            caption(bs, by, true, bColor, bNameOpts);
          } else if (bs.unopened) {
            circle(point(branchCenterLocal), by, 17, tint(.8), null, 0, 'vertical-station-unopened');
            caption(bs, by, false, bInk, bNameOpts);
          } else {
            circle(point(branchCenterLocal), by, 15, state.background, null, 0, 'vertical-station-circle');
            circle(point(branchCenterLocal), by, 16, 'none', bMarker, 2, 'vertical-station-ring');
            numeral(bs.code, branchCenterLocal, by, bMarker, 'vertical-station-code', Ref.numbers, 14, 26);
            caption(bs, by, false, bInk, bNameOpts);
          }
          if (!double && bs.transfers && bs.transfers.length) {
            var bOutOfMain = bm.slots[k] < 0 || bm.slots[k] >= count;
            var btL = branchCenterLocal + 22;
            var btR = bOutOfMain ? 504 : (mainMarkerLocal - 24);
            var bsL = reverse ? (512 - btR) : btL;
            var bsR = reverse ? (512 - btL) : btR;
            transfer(bs, by, (bsL + bsR) / 2, bsL, bsR, bs.transfers);
          }
          if (unit < 1) nodes.slice(bStart).forEach(function (n) { placeInk(n, unit, point(branchCenterLocal) * (1 - unit), by * (1 - unit)); });
          end();
        });
      });
    }
    rect(0,0,W,H,state.background,'vertical-background');rect(0,0,W,72,lineColor,'vertical-header');
    var columnDirections=State.verticalColumnDirections(state);
    columnDirections.forEach(function(item){column(item.side,item.direction,double?item.side==='left':item.side==='right');});
    origin=0;mirror=false;
    if(double) {
      var centerSafeL = hasBranches ? (512 - mainMarkerLocal + 24) : 320;
      var centerSafeR = W - centerSafeL;
      mainStations.forEach(function(s,i){
        var tItems = effectiveTransfers(s);
        if(!tItems.length)return;
        begin('vertical:transfer:'+s.id,s.id,s.zh+' · 换乘','vertical-transfer');
        var start=nodes.length,y=positions[i];
        transfer(s,y+(reference&&s.id===state.currentId?3:0),W/2,centerSafeL,centerSafeR,tItems);
        if(unit<1)nodes.slice(start).forEach(function(n){placeInk(n,unit,W/2*(1-unit),y*(1-unit));});end();
      });
      // 双列模式下，位于主线末端以外（中央无主线换乘占位）的支线站点换乘同样居中绘制于中央走廊。
      branchMetas.forEach(function (bm) {
        bm.branch.stations.forEach(function (bs, k) {
          if (!bs.transfers || !bs.transfers.length) return;
          if (bm.slots[k] >= 0 && bm.slots[k] < count) return;
          begin('vertical:transfer:' + bs.id, bs.id, bs.zh + ' · 换乘', 'vertical-transfer');
          var start = nodes.length, by = bm.positions[k];
          transfer(bs, by, W / 2, centerSafeL, centerSafeR, bs.transfers);
          if (unit < 1) nodes.slice(start).forEach(function (n) { placeInk(n, unit, W / 2 * (1 - unit), by * (1 - unit)); });
          end();
        });
      });
      [W/3,W*2/3].forEach(function(xx){node('line',{x1:xx,y1:0,x2:xx,y2:72,stroke:fg,'stroke-width':3,'data-role':'vertical-header-divider'});});
    } else node('line',{x1:256,y1:0,x2:256,y2:72,stroke:fg,'stroke-width':3,'data-role':'vertical-header-divider'});
    var here=currentBranchInfo ? currentBranchInfo.branch.stations[currentBranchInfo.stationIndex] : mainStations[current];
    begin('vertical:title',here.id,here.zh,'vertical-title');
    ['zh','en'].forEach(function(lang) {
      var asset=null;
      var left=double?W/3+8:264, width=double?W/3-16:240, top=lang==='zh'?13.2314:45.8555;
      if(!double&&state.verticalVariant==='right')mirror=true;
      if(asset&&!double&&state.fontScale===1)outline(asset,asset.bounds.x-4,asset.bounds.y-4,1,fg,'vertical-title-'+lang,here[lang]);
      else lettering(here[lang],asset,left,top,width,lang==='zh'?26:16,fg,600,'vertical-title-'+lang,'center',lang==='zh'?28:18);
    });end();mirror=false;
    function directionHeader(which,dir) {
      origin=double&&which==='right'?W-512:0;mirror=which==='right';
      var terminal=mainStations[dir===1?count-1:0];
      begin('vertical:direction:'+which,null,'前往'+terminal.zh,'vertical-direction');
      // Header arrows follow the panel side; the route body uses verticalDir.
      var a=Ref.header.arrow,b=a.bounds,cx=origin+(mirror?488:24),horizontal=mirror?-1:1;
      node('path',{d:a.d,fill:fg,'data-role':'vertical-direction-arrow','data-direction':dir},undefined,b,[horizontal,0,0,1,cx-horizontal*28,-4]);
      var textStart=nodes.length,top=0;
      ['zh','en'].forEach(function(lang) {
        var asset=null,value=lang==='zh'?terminal.zh+'方向':'To '+(terminal.en||terminal.zh);
        var left=50,maxHeight=lang==='zh'?22:14;
        lettering(value,asset,left,top,double?W/3-58:194,maxHeight,fg,400,'vertical-direction-'+lang,null,lang==='zh'?28:18,asset?maxHeight/asset.bounds.height:1);
        top+=box(nodes[nodes.length-1]).height+(lang==='zh'?8:0);
      });
      nodes.slice(textStart).forEach(function(n){placeInk(n,1,0,(72-top)/2);});end();
    }
    columnDirections.forEach(function(item){directionHeader(item.side,item.direction);});
    var output=state.sizes.vertical,scale=geometry.scale,usedFonts={};
    nodes.forEach(function(n){if(n.tag==='text'){usedFonts[n.attrs['font-family']===Core.FONT_NUM?'num400':'zh'+n.attrs['font-weight']]=true;if(n.attrs['font-family']===Core.FONT_NUM&&/[^\x00-\x7F]/.test(n.text))usedFonts.zh400=true;}});
    var stationIds = mainStations.map(function (s) { return s.id; });
    branchMetas.forEach(function (bm) { bm.branch.stations.forEach(function (bs) { stationIds.push(bs.id); }); });
    return {width:W,height:H,output:output,nodes:nodes,elements:elements,columns:columns,stationIds:stationIds,usedFonts:usedFonts,background:state.background,frame:{scale:scale,x:(output.width-W*scale)/2,y:(output.height-H*scale)/2}};
  }
  global.PlatformVertical={metrics:metrics};
})(typeof window!=='undefined'?window:globalThis);
