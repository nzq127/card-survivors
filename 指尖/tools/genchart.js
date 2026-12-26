/* tools/genchart.js —— 批次七：离线谱面生成（Node 脚本，不进浏览器，玩家端零成本）
 * 用法：node tools/genchart.js assets/music/xxx.mp3 [--bpm 120] [--seed 0] [--out path]
 * 流程：解码(wav 纯 JS / mp3 需 node 侧库) → FFT 能量突变 onset → 节拍追踪估 BPM
 *       → onset 量化到节拍网格(±50ms) → 音高粗估落 C4~C5 → chartNormalizer 折算 8 键
 *       → 分布检查(任一键>35% 微调/换 seed 重试≤5) → 输出 assets/charts/xxx.json
 * 依赖：wav 零依赖；mp3 需 npm i node-mp3-decoder（或先自行转 wav） */
'use strict';
const fs = require('fs');
const path = require('path');

// ---- 参数 ----
const args = process.argv.slice(2);
const input = args.find(a => !a.startsWith('--'));
function opt(name, dflt) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
}
if (!input) {
  console.error('用法: node tools/genchart.js assets/music/xxx.mp3 [--bpm 120] [--seed 0] [--out path]');
  process.exit(1);
}
const bpmArg = parseFloat(opt('bpm', '0'));
let seed = parseInt(opt('seed', '0'), 10);
const outArg = opt('out', '');

// ---- chartNormalizer：复用 js/config.js 的固定折算规则（黑键就近归白键 + 八度折叠） ----
const cfgSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.js'), 'utf8');
const cfgWin = {};
new Function('window', cfgSrc)(cfgWin);
const resolveKey = cfgWin.SK.CONFIG.resolveKey;

// ---- 解码 ----
function readWav(buf) {
  // 极简 RIFF/WAVE 解析：取第一个 PCM16 单/双声道流
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === 'data') data = { start: body, size };
    off = body + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error('仅支持 PCM16 wav');
  const n = Math.floor(data.size / 2 / fmt.ch);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = buf.readInt16LE(data.start + i * fmt.ch * 2) / 32768;
    if (fmt.ch > 1) { // 混到单声道
      let s = 0;
      for (let c = 0; c < fmt.ch; c++) s += buf.readInt16LE(data.start + (i * fmt.ch + c) * 2) / 32768;
      v = s / fmt.ch;
    }
    out[i] = v;
  }
  return { samples: out, rate: fmt.rate };
}
function readMp3(buf) {
  let mod = null;
  for (const name of ['node-mp3-decoder', 'audio-decode', 'mp3-decoder']) {
    try { mod = require(name); break; } catch (e) { /* 尝试下一个 */ }
  }
  if (!mod) {
    console.error('mp3 解码需 node 侧依赖：npm i node-mp3-decoder（或先把音频转成 wav 再喂给本脚本）');
    process.exit(1);
  }
  // 不同库接口差异：尽力适配一种
  if (mod.decode) {
    const r = mod.decode(buf);
    return { samples: r.channelData ? r.channelData[0] : r, rate: r.sampleRate };
  }
  throw new Error('已安装的 mp3 库接口不识别');
}
function decode(file) {
  const buf = fs.readFileSync(file);
  if (/\.wav$/i.test(file)) return readWav(buf);
  if (/\.mp3$/i.test(file)) return readMp3(buf);
  throw new Error('仅支持 .wav / .mp3');
}

