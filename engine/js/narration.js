/**
 * 步骤朗读（narration）
 * - stepNarrationText(step, ctx)：字幕和朗读共用。优先使用 `narration`，其次根据板书生成，缺少板书时用 `subtitle`
 * - mathToSpeech(s)：把含 LaTeX 的文字转成适合中文朗读的文本（不朗读 $、\perp 等符号）
 * - Narrator：封装浏览器 speechSynthesis，优先中文嗓音（zh-CN），切换步骤时打断上一段
 */

const DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function numToZh(n) {
  n = Math.floor(Math.abs(n));
  if (n < 10) return DIGITS[n];
  if (n < 20) return '十' + (n % 10 ? DIGITS[n % 10] : '');
  if (n < 100) return DIGITS[Math.floor(n / 10)] + '十' + (n % 10 ? DIGITS[n % 10] : '');
  return String(n);
}

/** 数字串转中文（仅整数且较短时），否则原样 */
function zhNum(s) {
  s = String(s).trim();
  if (/^\d{1,3}$/.test(s)) return numToZh(Number(s));
  return s;
}

/** 找到从 openIdx（指向 '{'）开始的配对花括号内容 */
function braceGroup(s, openIdx) {
  if (s[openIdx] !== '{') return null;
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') { depth--; if (depth === 0) return { body: s.slice(openIdx + 1, i), end: i + 1 }; }
  }
  return null;
}

/** 读取命令参数：{...} 或单个字符 / 单个命令 */
function readArg(s, i) {
  while (s[i] === ' ') i++;
  if (s[i] === '{') { const g = braceGroup(s, i); if (g) return { body: g.body, end: g.end }; }
  if (s[i] === '\\') { const m = /^\\[a-zA-Z]+/.exec(s.slice(i)); if (m) return { body: m[0], end: i + m[0].length }; }
  return { body: s[i] ?? '', end: i + 1 };
}

const GREEK = {
  theta: '西塔', alpha: '阿尔法', beta: '贝塔', gamma: '伽马', mu: '缪', pi: '派', lambda: '兰姆达',
  omega: '欧米伽', phi: '斐', Delta: '德尔塔', delta: '德尔塔', rho: '柔', sigma: '西格玛',
};

const SYMBOLS = [
  [/\\perp\b/g, ' 垂直于 '],
  [/\\parallel\b/g, ' 平行于 '],
  [/\\not\\subset\b/g, ' 不在 '],
  [/\\subseteq\b|\\subset\b/g, ' 在 '],
  [/\\nsubseteq\b|\\not\\subseteq\b/g, ' 不在 '],
  [/\\cap\b/g, ' 交 '],
  [/\\cup\b/g, ' 并 '],
  [/\\Longleftrightarrow\b|\\Leftrightarrow\b|\\iff\b|\\Longleftrightarrow|⟺/g, ' 等价于 '],
  [/\\Longrightarrow\b|\\Rightarrow\b|\\implies\b|⇒/g, '，得到 '],
  [/\\longrightarrow\b|\\rightarrow\b|\\to\b|→/g, '，然后 '],
  [/\\approx\b|≈/g, ' 约等于 '],
  [/\\neq\b|≠/g, ' 不等于 '],
  [/\\leqslant\b|\\leq\b|≤/g, ' 小于等于 '],
  [/\\geqslant\b|\\geq\b|≥/g, ' 大于等于 '],
  [/\\ll\b|≪/g, ' 远小于 '],
  [/\\gg\b|≫/g, ' 远大于 '],
  [/\\propto\b|∝/g, ' 正比于 '],
  [/\\times\b|×/g, ' 乘 '],
  [/\\cdot\b/g, ' 点乘 '],
  [/\\pm\b/g, ' 加减 '],
  [/\\circ\b/g, '度'],
  [/\\degree\b/g, '度'],
  [/\\angle\b/g, '角'],
  [/\\triangle\b/g, '三角形 '],
  [/\\infty\b/g, '无穷'],
  [/\\in\b/g, ' 属于 '],
  [/\\%/g, '%'],
  [/\\ /g, ' '], [/\\,/g, ' '], [/\\;/g, ' '], [/\\!/g, ''], [/\\quad\b/g, ' '], [/\\qquad\b/g, ' '],
];

