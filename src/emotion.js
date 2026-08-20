// 情绪识别与色卡：本地词典规则，离线即时，零依赖。
// 8 类情绪，每类一套星云色；未命中归「其他」暖白。

export const EMOTIONS = [
  { id: 'anger',    label: '愤怒',   color: '#ff3b30', glow: 'rgba(255,59,48,0.55)' },
  { id: 'tired',    label: '疲惫',   color: '#9b8fc7', glow: 'rgba(155,143,199,0.5)' },
  { id: 'anxious',  label: '焦虑',   color: '#2dd4bf', glow: 'rgba(45,212,191,0.5)' },
  { id: 'sad',      label: '委屈难过', color: '#4aa8ff', glow: 'rgba(74,168,255,0.5)' },
  { id: 'annoyed',  label: '烦躁',   color: '#ff9f1c', glow: 'rgba(255,159,28,0.5)' },
  { id: 'lonely',   label: '孤独',   color: '#6d5bd0', glow: 'rgba(109,91,208,0.5)' },
  { id: 'helpless', label: '无奈',   color: '#9aa0a6', glow: 'rgba(154,160,166,0.42)' },
  { id: 'other',    label: '其他',   color: '#ffe9c9', glow: 'rgba(255,233,201,0.42)' },
];

export const EMOTION_BY_ID = Object.fromEntries(EMOTIONS.map((e) => [e.id, e]));
export const DEFAULT_EMOTION = 'other';

// 词典：尽量用多字词，减少误伤；同一情绪内的词不会互相包含为子串（已去重）。
const DICT = {
  anger: [
    '气死', '气煞', '气疯', '气到', '好气', '生气', '愤怒', '暴怒', '恼火', '火大',
    '可恶', '讨厌', '恶心', '有病', '离谱', '炸了', '抓狂', '想骂', '滚蛋', '垃圾',
    '废物', '想打人', '无语死', '气死我了', '恨死', '好恨', '崩溃了', '气炸', '太气', '真气', '很气', '超气', '气人',
  ],
  tired: [
    '好累', '累死', '疲惫', '疲倦', '精疲力尽', '疲惫不堪', '身心俱疲', '透支',
    '好困', '困死', '没力气', '乏力', '加班', '辛苦', '心累', '撑不住', '没精神',
    '头晕', '想睡', '睡不够', '累瘫', '熬', '倦', '疲', '乏', '真累', '太累', '很累', '超累', '特累', '累了', '累啊',
  ],
  anxious: [
    '焦虑', '焦虑不安', '担心', '害怕', '恐慌', '紧张', '不安', '压力大', '压力',
    '失眠', '睡不着', '心慌', '着急', '急死', '忐忑', '迷茫', '内耗', '想太多',
    '惶恐', '发愁', '愁死', '前途', '赶不上', '来不及', '紧张死', '好怕', '好慌', '好紧张', '真紧张', '好担心', '太担心', '好害怕',
  ],
  sad: [
    '委屈', '难过', '伤心', '想哭', '哭死', '眼泪', '难受', '心酸', '心痛', '心碎',
    '悲哀', '悲伤', '沮丧', '失望', '失落', '郁闷', '不开心', '难过死', '呜呜',
    '受伤', '被误解', '好难', '好痛', '崩溃', '忍不住哭', '眼睛红', '抽泣', '太难过', '真难过', '好委屈', '太委屈', '好伤心',
  ],
  annoyed: [
    '好烦', '烦死', '烦躁', '烦人', '闹心', '糟心', '心烦', '焦躁', '暴躁', '头大',
    '头痛', '头疼', '烦透了', '心烦意乱', '吵死', '啰嗦', '唠叨', '打扰', '磨蹭',
    '嗡嗡', '吵', '太烦', '真烦', '很烦', '超烦', '特烦', '烦了',
  ],
  lonely: [
    '孤独', '寂寞', '孤单', '一个人', '没人陪', '没人懂', '没人理', '无人在意',
    '被遗忘', '冷清', '空空', '独自', '孤零零', '想有人', '形单影只', '无人',
    '没有朋友', '不合群',
  ],
  helpless: [
    '无奈', '没办法', '无能为力', '只能', '算了', '放弃', '认命', '没辙', '无解',
    '束手无策', '懒得说', '随便吧', '摆烂', '唉', '哎', '算了算了', '就这样吧',
    '改变不了', '无力', '妥协', '凑合',
  ],
};

export function detectEmotion(text) {
  const s = String(text || '');
  let best = DEFAULT_EMOTION;
  let bestScore = 0;
  let bestFirst = Infinity;
  for (const [id, words] of Object.entries(DICT)) {
    let score = 0;
    let first = Infinity;
    for (const w of words) {
      let idx = 0;
      while ((idx = s.indexOf(w, idx)) !== -1) {
        score += 1;
        if (idx < first) first = idx;
        idx += w.length;
      }
    }
    // 命中数多者胜；同分时取更早出现的情绪，保证确定性
    if (score > bestScore || (score > 0 && score === bestScore && first < bestFirst)) {
      bestScore = score;
      bestFirst = first;
      best = id;
    }
  }
  return best;
}

export function emotionMeta(id) {
  return EMOTION_BY_ID[id] || EMOTION_BY_ID[DEFAULT_EMOTION];
}
