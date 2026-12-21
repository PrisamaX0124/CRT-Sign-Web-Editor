/**
 * templates.js — 三套编辑器各自的内置参考模板（只读示例，支持一键套用并撤销）
 */
(function (global) {
  'use strict';

  function buildGuidanceTemplates(State) {
    if (!State) return [];
    function makeBoard(setup) {
      const sign = State.createSign();
      return setup(sign);
    }
    return [
      {
        id: 'tpl-guidance-ride',
        name: '乘车方向（单行）',
        summary: '左箭头 + 1号线 + 终点站名',
        build() {
          let s = makeBoard(sign => State.setSignWidthUnits(State.updateSignSettings(sign, { rowHeight: 192, frameWidth: 8 }), 4));
          const row = s.rows[0].id;
          s = State.addElement(s, row, State.createElement('icon', { icon: 'arrow_left' }));
          s = State.addElement(s, row, State.createElement('number-line', { lines: [{ number: '1', color: '#E4002B' }] }));
          s = State.addElement(s, row, State.createElement('bilingual-text', { textZh: '往璧山', textEn: 'To Bishan' }));
          return s;
        },
      },
      {
        id: 'tpl-guidance-transfer',
        name: '多线换乘（双行）',
        summary: '1/6号线双行换乘导向',
        build() {
          let s = makeBoard(sign => State.setSignWidthUnits(State.updateSignSettings(sign, { rowHeight: 192, frameWidth: 8 }), 5));
          s = State.addRow(s);
          const r1 = s.rows[0].id;
          const r2 = s.rows[1].id;
          s = State.addElement(s, r1, State.createElement('icon', { icon: 'arrow_up' }));
          s = State.addElement(s, r1, State.createElement('number-line', { lines: [{ number: '1', color: '#E4002B' }, { number: '6', color: '#F67599' }] }));
          s = State.addElement(s, r1, State.createElement('bilingual-text', { textZh: '换乘', textEn: 'Transfer' }));
          s = State.addElement(s, r2, State.createElement('icon', { icon: 'arrow_right' }));
          s = State.addElement(s, r2, State.createElement('text-line', { text: '环', textEn: 'Loop Line', blockColor: '#F2A900' }));
          s = State.addElement(s, r2, State.createElement('bilingual-text', { textZh: '环线站厅', textEn: 'Loop Line Concourse' }));
          return s;
        },
      },
      {
        id: 'tpl-guidance-exit',
        name: '出口引导（出口黄）',
        summary: '标准出口编号 + 地标 + 方向',
        build() {
          let s = makeBoard(sign => State.setSignWidthUnits(State.updateSignSettings(sign, { rowHeight: 192, frameWidth: 8, backgroundColor: '#1F2329' }), 4));
          const row = s.rows[0].id;
          s = State.addElement(s, row, State.createElement('exit', { code: '1', color: '#F7D917' }));
          s = State.addElement(s, row, State.createElement('bilingual-text', { textZh: '解放碑步行街', textEn: 'Jiefangbei Pedestrian Street', color: '#FFFFFF' }));
          s = State.addElement(s, row, State.createElement('icon', { icon: 'arrow_right', color: '#FFFFFF', elementAlign: 'right' }));
          return s;
        },
      },
      {
        id: 'tpl-guidance-facility',
        name: '站内设施（电梯/洗手间）',
        summary: '常用服务图标组合示例',
        build() {
          let s = makeBoard(sign => State.setSignWidthUnits(State.updateSignSettings(sign, { rowHeight: 192, frameWidth: 8 }), 4));
          const row = s.rows[0].id;
          s = State.addElement(s, row, State.createElement('icon', { icon: 'elevator' }));
          s = State.addElement(s, row, State.createElement('icon', { icon: 'toilet' }));
          s = State.addElement(s, row, State.createElement('bilingual-text', { textZh: '无障碍电梯 · 卫生间', textEn: 'Elevator · Restroom' }));
          s = State.addElement(s, row, State.createElement('icon', { icon: 'arrow_right', elementAlign: 'right' }));
          return s;
        },
      },
    ];
  }

  function buildTransferTemplates(TransferState) {
    if (!TransferState) return [];
    return [
      {
        id: 'tpl-transfer-single',
        name: '单线直行换乘（1号线）',
        summary: '版式 A · 单条线路直行指示',
        build() {
          let s = TransferState.create();
          s = TransferState.settings(s, { mode: 'guidance', arrangement: '1', city: 'chongqing' });
          s = TransferState.changeLine(s, 'first', { name: '1', color: '#E4002B' });
          s = TransferState.changeDirection(s, 'upper', 'up');
          return s;
        },
      },
      {
        id: 'tpl-transfer-dual',
        name: '双线共用方向（1/6号线）',
        summary: '版式 A · 两条线路同方向换乘',
        build() {
          let s = TransferState.create();
          s = TransferState.settings(s, { mode: 'guidance', arrangement: '2', city: 'chongqing' });
          s = TransferState.changeLine(s, 'first', { name: '1', color: '#E4002B' });
          s = TransferState.changeLine(s, 'second', { name: '6', color: '#F67599' });
          s = TransferState.changeDirection(s, 'upper', 'right');
          return s;
        },
      },
      {
        id: 'tpl-transfer-grouped',
        name: '上下分组换乘（1 / 6 / 环线）',
        summary: '版式 B · 上 1 下 2 分方向引导',
        build() {
          let s = TransferState.create();
          s = TransferState.settings(s, { mode: 'separate', arrangement: '1+2', city: 'chongqing' });
          s = TransferState.changeLine(s, 'first', { name: '1', color: '#E4002B' });
          s = TransferState.changeLine(s, 'second', { name: '6', color: '#F67599' });
          s = TransferState.changeLine(s, 'third', { name: '环线', englishName: 'Loop Line', color: '#F2A900' });
          s = TransferState.changeDirection(s, 'upper', 'left');
          s = TransferState.changeDirection(s, 'lower', 'right');
          return s;
        },
      },
    ];
  }

  function buildPlatformTemplates(PlatformState) {
    if (!PlatformState) return [];
    return [
      {
        id: 'tpl-platform-metro1',
        name: '地铁 1 号线示例（5 站含换乘）',
        summary: '标准地铁 192px 吊板，含换乘圆标',
        build() {
          const base = PlatformState.create();
          const stations = PlatformState.parseStations([
            '01|朝天门|Chaotianmen|',
            '02|小什字|Xiaoshizi|6',
            '03|较场口|Jiaochangkou|2',
            '04|七星岗|Qixinggang|10',
            '05|两路口|Lianglukou|3',
          ].join('\n'), 'chongqing');
          return PlatformState.settings(PlatformState.replaceStations(base, stations), {
            city: 'chongqing',
            line: '1',
            lineName: '1号线',
            color: '#E4002B',
            currentId: stations[2].id,
            mode: 'route',
          });
        },
      },
      {
        id: 'tpl-platform-monorail2',
        name: '单轨 2 号线示例（单轨短边）',
        summary: '256px 单轨高度，含李子坝/牛角沱',
        build() {
          const base = PlatformState.create();
          const stations = PlatformState.parseStations([
            '01|较场口|Jiaochangkou|1',
            '02|临江门|Linjiangmen|',
            '03|黄花园|Huanghuayuan|',
            '04|牛角沱|Niujiaotuo|3',
            '05|李子坝|Liziba|',
          ].join('\n'), 'chongqing');
          let next = PlatformState.settings(PlatformState.replaceStations(base, stations), {
            city: 'chongqing',
            line: '2',
            lineName: '2号线',
            color: '#007A33',
            currentId: stations[4].id,
            mode: 'route',
          });
          return PlatformState.setHangingHeight(next, 256);
        },
      },
      {
        id: 'tpl-platform-loop',
        name: '环线示例（含暂未开通站）',
        summary: '文字线路 + 暂缓开通站点演示',
        build() {
          const base = PlatformState.create();
          const stations = PlatformState.parseStations([
            '01|重庆西站|Chongqing West Station|5',
            '02|上桥|Shangqiao|',
            '03|沙坪坝|Shapingba|1,9',
            '04|重庆大学|Chongqing University|',
            '05|玉带山|Yudaishan||暂未开通',
          ].join('\n'), 'chongqing');
          return PlatformState.settings(PlatformState.replaceStations(base, stations), {
            city: 'chongqing',
            line: '环线',
            lineName: '环线',
            color: '#F2A900',
            currentId: stations[2].id,
            mode: 'route',
          });
        },
      },
    ];
  }

  global.SignTemplates = {
    guidance: () => buildGuidanceTemplates(global.SignState),
    transfer: () => buildTransferTemplates(global.TransferState),
    platform: () => buildPlatformTemplates(global.PlatformState),
  };
})(typeof window !== 'undefined' ? window : globalThis);