const UNITS = {
  mV: '毫伏', V: '伏', A: '安', kg: '千克', m: '米', cm: '厘米', mm: '毫米', L: '升', mol: '摩尔',
  s: '秒', N: '牛', J: '焦', Pa: '帕', g: '克', 'm/s': '米每秒', 'm/s^2': '米每二次方秒',
};

function replaceFracs(s) {
  const re = /\\[dt]?frac\b/;
  let guard = 0;
  while (re.test(s) && guard++ < 50) {
    const m = re.exec(s);
    const a = readArg(s, m.index + m[0].length);
    const b = readArg(s, a.end);
    const num = mathToSpeech(a.body, true).trim();
    const den = mathToSpeech(b.body, true).trim();
    // 分母 / 分子含运算时加括号提示，避免歧义；简单分母分子直接连读
    const complex = (t) => /\s/.test(t.replace(/^负/, ''));
    const denT = complex(den) ? `（${den}）` : den;
    const numT = complex(num) ? `（${num}）` : num;
    s = s.slice(0, m.index) + ` ${denT}分之${numT} ` + s.slice(b.end);
  }
  return s;
}

function replaceSqrts(s) {
  const re = /\\sqrt\b/;
  let guard = 0;
  while (re.test(s) && guard++ < 50) {
    const m = re.exec(s);
    let i = m.index + m[0].length;
    let root = '';
    if (s[i] === '[') { const j = s.indexOf(']', i); root = s.slice(i + 1, j); i = j + 1; }
    const a = readArg(s, i);
    const body = mathToSpeech(a.body, true);
    const bt = body.trim();
    const bb = /\s/.test(bt.replace(/^负/, '')) ? `（${bt}）` : bt;
    const txt = root ? `${zhNum(root)}次根号${bb}` : `根号${bb}`;
    s = s.slice(0, m.index) + ` ${txt} ` + s.slice(a.end);
  }
  return s;
}

function replaceCmdWithArg(s, cmdRe, fn) {
  let guard = 0;
  while (cmdRe.test(s) && guard++ < 80) {
    const m = cmdRe.exec(s);
    const a = readArg(s, m.index + m[0].length);
    s = s.slice(0, m.index) + fn(a.body, m[0]) + s.slice(a.end);
  }
  return s;
}

