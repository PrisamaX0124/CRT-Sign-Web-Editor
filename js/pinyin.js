/**
 * pinyin.js — 纯本地离线中文转拼音（适配轨道交通站名与导向常用词）
 *
 * 零外部依赖：优先匹配轨道交通常用短语与多音字，再按 zh-CN 拼音序边界二分查找汉字读音。
 */
(function (global) {
  'use strict';

  // 轨道交通导向、站名常见整词与多音字词典（按最长优先匹配）
  const PHRASES = {
    '重庆北站北广场': 'Chongqing North Station North Square',
    '重庆北站南广场': 'Chongqing North Station South Square',
    '重庆西站': 'Chongqing West Station',
    '重庆北站': 'Chongqing North Station',
    '重庆东站': 'Chongqing East Station',
    '江北机场': 'Jiangbei Airport',
    '火车北站': 'North Railway Station',
    '火车西站': 'West Railway Station',
    '火车东站': 'East Railway Station',
    '人民广场': "People's Square",
    '解放碑': 'Jiefangbei',
    '较场口': 'Jiaochangkou',
    '临江门': 'Linjiangmen',
    '黄花园': 'Huanghuayuan',
    '牛角沱': 'Niujiaotuo',
    '李子坝': 'Liziba',
    '佛图关': 'Fotuguan',
    '大坪': 'Daping',
    '石油路': 'Shiyoulu',
    '歇台子': 'Xietaizi',
    '石桥铺': 'Shiqiaopu',
    '沙坪坝': 'Shapingba',
    '小龙坎': 'Xiaolongkan',
    '朝天门': 'Chaotianmen',
    '小什字': 'Xiaoshizi',
    '七星岗': 'Qixinggang',
    '两路口': 'Lianglukou',
    '鹅岭': 'Eling',
    '曾家岩': 'Zengjiayan',
    '红旗河沟': 'Hongqihegou',
    '观音桥': 'Guanyinqiao',
    '嘉州路': 'Jiazhoulu',
    '郑家院子': 'Zhengjiayuanzi',
    '唐家院子': 'Tangjiayuanzi',
    '弹子石': 'Danzishi',
    '长生桥': 'Changshengqiao',
    '茶园': 'Chayuan',
    '南坪': 'Nanping',
    '四公里': 'Sigongli',
    '五公里': 'Wugongli',
    '六公里': 'Liugongli',
    '二塘': 'Ertang',
    '鱼洞': 'Yudong',
    '璧山': 'Bishan',
    '跳磴': 'Tiaodeng',
    '江跳线': 'Jiangtiao Line',
    '璧铜线': 'Bitong Line',
    '环线': 'Loop Line',
    '机场线': 'Airport Line',
    '快线': 'Express Line',
    '市郊线': 'Suburban Line',
    '轨道交通': 'Rail Transit',
    '卫生间': 'Restroom',
    '洗手间': 'Restroom',
    '无障碍电梯': 'Elevator',
    '垂直电梯': 'Elevator',
    '手扶电梯': 'Escalator',
    '自动扶梯': 'Escalator',
    '出口': 'Exit',
    '出入口': 'Entrance/Exit',
    '换乘': 'Transfer',
    '进站': 'Entrance',
    '出站': 'Exit',
    '售票处': 'Tickets',
    '客服中心': 'Service Center',
    '安检': 'Security Check',
    '候车': 'Waiting Area',
    '站台': 'Platform',
    '站厅': 'Concourse',
    '方向': 'Direction',
    '开往': 'To',
    '往': 'To',
    '广场': 'Square',
    '公园': 'Park',
    '大学城': 'University Town',
    '大学': 'University',
    '医院': 'Hospital',
    '体育中心': 'Sports Center',
    '体育馆': 'Stadium',
    '图书馆': 'Library',
    '博物馆': 'Museum',
    '大剧院': 'Grand Theater',
    '高铁站': 'High-speed Railway Station',
    '火车站': 'Railway Station',
    '汽车站': 'Bus Station',
    '客运站': 'Coach Station',
    '机场': 'Airport',
    '航站楼': 'Terminal',
    '码头': 'Pier',
    '北广场': 'North Square',
    '南广场': 'South Square',
    '东广场': 'East Square',
    '西广场': 'West Square',
    '北站': 'North Station',
    '南站': 'South Station',
    '东站': 'East Station',
    '西站': 'West Station',
    '中心': 'Center',
    '大街': 'Street',
    '大道': 'Avenue',
    '重庆': 'Chongqing',
    '成都': 'Chengdu',
    '上海': 'Shanghai',
    '北京': 'Beijing',
    '长安': 'Changan',
    '长寿': 'Changshou',
    '长河': 'Changhe',
    '单轨': 'Monorail',
    '地铁': 'Metro',
  };

  // 常见地名多音字单字覆写
  const CHAR_OVERRIDES = {
    '重': 'chong',
    '长': 'chang',
    '朝': 'chao',
    '弹': 'dan',
    '曾': 'zeng',
    '较': 'jiao',
    '厦': 'sha',
    '单': 'shan',
    '区': 'qu',
    '乐': 'le',
    '都': 'du',
    '柏': 'bai',
    '石': 'shi',
    '坝': 'ba',
    '坪': 'ping',
    '碚': 'bei',
    '沱': 'tuo',
    '磴': 'deng',
    '璧': 'bi',
    '綦': 'qi',
    '涪': 'fu',
    '潼': 'tong',
    '酉': 'you',
    '黔': 'qian',
    '彭': 'peng',
    '巫': 'wu',
    '奉': 'feng',
    '垫': 'dian',
    '梁': 'liang',
    '铜': 'tong',
    '荣': 'rong',
    '永': 'yong',
    '合': 'he',
    '江': 'jiang',
    '渝': 'yu',
    '巴': 'ba',
    '南': 'nan',
    '北': 'bei',
    '东': 'dong',
    '西': 'xi',
    '中': 'zhong',
    '新': 'xin',
    '老': 'lao',
    '高': 'gao',
    '龙': 'long',
    '凤': 'feng',
    '观': 'guan',
    '桥': 'qiao',
    '港': 'gang',
    '湾': 'wan',
    '溪': 'xi',
    '嘴': 'zui',
    '口': 'kou',
    '岗': 'gang',
    '岭': 'ling',
    '岩': 'yan',
    '坎': 'kan',
    '沟': 'gou',
    '堰': 'yan',
    '塘': 'tang',
    '坝': 'ba',
    '场': 'chang',
    '镇': 'zhen',
    '村': 'cun',
    '园': 'yuan',
    '路': 'lu',
    '街': 'jie',
    '门': 'men',
    '站': 'zhan',
    '线': 'xian',
  };

  // 标准普通话无声调音节首字锚点（按 zh-CN localeCompare 升序排列）
  const SYLLABLES = [
    ['阿', 'a'], ['哎', 'ai'], ['安', 'an'], ['肮', 'ang'], ['凹', 'ao'],
    ['八', 'ba'], ['白', 'bai'], ['班', 'ban'], ['帮', 'bang'], ['包', 'bao'],
    ['杯', 'bei'], ['奔', 'ben'], ['崩', 'beng'], ['逼', 'bi'], ['边', 'bian'],
    ['标', 'biao'], ['憋', 'bie'], ['宾', 'bin'], ['冰', 'bing'], ['拨', 'bo'], ['不', 'bu'],
    ['擦', 'ca'], ['猜', 'cai'], ['参', 'can'], ['仓', 'cang'], ['操', 'cao'],
    ['册', 'ce'], ['岑', 'cen'], ['曾', 'ceng'], ['叉', 'cha'], ['拆', 'chai'],
    ['搀', 'chan'], ['昌', 'chang'], ['抄', 'chao'], ['车', 'che'], ['抻', 'chen'],
    ['撑', 'cheng'], ['吃', 'chi'], ['充', 'chong'], ['抽', 'chou'], ['出', 'chu'],
    ['揣', 'chuai'], ['川', 'chuan'], ['窗', 'chuang'], ['吹', 'chui'], ['春', 'chun'],
    ['戳', 'chuo'], ['疵', 'ci'], ['聪', 'cong'], ['凑', 'cou'], ['粗', 'cu'],
    ['窜', 'cuan'], ['催', 'cui'], ['村', 'cun'], ['搓', 'cuo'],
    ['搭', 'da'], ['呆', 'dai'], ['丹', 'dan'], ['当', 'dang'], ['刀', 'dao'],
    ['德', 'de'], ['灯', 'deng'], ['低', 'di'], ['颠', 'dian'], ['刁', 'diao'],
    ['爹', 'die'], ['丁', 'ding'], ['丢', 'diu'], ['东', 'dong'], ['兜', 'dou'],
    ['都', 'du'], ['端', 'duan'], ['堆', 'dui'], ['吨', 'dun'], ['多', 'duo'],
    ['阿', 'e'], ['恩', 'en'], ['儿', 'er'],
    ['发', 'fa'], ['帆', 'fan'], ['方', 'fang'], ['飞', 'fei'], ['分', 'fen'],
    ['风', 'feng'], ['佛', 'fo'], ['否', 'fou'], ['夫', 'fu'],
    ['嘎', 'ga'], ['该', 'gai'], ['干', 'gan'], ['冈', 'gang'], ['高', 'gao'],
    ['戈', 'ge'], ['给', 'gei'], ['根', 'gen'], ['耕', 'geng'], ['工', 'gong'],
    ['勾', 'gou'], ['姑', 'gu'], ['瓜', 'gua'], ['乖', 'guai'], ['关', 'guan'],
    ['光', 'guang'], ['归', 'gui'], ['滚', 'gun'], ['锅', 'guo'],
    ['哈', 'ha'], ['孩', 'hai'], ['酣', 'han'], ['夯', 'hang'], ['蒿', 'hao'],
    ['呵', 'he'], ['黑', 'hei'], ['痕', 'hen'], ['亨', 'heng'], ['轰', 'hong'],
    ['侯', 'hou'], ['呼', 'hu'], ['花', 'hua'], ['怀', 'huai'], ['欢', 'huan'],
    ['荒', 'huang'], ['灰', 'hui'], ['昏', 'hun'], ['豁', 'huo'],
    ['击', 'ji'], ['加', 'jia'], ['坚', 'jian'], ['江', 'jiang'], ['交', 'jiao'],
    ['阶', 'jie'], ['巾', 'jin'], ['京', 'jing'], ['炯', 'jiong'], ['纠', 'jiu'],
    ['居', 'ju'], ['捐', 'juan'], ['撅', 'jue'], ['军', 'jun'],
    ['咖', 'ka'], ['开', 'kai'], ['刊', 'kan'], ['康', 'kang'], ['考', 'kao'],
    ['科', 'ke'], ['肯', 'ken'], ['坑', 'keng'], ['空', 'kong'], ['抠', 'kou'],
    ['枯', 'ku'], ['夸', 'kua'], ['块', 'kuai'], ['宽', 'kuan'], ['筐', 'kuang'],
    ['亏', 'kui'], ['坤', 'kun'], ['阔', 'kuo'],
    ['拉', 'la'], ['来', 'lai'], ['兰', 'lan'], ['郎', 'lang'], ['捞', 'lao'],
    ['勒', 'le'], ['雷', 'lei'], ['棱', 'leng'], ['离', 'li'], ['俩', 'lia'],
    ['连', 'lian'], ['良', 'liang'], ['聊', 'liao'], ['列', 'lie'], ['林', 'lin'],
    ['拎', 'ling'], ['溜', 'liu'], ['龙', 'long'], ['楼', 'lou'], ['卢', 'lu'],
    ['驴', 'lv'], ['峦', 'luan'], ['掠', 'lue'], ['抡', 'lun'], ['罗', 'luo'],
    ['妈', 'ma'], ['埋', 'mai'], ['蛮', 'man'], ['忙', 'mang'], ['猫', 'mao'],
    ['么', 'me'], ['眉', 'mei'], ['门', 'men'], ['蒙', 'meng'], ['咪', 'mi'],
    ['眠', 'mian'], ['苗', 'miao'], ['灭', 'mie'], ['民', 'min'], ['名', 'ming'],
    ['谬', 'miu'], ['摸', 'mo'], ['谋', 'mou'], ['母', 'mu'],
    ['拿', 'na'], ['乃', 'nai'], ['男', 'nan'], ['囊', 'nang'], ['挠', 'nao'],
    ['呢', 'ne'], ['内', 'nei'], ['嫩', 'nen'], ['能', 'neng'], ['妮', 'ni'],
    ['年', 'nian'], ['娘', 'niang'], ['鸟', 'niao'], ['捏', 'nie'], ['您', 'nin'],
    ['宁', 'ning'], ['牛', 'niu'], ['农', 'nong'], ['奴', 'nu'], ['女', 'nv'],
    ['暖', 'nuan'], ['虐', 'nue'], ['挪', 'nuo'],
    ['哦', 'o'], ['欧', 'ou'],
    ['趴', 'pa'], ['拍', 'pai'], ['攀', 'pan'], ['乓', 'pang'], ['抛', 'pao'],
    ['呸', 'pei'], ['喷', 'pen'], ['烹', 'peng'], ['批', 'pi'], ['篇', 'pian'],
    ['飘', 'piao'], ['撇', 'pie'], ['拼', 'pin'], ['乒', 'ping'], ['坡', 'po'],
    ['剖', 'pou'], ['扑', 'pu'],
    ['七', 'qi'], ['掐', 'qia'], ['千', 'qian'], ['枪', 'qiang'], ['敲', 'qiao'],
    ['切', 'qie'], ['亲', 'qin'], ['青', 'qing'], ['穷', 'qiong'], ['秋', 'qiu'],
    ['区', 'qu'], ['圈', 'quan'], ['缺', 'que'], ['群', 'qun'],
    ['然', 'ran'], ['嚷', 'rang'], ['饶', 'rao'], ['热', 're'], ['人', 'ren'],
    ['扔', 'reng'], ['日', 'ri'], ['荣', 'rong'], ['柔', 'rou'], ['如', 'ru'],
    ['软', 'ruan'], ['蕊', 'rui'], ['闰', 'run'], ['若', 'ruo'],
    ['撒', 'sa'], ['腮', 'sai'], ['三', 'san'], ['桑', 'sang'], ['骚', 'sao'],
    ['色', 'se'], ['森', 'sen'], ['僧', 'seng'], ['杀', 'sha'], ['筛', 'shai'],
    ['山', 'shan'], ['商', 'shang'], ['烧', 'shao'], ['奢', 'she'], ['申', 'shen'],
    ['升', 'sheng'], ['尸', 'shi'], ['收', 'shou'], ['书', 'shu'], ['刷', 'shua'],
    ['衰', 'shuai'], ['栓', 'shuan'], ['双', 'shuang'], ['谁', 'shui'], ['吮', 'shun'],
    ['说', 'shuo'], ['丝', 'si'], ['松', 'song'], ['搜', 'sou'], ['苏', 'su'],
    ['酸', 'suan'], ['虽', 'sui'], ['孙', 'sun'], ['唆', 'suo'],
    ['他', 'ta'], ['胎', 'tai'], ['坍', 'tan'], ['汤', 'tang'], ['涛', 'tao'],
    ['特', 'te'], ['腾', 'teng'], ['梯', 'ti'], ['天', 'tian'], ['挑', 'tiao'],
    ['贴', 'tie'], ['厅', 'ting'], ['通', 'tong'], ['偷', 'tou'], ['凸', 'tu'],
    ['湍', 'tuan'], ['推', 'tui'], ['吞', 'tun'], ['托', 'tuo'],
    ['挖', 'wa'], ['歪', 'wai'], ['弯', 'wan'], ['汪', 'wang'], ['危', 'wei'],
    ['温', 'wen'], ['翁', 'weng'], ['窝', 'wo'], ['乌', 'wu'],
    ['昔', 'xi'], ['瞎', 'xia'], ['仙', 'xian'], ['乡', 'xiang'], ['消', 'xiao'],
    ['些', 'xie'], ['心', 'xin'], ['星', 'xing'], ['凶', 'xiong'], ['休', 'xiu'],
    ['虚', 'xu'], ['宣', 'xuan'], ['靴', 'xue'], ['勋', 'xun'],
    ['丫', 'ya'], ['淹', 'yan'], ['央', 'yang'], ['邀', 'yao'], ['耶', 'ye'],
    ['一', 'yi'], ['因', 'yin'], ['英', 'ying'], ['哟', 'yo'], ['拥', 'yong'],
    ['优', 'you'], ['迂', 'yu'], ['冤', 'yuan'], ['约', 'yue'], ['晕', 'yun'],
    ['匝', 'za'], ['栽', 'zai'], ['咱', 'zan'], ['赃', 'zang'], ['遭', 'zao'],
    ['则', 'ze'], ['贼', 'zei'], ['怎', 'zen'], ['增', 'zeng'], ['扎', 'zha'],
    ['斋', 'zhai'], ['沾', 'zhan'], ['张', 'zhang'], ['招', 'zhao'], ['遮', 'zhe'],
    ['珍', 'zhen'], ['争', 'zheng'], ['之', 'zhi'], ['中', 'zhong'], ['州', 'zhou'],
    ['朱', 'zhu'], ['抓', 'zhua'], ['拽', 'zhuai'], ['专', 'zhuan'], ['装', 'zhuang'],
    ['追', 'zhui'], ['谆', 'zhun'], ['捉', 'zhuo'], ['咨', 'zi'], ['宗', 'zong'],
    ['邹', 'zou'], ['租', 'zu'], ['钻', 'zuan'], ['嘴', 'zui'], ['尊', 'zun'], ['作', 'zuo'],
  ];

  const collator = typeof Intl !== 'undefined' && Intl.Collator
    ? new Intl.Collator('zh-CN')
    : { compare: (a, b) => a.localeCompare(b, 'zh-CN') };

  // 确保锚点按运行环境的 zh-CN 排序严格单调
  const sortedAnchors = SYLLABLES
    .filter(([ch, py]) => !(ch === '阿' && py === 'e'))
    .concat([['俄', 'e']])
    .slice()
    .sort((a, b) => collator.compare(a[0], b[0]));

  const phraseKeys = Object.keys(PHRASES).sort((a, b) => b.length - a.length);

  function charPinyin(ch) {
    if (CHAR_OVERRIDES[ch]) return CHAR_OVERRIDES[ch];
    let lo = 0;
    let hi = sortedAnchors.length - 1;
    let hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cmp = collator.compare(ch, sortedAnchors[mid][0]);
      if (cmp >= 0) {
        hit = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return hit >= 0 ? sortedAnchors[hit][1] : '';
  }

  function capitalize(word) {
    return word ? word[0].toUpperCase() + word.slice(1) : '';
  }

  /**
   * 将中文站名/地名/线路名转换为轨道交通规范英文/拼音。
   * 例如：「人民广场」→ "People's Square"，「沙坪坝」→ "Shapingba"，「1号线」→ "Line 1"
   */
  function toEnglish(text) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    // 纯数字线路快速转换：1号线 → Line 1
    const lineMatch = /^([0-9]+)\s*号线$/.exec(raw);
    if (lineMatch) return 'Line ' + lineMatch[1];

    const tokens = [];
    let i = 0;
    let pinyinBuf = '';

    function flushPinyin() {
      if (!pinyinBuf) return;
      tokens.push(capitalize(pinyinBuf));
      pinyinBuf = '';
    }

    while (i < raw.length) {
      let matched = null;
      for (let k = 0; k < phraseKeys.length; k++) {
        const key = phraseKeys[k];
        if (raw.startsWith(key, i)) {
          matched = key;
          break;
        }
      }
      if (matched) {
        flushPinyin();
        tokens.push(PHRASES[matched]);
        i += matched.length;
        continue;
      }
      const ch = raw[i];
      // 处理汉字
      if (/[\u4e00-\u9fff]/.test(ch)) {
        // 末尾「线」若跟在中文名后自动输出 Line
        if (ch === '线' && i === raw.length - 1 && pinyinBuf) {
          flushPinyin();
          tokens.push('Line');
          i++;
          continue;
        }
        const py = charPinyin(ch);
        if (py) pinyinBuf += py;
        i++;
        continue;
      }
      // 保留 ASCII 字母/数字/分隔符
      flushPinyin();
      if (/[A-Za-z0-9]/.test(ch)) {
        let j = i;
        while (j < raw.length && /[A-Za-z0-9'-]/.test(raw[j])) j++;
        tokens.push(raw.slice(i, j));
        i = j;
      } else if (ch === '/' || ch === '·' || ch === '、') {
        tokens.push('/');
        i++;
      } else {
        i++;
      }
    }
    flushPinyin();
    return tokens.join(' ').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim();
  }

  global.SignPinyin = { toEnglish, charPinyin };
})(typeof window !== 'undefined' ? window : globalThis);
