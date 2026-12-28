export function makeFire(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 3;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = Math.random() * 2 - 1;
    lp = lp * 0.96 + n * 0.04;
    let v = lp * 2.2;
    if (Math.random() < 0.0006) {
      const popLen = 40 + Math.random() * 200;
      for (let k = 0; k < popLen && i + k < d.length; k++) {
        d[i + k] += (Math.random() * 2 - 1) * Math.exp(-k / (popLen * 0.3)) * 0.5;
      }
    }
    v *= 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.5 * t);
    d[i] += v * 0.35;
  }
  return buf;
}

export function makeWail(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 1.4;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const u = t / dur;
    const f = 620 + 700 * Math.sin(Math.PI * u) - 250 * u + 30 * Math.sin(2 * Math.PI * 7 * t);
    phase += (2 * Math.PI * f) / sr;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.15));
    const breath = (Math.random() * 2 - 1) * 0.12;
    d[i] = (Math.sin(phase) * 0.6 + Math.sin(phase * 2.02) * 0.2 + breath) * env * 0.8;
  }
  return buf;
}

export function makeHeartbeat(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 0.85;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  const thump = (start: number, freq: number, amp: number): void => {
    const s = Math.floor(start * sr);
    const len = Math.floor(0.12 * sr);
    for (let k = 0; k < len && s + k < d.length; k++) {
      const t = k / sr;
      d[s + k] += Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 30) * amp;
    }
  };
  thump(0.02, 55, 0.9);
  thump(0.28, 48, 0.65);
  return buf;
}

export function makeAmbient(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 6;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = Math.random() * 2 - 1;
    lp = lp * 0.985 + n * 0.015;
    const wind = lp * 3.0 * (0.6 + 0.4 * Math.sin(2 * Math.PI * (1 / 6) * t + 1.3));
    const drone =
      Math.sin(2 * Math.PI * 52 * t) * 0.1 + Math.sin(2 * Math.PI * 78.5 * t) * 0.05;
    const trem = 0.8 + 0.2 * Math.sin(2 * Math.PI * (1 / 12) * t);
    d[i] = (wind * 0.5 + drone * trem) * 0.5;
  }
  return buf;
}

export function makeFootstep(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 0.14;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const noise = Math.random() * 2 - 1;
    const thud = Math.sin(2 * Math.PI * 72 * t);
    d[i] = (noise * 0.3 * Math.exp(-t * 55) + thud * 0.55 * Math.exp(-t * 26)) * 0.9;
  }
  return buf;
}

export function makeBell(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 1.6;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  const partials = [1240, 2380, 3410, 4620];
  const amps = [1, 0.55, 0.3, 0.16];
  const decays = [2.2, 3.0, 3.8, 4.6];
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 0; k < partials.length; k++) {
      v += Math.sin(2 * Math.PI * partials[k] * t + k) * amps[k] * Math.exp(-t * decays[k]);
    }
    const strike = (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.4;
    d[i] = (v * 0.22 + strike) * 0.9;
  }
  return buf;
}

export function makeRustle(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 0.35;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = Math.random() * 2 - 1;
    lp = lp * 0.85 + n * 0.15;
    const wobble = 0.4 + 0.6 * Math.abs(Math.sin(2 * Math.PI * 9 * t));
    d[i] = lp * wobble * Math.exp(-t * 7) * 0.5;
  }
  return buf;
}

export function makeCreak(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 1.1;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const f = 130 + 90 * (t / dur) + 25 * Math.sin(2 * Math.PI * 6.5 * t);
    phase += (2 * Math.PI * f) / sr;
    const saw = 2 * (phase / (2 * Math.PI) - Math.floor(phase / (2 * Math.PI) + 0.5));
    const stick = 0.5 + 0.5 * Math.sin(2 * Math.PI * 11 * t + Math.sin(t * 3));
    const env = Math.sin(Math.PI * (t / dur));
    d[i] = (saw * 0.35 * stick + (Math.random() * 2 - 1) * 0.06) * env * 0.7;
  }
  return buf;
}

export function makeHum(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 7;
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  const notes = [392, 349.2, 311.1, 261.6, 220, 261.6, 311.1, 392];
  const noteDur = dur / notes.length;
  let phase = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const idx = Math.min(notes.length - 1, Math.floor(t / noteDur));
    const f = notes[idx];
    const local = (t - idx * noteDur) / noteDur;
    const vib = 1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t);
    phase += (2 * Math.PI * f * vib) / sr;
    const env = Math.sin(Math.PI * local);
    const breath = (Math.random() * 2 - 1) * 0.05;
    d[i] =
      (Math.sin(phase) * 0.5 +
        Math.sin(phase * 2) * 0.18 +
        Math.sin(phase * 3) * 0.08 +
        breath) *
      env *
      0.5;
  }
  return buf;
}