// ---- FFT（radix-2，迭代） ----
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// ---- onset 检测：频谱通量峰值 ----
function onsets(samples, rate) {
  const N = 1024, HOP = 256;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const frames = Math.max(1, Math.floor((samples.length - N) / HOP));
  const flux = new Float32Array(frames);
  const prev = new Float32Array(N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    const s0 = f * HOP;
    for (let i = 0; i < N; i++) { re[i] = samples[s0 + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let sum = 0;
    for (let b = 0; b < N / 2; b++) {
      const m = Math.hypot(re[b], im[b]);
      sum += Math.max(0, m - prev[b]);
      prev[b] = m;
    }
    flux[f] = sum;
  }
  // 峰值：> 1.6×中位 且 局部极大
  const sorted = Array.from(flux).sort((a, b) => a - b);
  const med = sorted[sorted.length >> 1];
  const ons = [];
  for (let f = 2; f < frames - 2; f++) {
    if (flux[f] > 1.6 * med && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1] &&
        flux[f] > flux[f - 2] && flux[f] > flux[f + 2]) {
      ons.push(f * HOP / rate);
    }
  }
  return ons;
}

// ---- BPM：onset 包络自相关（60~180） ----
function estimateBpm(ons, rate) {
  if (ons.length < 8) return 120;
  const env = new Float32Array(Math.ceil(ons[ons.length - 1] * rate) + 1);
  for (const t of ons) env[Math.floor(t * rate)] = 1;
  let best = 120, bestScore = -1;
  for (let bpm = 60; bpm <= 180; bpm++) {
    const period = 60 / bpm * rate;
    let score = 0;
    for (let i = 0; i + period < env.length; i += 1) score += env[i] * env[i + Math.floor(period)];
    if (score > bestScore) { bestScore = score; best = bpm; }
  }
  return best;
}

// ---- 音高粗估：onset 窗主频 → C4~C5 半音 ----
const SEMI_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function pitchAt(samples, rate, t, seedOffset) {
  const N = 1024;
  const s0 = Math.max(0, Math.floor(t * rate) - N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let i = 0; i < N; i++) { re[i] = samples[s0 + i] || 0; im[i] = 0; }
  fft(re, im);
  let best = 0, bestMag = 0;
  for (let b = 2; b < N / 2; b++) {
    const f = b * rate / N;
    if (f < 200 || f > 700) continue;
    const m = Math.hypot(re[b], im[b]);
    if (m > bestMag) { bestMag = m; best = f; }
  }
  if (bestMag <= 0) return 'C4';
  // 半音量化 → 折叠进 C4~C5（MIDI 60~72）
  let midi = Math.round(69 + 12 * Math.log2(best / 440));
  while (midi > 72) midi -= 12;
  while (midi < 60) midi += 12;
  midi = (midi + seedOffset) % 13; // seed 微调音高分布（分布检查用）
  midi = 60 + ((midi % 13) + 13) % 13;
  const oct = Math.floor(midi / 12) - 1;
  return SEMI_NAMES[midi % 12] + oct;
}

// ---- 主流程 ----
function generate(file, bpmIn, seedIn) {
  const { samples, rate } = decode(file);
  const ons = onsets(samples, rate);
  const bpm = bpmIn > 0 ? bpmIn : estimateBpm(ons, rate);
  const period = 60 / bpm;
  // 量化到节拍网格，容差 ±50ms
  const times = [];
  for (const t of ons) {
    const g = Math.round(t / period) * period;
    if (Math.abs(t - g) <= 0.05) times.push(g);
  }
  // 去重（同一网格只留一个）
  const uniq = [];
  for (const t of times) if (!uniq.length || t - uniq[uniq.length - 1] > period * 0.45) uniq.push(t);

  let s = seedIn;
  for (let attempt = 0; attempt < 5; attempt++) {
    const notes = [];
    for (let i = 0; i < uniq.length; i++) {
      const key = resolveKey(pitchAt(samples, rate, uniq[i], s));
      const gap = i + 1 < uniq.length ? uniq[i + 1] - uniq[i] : period * 2;
      notes.push({
        time: Math.round(uniq[i] * 1000),
        key,
        type: gap > period * 1.5 ? 'hold' : 'tap',
        duration: gap > period * 1.5 ? Math.round(gap * 1000 * 0.8) : 0
      });
    }
    // 分布检查：任一键 >35% → 相邻白键微调
    const cnt = {};
    for (const n of notes) cnt[n.key] = (cnt[n.key] || 0) + 1;
    const keys = Object.keys(cnt);
    let over = keys.find(k => cnt[k] / notes.length > 0.35);
    if (over) {
      const WHITE = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
      const idx = WHITE.indexOf(over);
      const alt = WHITE[(idx + 1 + s) % WHITE.length];
      let moved = 0;
      for (const n of notes) {
        if (n.key === over && moved < cnt[over] - Math.floor(notes.length * 0.3)) { n.key = alt; moved++; }
      }
      const cnt2 = {};
      for (const n of notes) cnt2[n.key] = (cnt2[n.key] || 0) + 1;
      over = Object.keys(cnt2).find(k => cnt2[k] / notes.length > 0.35);
      if (over) { s = s + 1; continue; } // 换 seed 重试
    }
    return {
      bpm, seed: s,
      offset: 0,
      duration: Math.round(uniq[uniq.length - 1] * 1000) + 2000,
      source: path.basename(file),
      generatedAt: new Date().toISOString(),
      notes
    };
  }
  throw new Error('5 次 seed 重试仍不满足分布约束');
}

const out = outArg || path.join(__dirname, '..', 'assets', 'charts',
  path.basename(input).replace(/\.[^.]+$/, '') + '.json');
const json = generate(input, bpmArg, seed);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(json, null, 2));
console.log('[genchart] ' + out + '：bpm=' + json.bpm + ' seed=' + json.seed +
  ' notes=' + json.notes.length + ' duration=' + json.duration + 'ms');
console.log('[genchart] 记得在 assets/charts/manifest.json 手动补一行曲目信息');