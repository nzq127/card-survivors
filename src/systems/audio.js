import { Input } from "../core/input.js";

let actx = null;

export function initAudio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
  }
  if (actx.state === "suspended") actx.resume();
}

function tone(freq, dur, type, vol, delay = 0, slide = 0) {
  const t0 = actx.currentTime + delay;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(actx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export function sfx(name) {
  if (!actx || actx.state !== "running" || Input.muted) return;
  switch (name) {
    case "shoot":
      tone(700, 0.07, "square", 0.035, 0, 340);
      break;
    case "hit":
      tone(300, 0.08, "sawtooth", 0.04, 0, 120);
      break;
    case "zap":
      tone(880, 0.06, "square", 0.045, 0, 220);
      tone(1320, 0.05, "sawtooth", 0.03, 0.02, 420);
      break;
    case "kill":
      tone(200, 0.1, "triangle", 0.05, 0, 80);
      break;
    case "hurt":
      tone(140, 0.18, "sawtooth", 0.09, 0, 60);
      break;
    case "levelup":
      tone(523, 0.09, "sine", 0.07);
      tone(659, 0.09, "sine", 0.07, 0.09);
      tone(784, 0.14, "sine", 0.07, 0.18);
      break;
    case "card":
      tone(600, 0.05, "triangle", 0.06);
      break;
    case "boss":
      tone(90, 0.7, "sawtooth", 0.1, 0, 180);
      break;
    case "death":
      tone(220, 0.8, "sawtooth", 0.09, 0, 40);
      break;
    case "click":
      tone(440, 0.05, "sine", 0.04);
      break;
    case "bond":
      tone(523, 0.1, "sine", 0.05);
      tone(659, 0.12, "sine", 0.05, 0.08);
      break;
    case "bondEpic":
      tone(523, 0.1, "sine", 0.06);
      tone(659, 0.12, "sine", 0.06, 0.08);
      tone(784, 0.16, "sine", 0.06, 0.16);
      break;
    case "bondLegend":
      tone(392, 0.12, "sine", 0.07);
      tone(523, 0.12, "sine", 0.07, 0.1);
      tone(659, 0.12, "sine", 0.07, 0.2);
      tone(784, 0.3, "sine", 0.08, 0.3);
      tone(1046, 0.4, "sine", 0.06, 0.3);
      break;
    case "bondBreak":
      tone(330, 0.15, "sine", 0.05, 0, 180);
      tone(220, 0.25, "sine", 0.05, 0.12, 110);
      break;
  }
}