function supText(body) {
  const b = body.trim();
  if (b === '2') return '的平方';
  if (b === '3') return '的立方';
  if (b === '\\circ') return '度';
  if (b === '+') return ' 正离子';
  if (b === '-') return ' 负离子';
  if (/^\d*\+$/.test(b)) return `${b.length > 1 ? zhNum(b.slice(0, -1)) : ''}价正离子`;
  if (/^\d*\-$/.test(b)) return `${b.length > 1 ? zhNum(b.slice(0, -1)) : ''}价负离子`;
  if (/^[+-]$/.test(b)) return b === '+' ? ' 正' : ' 负';
  if (/\\prime|'/.test(b)) return '撇';
  return `的${mathToSpeech(b, true)}次方`;
}

function subText(body) {
  const b = body.trim();
  // 化学式 / 变量下标：纯数字紧贴前一个符号，不插空格（避免 H 2、n 2）
  if (/^\d+$/.test(b)) return b;
  // 单字母/短标识下标：读成「下标X」
  const t = mathToSpeech(b, true).trim();
  if (/^[A-Za-z]{1,3}\d*$/.test(t.replace(/\s/g, ''))) return `下标${t.replace(/\s/g, '')}`;
  return `下标${t}`;
}

/** 把一段含 LaTeX 的文字转成朗读文本 */
export function mathToSpeech(input, inner = false) {
  if (input == null) return '';
  let s = String(input);
  // HTML
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '小于').replace(/&gt;/g, '大于').replace(/&amp;/g, '和');
  s = s.replace(/\$\$?/g, ' ').replace(/\\\(|\\\)|\\\[|\\\]/g, ' ');

  // 化学反应条件箭头 \xrightarrow{通电}
  s = replaceCmdWithArg(s, /\\xrightarrow\b/, (b) => ` 在${mathToSpeech(b, true)}条件下生成 `);
  s = s.replace(/\\uparrow\b|↑/g, ' 气体 ');
  s = s.replace(/\\downarrow\b|↓/g, ' 沉淀 ');

  s = replaceFracs(s);
  s = replaceSqrts(s);

  // \overrightarrow{AB} / \vec{n}
  s = replaceCmdWithArg(s, /\\overrightarrow\b|\\vec\b/, (b) => {
    const t = mathToSpeech(b, true).trim();
    return /^[A-Za-z]{2,}$/.test(t.replace(/\s|_|\{|\}|\d/g, '')) && /^[A-Z]/.test(t) ? ` 向量${t.replace(/\s/g, '')} ` : ` 向量 ${t} `;
  });
  // \mathrm{A} \text{} \mathbf{}
  s = replaceCmdWithArg(s, /\\mathrm\b|\\text\b|\\mathbf\b|\\mathit\b|\\operatorname\b/, (b) => {
    const t = b.trim();
    return UNITS[t] ? ` ${UNITS[t]} ` : ` ${t} `;
  });
  s = replaceCmdWithArg(s, /\\overline\b|\\bar\b/, (b) => ` ${mathToSpeech(b, true)} `);
  s = replaceCmdWithArg(s, /\\widehat\b|\\hat\b/, (b) => ` ${mathToSpeech(b, true)} `);

  // 三角函数
  s = s.replace(/\\sin\b/g, ' 正弦 ').replace(/\\cos\b/g, ' 余弦 ').replace(/\\tan\b/g, ' 正切 ');
  for (const [k, v] of Object.entries(GREEK)) s = s.replace(new RegExp(`\\\\${k}\\b`, 'g'), ` ${v} `);

  // 电子 e^-
  s = s.replace(/(\d*)\s*(?<![a-zA-Z])e\s*\^\s*\{?\s*-\s*\}?/g, (m, n) => `${n ? n + ' 个' : ''}电子`);

  // 上下标
  let guard = 0;
  while (/\^/.test(s) && guard++ < 80) {
    const i = s.indexOf('^');
    const a = readArg(s, i + 1);
    s = s.slice(0, i) + supText(a.body) + s.slice(a.end);
  }
  guard = 0;
  while (/_/.test(s) && guard++ < 80) {
    const i = s.indexOf('_');
    const a = readArg(s, i + 1);
    s = s.slice(0, i) + subText(a.body) + s.slice(a.end);
  }

  for (const [re, rep] of SYMBOLS) s = s.replace(re, rep);
  s = s.replace(/\\langle|⟨|〈/g, ' ').replace(/\\rangle|⟩|〉/g, ' ');
  // 二面角 / 棱锥：在去掉花括号前先保留连接（A{-}CP{-}D、P{-}ABCD）
  s = s.replace(/\b([A-Z][A-Z0-9]*)\s*\{-\}\s*([A-Z][A-Z0-9]*)\s*\{-\}\s*([A-Z][A-Z0-9]*)\b/g, '$1，$2，$3');
  s = s.replace(/\b([A-Z])\s*\{-\}\s*([A-Z][A-Z0-9]+)\b/g, '$1，$2');
  s = s.replace(/\b([A-Z])\s*-\s*([A-Z][A-Z0-9]*)\s*-\s*([A-Z][A-Z0-9]*)\b/g, '$1，$2，$3');
  s = s.replace(/\b([A-Z])\s*-\s*([A-Z][A-Z0-9]+)\b/g, '$1，$2');
  // 剩余未知命令去掉反斜杠
  s = s.replace(/\\([a-zA-Z]+)/g, ' $1 ');
  s = s.replace(/[{}]/g, ' ');

  // 普通符号
  s = s.replace(/(\d)\s*mV\b/g, '$1 毫伏').replace(/(\d)\s*mol\b/g, '$1 摩尔');
  // 浓度记号 [Na+]外 → 外的 Na+ 浓度；下标「外 / 内」
  s = s.replace(/\[([^\[\]]+)\]\s*(外|内)/g, '$2的 $1 浓度').replace(/\[([^\[\]]+)\]/g, '$1 浓度');
  s = s.replace(/(?<![\u4e00-\u9fa5])(外|内)\s+(远大于|大于|小于|远小于)/g, '中$1 $2');
  s = s.replace(/\|([^|]+)\|/g, ' $1 的绝对值 ');
  s = s.replace(/√\s*\(([^()]*)\)|√\s*([0-9A-Za-z]+)/g, (m, a, b) => `根号${a ?? b}`);
  s = s.replace(/\\langle|⟨|〈/g, ' ').replace(/\\rangle|⟩|〉/g, ' ');
  s = s.replace(/(\d)\s*°/g, '$1度');
  s = s.replace(/([\u4e00-\u9fa5])\s*\/\s*(?=[\u4e00-\u9fa5])/g, '$1或');
  s = s.replace(/\/\s*/g, ' 比 '); // 纯文本分数 √42/7 等
  s = s.replace(/(\S)\s*=\s*/g, '$1 等于 ');
  s = s.replace(/(^|[=<>＜＞(（,，]\s*)\+\s*(?=\d)/g, '$1正');
  s = s.replace(/(^|[=<>＜＞(（,，]|约\s*)\s*\+\s*(?=\d)/g, '$1正');
  s = s.replace(/(\S)\s*\+\s*/g, '$1 加 ');
  // 减号 / 负号：
  //  - 前面是运算符、括号、逗号、开头 → 负号，如 (-2)、(-1)
  //  - 二面角 / 棱锥记号：A-CP-D、P-ABCD、A{-}CP{-}D → 停顿
  //  - 其余两侧为数字、字母、汉字 → 减
  s = s.replace(/\{-\}/g, '-');
  // 二面角 / 棱锥记号（含空格形式 A - CP - D）
  s = s.replace(/\b([A-Z][A-Z0-9]*)\s*[-−]\s*([A-Z][A-Z0-9]*)\s*[-−]\s*([A-Z][A-Z0-9]*)\b/g, '$1，$2，$3');
  s = s.replace(/\b([A-Z])\s*[-−]\s*([A-Z][A-Z0-9]+)\b/g, '$1，$2');
  s = s.replace(/\b([A-Z](?:[A-Z0-9]*)?(?:-[A-Z](?:[A-Z0-9]*)?){1,4})\b/g, (m) => m.split('-').join('，'));
  s = s.replace(/(^|[=＋+<>＜＞(（,，])\s*[-−]\s*(?=[\d(（])/g, '$1负');
  s = s.replace(/([\u4e00-\u9fa5])\s+[-−]\s*(?=\d)/g, '$1 负');
  s = s.replace(/([\w\)）\u4e00-\u9fa5²³])\s*[-−]\s*(?=[\w\(（\u4e00-\u9fa5])/g, '$1 减 ');
  s = s.replace(/(^|[\s(（,，])[-−]\s*(?=\d)/g, '$1负');
  s = s.replace(/[-−]/g, ' ');
  s = s.replace(/(\S)\s*[<＜]\s*/g, '$1 小于 ').replace(/(\S)\s*[>＞]\s*/g, '$1 大于 ');
  s = s.replace(/×/g, ' 乘 ');
  s = s.replace(/(\d)\s*:\s*(\d)/g, '$1比$2');
  s = s.replace(/²/g, '的平方').replace(/³/g, '的立方');
  s = s.replace(/⊥/g, ' 垂直于 ').replace(/∥/g, ' 平行于 ');
  s = s.replace(/[✓✔]/g, ' ').replace(/[①②③④⑤]/g, (m) => `第${'一二三四五'['①②③④⑤'.indexOf(m)]}，`);

  // 「不在 X 内」补全：\not\subset → 不在；补「内」
  s = s.replace(/不在\s*([^，。；,;]+?)(?=[，。；,;]|$)/g, '不在 $1 内');
  s = s.replace(/([^不])在\s+(平面|底面|直线)\s*([^，。；,;]*?)(?=[，。；,;）\)]|$)/g, '$1在 $2 $3 内');

  // 「法向量 $\vec n$」避免读成「法向量 向量 n」
  s = s.replace(/法向量\s*向量\s*/g, '法向量 ');
  // 化学式 / 下标：字母与紧随数字粘合（C 6 H 12 O 6 → C6H12O6；n 2 → n2）
  s = s.replace(/\b([A-Za-z])\s+(?=\d)/g, '$1');
  s = s.replace(/\b([A-Za-z]\d+)\s+(?=[A-Za-z]\d*)/g, '$1');
  // 向量 n2 等
  s = s.replace(/向量\s+([A-Za-z]\d*)/g, '向量$1');
  // 标点规范
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/\s+([，。；：、？！,;:?!）)])/g, '$1').replace(/([（(])\s+/g, '$1');
  s = s.replace(/,/g, '，').replace(/;/g, '；').replace(/:(?![\d])/g, '：');
  s = s.replace(/，\s*，/g, '，').replace(/。\s*。/g, '。');
  return s;
}

function cleanEnd(t) {
  return t.replace(/[，,、；;：:\s]+$/g, '');
}

/**
 * 生成某一步的朗读文本。
 * 优先 step.narration；否则 = 「第(x)问，第n步，label。」+ 黑板各行（没有黑板时用字幕）。
 */
export function stepNarrationText(step, ctx = {}) {
  if (!step) return '';
  if (typeof step.narration === 'string' && step.narration.trim()) return step.narration.trim();
  const parts = [];
  const label = step.label ? mathToSpeech(step.label) : '';
  let head = '';
  if (ctx.partCount > 1 && ctx.partLabel) head += `第${String(ctx.partLabel).replace(/[()（）]/g, '')}问，`;
  if (ctx.stepNo) head += `第${zhNum(ctx.stepNo)}步`;
  if (label) head += `${head ? '，' : ''}${label}`;
  if (head) parts.push(head + '。');
  const board = (step.board || []).map((l) => (typeof l === 'string' ? l : l?.content || '')).filter(Boolean);
  const lines = board.length ? board : [step.subtitle || ''];
  let prevT = '';
  for (const l of lines) {
    let t = cleanEnd(mathToSpeech(l));
    if (!t) continue;
    if (!/[。？！?!]$/.test(t)) t += '。';
    // 连续相同结论只读一遍
    if (t === prevT) continue;
    prevT = t;
    parts.push(t);
  }
  return parts.join('').replace(/(^|。)\s*[（(]\d[)）]\s*/g, '$1').replace(/\s*[．。]\s*(?=。)/g, '').replace(/．/g, '。').replace(/。+/g, '。')
    .replace(/\s+/g, ' ').replace(/\s+([，。；：、）)])/g, '$1').replace(/([（(])\s+/g, '$1')
    .replace(/第\((\d)\)问/g, '第$1问').replace(/([\u4e00-\u9fa5a-zA-Z])\s+(?=[\u4e00-\u9fa5])/g, '$1').trim();
}

// 短句共用原文偏移。没有词边界的音色也能在实际开口时更新字幕。
function speechPhrases(text) {
  const phrases = [];
  let start = 0;
  for (const pause of text.matchAll(/[。！？!?；;\n]+[”’」』）】]*|，|\.+(?=\s|$)/g)) {
    const end = pause.index + pause[0].length;
    if (pause[0] === '，' && end - start < 12) continue;
    phrases.push({ start, end });
    start = end;
  }
  if (start < text.length) phrases.push({ start, end: text.length });
  return phrases;
}

const wordSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : null;
const VOICE_PREF = 'solvelab-narration-voice';

function describeVoice(voice) {
  const lang = (voice.lang || '').replace(/_/g, '-');
  const mandarin = /^zh-(?:Hans-)?CN$/i.test(lang);
  const chinese = /^(zh|cmn|yue)(-|$)/i.test(lang) || /chinese|mandarin|中文|普通话/i.test(voice.name);
  const provider = voice.localService === false ? '在线' : voice.localService ? '本地' : '浏览器';
  const name = voice.name.replace(/^Microsoft\s+/i, '').replace(/\s+-\s+.*$/, '');
  const gender = /^Microsoft (Huihui|Yaoyao|Zira)\b/i.test(voice.name) ? '女声'
    : /^Microsoft Kangkang\b/i.test(voice.name) ? '男声' : '';
  const label = [name, gender, mandarin ? '普通话' : lang].filter(Boolean).join(' · ');
  return {
    voice, name, label, chinese, mandarin, provider,
    id: JSON.stringify([voice.voiceURI, voice.name, lang, provider]),
    group: (chinese ? '中文' : '其他语言') + ' · ' + provider,
  };
}

export class Narrator {
  constructor({ onState, onProgress, onVoices, onSpeech } = {}) {
    this.supported = typeof window !== 'undefined' && !!window.speechSynthesis
      && typeof window.SpeechSynthesisUtterance === 'function';
    this.enabled = this.supported;
    this.speaking = false;
    this.paused = false;
    this.currentText = '';
    this.voice = null;
    this.onState = onState;
    this.onProgress = onProgress;
    this.onSpeech = onSpeech;
    this.onVoices = onVoices;
    this.preferredId = '';
    try { this.preferredId = localStorage.getItem(VOICE_PREF) || ''; } catch (_) {}
    this._utterance = null;
    this._token = 0;
    this._endCbs = [];
    this._keepAlive = 0;
    this.refreshVoices();
    if (this.supported) window.speechSynthesis.addEventListener?.('voiceschanged', () => this.refreshVoices());
  }

  refreshVoices() {
    let voices = [];
    if (this.supported) {
      try { voices = window.speechSynthesis.getVoices() || []; } catch (_) {}
    }
    const choices = voices.map(describeVoice);
    this.choices = new Map(choices.map(item => [item.id, item]));
    const rank = item => (item.chinese ? 0 : 4) + (item.voice.localService === false ? 2 : 0)
      + (item.mandarin ? 0 : 1);
    this.options = [...this.choices.values()].sort((a, b) => rank(a) - rank(b)
      || a.name.localeCompare(b.name, 'zh-CN'));
    this.automatic = this.options.find(item => item.chinese);
    this._resolveVoice();
  }

  _resolveVoice() {
    const selected = this.choices.get(this.preferredId);
    const current = selected || this.automatic;
    this.voice = current?.voice || null;
    this.voiceName = current?.label || '';
    this.onVoices?.({ options: this.options, selected, automatic: this.automatic, supported: this.supported });
  }

  selectVoice(id) {
    if (id && !this.choices.has(id)) return;
    const previous = this.voice;
    this.preferredId = id;
    try { localStorage.setItem(VOICE_PREF, id); } catch (_) {}
    this._resolveVoice();
    if (this.speaking && !this.paused && this.voice !== previous) this._resumeWithVoice?.();
  }

  setEnabled(on) {
    this.enabled = !!on && this.supported;
    if (!this.enabled) this.stop();
    this._emit();
    return this.enabled;
  }

  toggle() { return this.setEnabled(!this.enabled); }

  _emit() { this.onState?.({ enabled: this.enabled, speaking: this.speaking && !this.paused, supported: this.supported, text: this.currentText }); }

  pause() {
    if (!this.speaking || this.paused) return;
    this.paused = true;
    // Remember the last word (or the current phrase when the voice has no word events).
    // Cancel before returning so queued speech cannot play while the lesson is paused.
    this._utterance = null;
    try { window.speechSynthesis.cancel(); } catch (_) {}
    this.onSpeech?.(null);
    this._emit();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this._resumeWithVoice?.();
    this._emit();
  }

  /** 朗读文本；返回 true 表示已提交朗读 */
  speak(text) {
    this.stop();
    if (!this.enabled || !this.supported || !text) return false;
    const token = ++this._token;
    const phrases = speechPhrases(text);
    if (!this.voice) this.refreshVoices();
    this.currentText = text;
    this.speaking = true;

    const playPhrase = (index, start = phrases[index].start) => {
      const { end } = phrases[index];
      const utterance = new SpeechSynthesisUtterance(text.slice(start, end));
      utterance.lang = this.voice?.lang || 'zh-CN';
      if (this.voice) utterance.voice = this.voice;
      this._utterance = utterance;
      const isCurrent = () => token === this._token && utterance === this._utterance;
      const words = wordSegmenter?.segment(utterance.text);
      let lastBoundary = -1;
      let paused = false;
      // Mouth animation and the playhead use one estimate between word events.
      let firstIndex, firstTime;
      const voiceAt = (offset) => {
        const now = performance.now();
        if (firstIndex == null) {
          firstIndex = offset;
          firstTime = now;
        }
        const msPerChar = offset > firstIndex
          ? Math.max(120, Math.min(360, (now - firstTime) / (offset - firstIndex)))
          : 215 / (utterance.rate || 1);
        this.onSpeech?.(utterance, offset, msPerChar);
      };
      // Keep the original subtitle offsets and pending cues. A canceled voice
      // may still dispatch end/error events, so detach it before calling cancel.
      this._resumeWithVoice = () => {
        if (token !== this._token) return;
        this._utterance = null;
        this.onSpeech?.(null);
        try { window.speechSynthesis.cancel(); } catch (_) {}
        playPhrase(index, start + Math.max(0, lastBoundary));
      };

      utterance.onstart = () => {
        if (!isCurrent() || lastBoundary >= 0 || paused) return;
        voiceAt(0);
        this.onProgress?.(start, end);
      };
      utterance.onpause = () => {
        if (!isCurrent()) return;
        paused = true;
        this.onSpeech?.(null);
      };
      utterance.onresume = () => {
        if (!isCurrent() || !paused) return;
        paused = false;
        firstIndex = null;
        voiceAt(Math.max(0, lastBoundary));
      };
      utterance.onboundary = ({ name, charIndex, charLength }) => {
        if (!isCurrent() || name === 'sentence' || !Number.isInteger(charIndex)
          || charIndex <= lastBoundary || charIndex >= utterance.text.length) return;
        lastBoundary = charIndex;
        if (!paused) voiceAt(charIndex);
        const word = words?.containing(charIndex);
        const wordEnd = word ? word.index + word.segment.length : charIndex + 1;
        const boundaryEnd = charLength > 0 ? charIndex + charLength : wordEnd;
        this.onProgress?.(start + charIndex, Math.min(end, start + boundaryEnd));
      };
      utterance.onend = () => {
        if (!isCurrent()) return;
        this.onSpeech?.(null);
        this.onProgress?.(end, end);
        if (index + 1 < phrases.length) playPhrase(index + 1);
        else this._finishSpeech();
      };
      utterance.onerror = (event) => {
        if (!isCurrent()) return;
        // A browser may require a fresh click on a direct link to the lesson.
        // Leave the speech button ready to retry with one click.
        if (event?.error === 'not-allowed' || event?.name === 'NotAllowedError') this.enabled = false;
        this.onProgress?.(0, 0);
        this._finishSpeech();
      };
      try {
        window.speechSynthesis.speak(utterance);
        return true;
      } catch (error) {
        utterance.onerror(error);
        return false;
      }
    };

    // Chrome 长时间朗读可能中途停顿：定期 resume 保活
    this._keepAlive = setInterval(() => {
      try { if (!this.paused && window.speechSynthesis.paused) window.speechSynthesis.resume(); } catch (_) {}
    }, 5000);
    this._emit();
    return playPhrase(0);
  }

  _finishSpeech() {
    this.onSpeech?.(null);
    this._utterance = null;
    this._resumeWithVoice = null;
    clearInterval(this._keepAlive);
    const wasSpeaking = this.speaking;
    this.speaking = false;
    this.paused = false;
    if (wasSpeaking) this._emit();
    const callbacks = this._endCbs;
    this._endCbs = [];
    callbacks.forEach((cb) => cb());
  }

  stop() {
    this._token++;
    if (this.supported) { try { window.speechSynthesis.cancel(); } catch (_) {} }
    this.onProgress?.(0, 0);
    this._finishSpeech();
  }

  /** 当前朗读结束后回调（若未在朗读则立即回调） */
  onEnd(cb) {
    if (!this.speaking) { cb(); return; }
    this._endCbs.push(cb);
  }
}
