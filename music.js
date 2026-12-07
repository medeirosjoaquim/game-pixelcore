// @ts-check
// The game's music: a Standard MIDI File played live on a small Web Audio chiptune synth (no samples, no library).
//
//   const music = createMusic(sfx, 'music/evergreen.mid', { volume: 0.32 });
//   music.start();        // after a user gesture (sfx.ensure() made the AudioContext); safe to call again
//   music.setMuted(true); // fades out / back in (follows the M key with the sound effects)
//
// The file is parsed once (format 0 or 1, tempo map honoured) into notes in seconds. A scheduler wakes every 50 ms
// and queues the notes of the next 0.35 s on the AudioContext clock, so timing is sample-exact and a slow frame
// never stutters. It loops: when the song ends it starts over. If the page was hidden (timers throttled) and the
// clock ran past notes, those are skipped rather than played all at once.
//
// Instruments by MIDI channel's General MIDI program (the Evergreen arrangement: 80 square lead, 38 synth bass,
// 89 warm pad, 81 saw lead, channel 10 drums); anything else gets a soft square.

/** @typedef {{ t: number, d: number, n: number, v: number, ch: number, prog: number }} Note */

/** parse a .mid into notes with times in seconds; also returns the song length */
export function parseMidi(/** @type {ArrayBuffer} */ buf) {
  const b = new Uint8Array(buf); let p = 0;
  const u32 = () => ((b[p++] << 24) | (b[p++] << 16) | (b[p++] << 8) | b[p++]) >>> 0, u16 = () => (b[p++] << 8) | b[p++];
  const vlq = () => { let v = 0, c; do { c = b[p++]; v = (v << 7) | (c & 127); } while (c & 128); return v; };
  if (String.fromCharCode(...b.slice(0, 4)) !== 'MThd') throw new Error('music: not a MIDI file');
  p = 4; const hlen = u32(); u16(); const ntracks = u16(), div = u16(); p = 8 + hlen;
  if (div & 0x8000) throw new Error('music: SMPTE time division is not supported');
  /** raw events, all tracks: [tick, kind, ch, a, b]; kind 0 note on/off, 1 program, 2 tempo (a = µs per beat) */
  const ev = [];
  for (let t = 0; t < ntracks && p < b.length; t++) {
    p += 4; const len = u32(), end = p + len; let tick = 0, run = 0;
    while (p < end) {
      tick += vlq();
      let s = b[p]; if (s & 0x80) p++; else s = run;
      if (s === 0xff) { const ty = b[p++], l = vlq(); if (ty === 0x51) ev.push([tick, 2, 0, (b[p] << 16) | (b[p + 1] << 8) | b[p + 2], 0]); p += l; }
      else if (s === 0xf0 || s === 0xf7) p += vlq();
      else {
        run = s; const hi = s >> 4, ch = s & 15, a = b[p++], c = hi === 0xc || hi === 0xd ? 0 : b[p++];
        if (hi === 0x9) ev.push([tick, 0, ch, a, c]); else if (hi === 0x8) ev.push([tick, 0, ch, a, 0]);
        else if (hi === 0xc) ev.push([tick, 1, ch, a, 0]);
      }
    }
    p = end;
  }
  ev.sort((x, y) => x[0] - y[0] || y[1] - x[1]);              // tempo / program before the notes on the same tick
  let tempo = 500000, lastTick = 0, lastSec = 0;
  const sec = (tick) => lastSec + ((tick - lastTick) * tempo) / div / 1e6;
  const prog = new Array(16).fill(0), open = new Map(), /** @type {Note[]} */ notes = [];
  let end = 0;
  for (const [tick, kind, ch, a, v] of ev) {
    const t = sec(tick); end = Math.max(end, t);
    if (kind === 2) { lastSec = t; lastTick = tick; tempo = a; continue; }
    if (kind === 1) { prog[ch] = a; continue; }
    const key = ch * 128 + a, on = open.get(key);
    if (on) { on.d = Math.max(0.02, t - on.t); open.delete(key); }
    if (v > 0) { const n = { t, d: 0.2, n: a, v: v / 127, ch, prog: prog[ch] }; notes.push(n); open.set(key, n); }
  }
  // the song's length: round the last event up to a whole bar (4 beats) so the loop keeps the groove
  const beat = tempo / 1e6, length = Math.ceil(end / (beat * 4) - 0.05) * beat * 4;
  return { notes, length };
}

const hz = (n) => 440 * 2 ** ((n - 69) / 12);

/**
 * @param {{ ctx: AudioContext | null, muted: boolean }} sfx the game's Sfx (its AudioContext and mute flag)
 * @param {string} url @param {{ volume?: number, voice?: 'synth' | 'nes' }} [opts]
 * voice 'nes': the 2A03's four channels as the NES arrangement lays them out: ch 1 pulse 25 % (lead), ch 2 pulse 50 %
 * (harmony), ch 3 triangle (bass), ch 10 noise (percussion; the kick gets a triangle thump, as NES drivers do).
 */
export function createMusic(sfx, url, opts = {}) {
  const VOL = opts.volume ?? 0.3, AHEAD = 0.35, NES = opts.voice === 'nes';
  /** @type {{ notes: Note[], length: number } | null} */ let song = null;
  const loading = fetch(url).then((r) => r.arrayBuffer()).then((a) => { song = parseMidi(a); }).catch((e) => console.warn('music:', e));
  /** @type {GainNode | null} */ let bus = null; /** @type {AudioBuffer | null} */ let noise = null;
  /** @type {Record<number, PeriodicWave>} */ const pulse = {};   // NES pulse waves by duty (0.125, 0.25, 0.5)
  let t0 = 0, idx = 0, loop = 0, timer = 0, playing = false;

  function setup(/** @type {AudioContext} */ ctx) {
    bus = ctx.createGain(); bus.gain.value = sfx.muted ? 0 : VOL;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    bus.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0); let s = 1;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
    // pulse of duty D as a Fourier series: b_k = (2 / kπ) sin(kπD) (the cosine phase makes it the same shape)
    for (const D of [0.125, 0.25, 0.5]) {
      const N = 64, re = new Float32Array(N), im = new Float32Array(N);
      for (let k = 1; k < N; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * D);
      pulse[D] = ctx.createPeriodicWave(re, im);
    }
  }

  /** one envelope'd oscillator voice into the bus (through an optional low-pass) */
  function tone(ctx, type, f, t, d, vol, { a = 0.005, r = 0.06, cut = 0, detune = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    if (typeof type === 'string') o.type = /** @type {OscillatorType} */ (type); else o.setPeriodicWave(type);
    o.frequency.value = f; o.detune.value = detune;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, d)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, d) + r);
    let out = /** @type {AudioNode} */ (o);
    if (cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; o.connect(lp); out = lp; }
    out.connect(g).connect(/** @type {GainNode} */ (bus)); o.start(t); o.stop(t + Math.max(a, d) + r + 0.02);
  }
  /** a burst of filtered noise (snares, hats, cymbals) */
  function hiss(ctx, t, d, vol, type, f, q = 1) {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(flt).connect(g).connect(/** @type {GainNode} */ (bus)); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }
  function drum(ctx, n, t, v) {
    if (n === 35 || n === 36) {                                  // kick: a sine dropping fast
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g).connect(/** @type {GainNode} */ (bus)); o.start(t); o.stop(t + 0.22);
    } else if (n === 38 || n === 40) { hiss(ctx, t, 0.16, 0.5 * v, 'bandpass', 1800, 0.7); tone(ctx, 'triangle', 190, t, 0.03, 0.25 * v, { r: 0.05 }); }
    else if (n === 42 || n === 44) hiss(ctx, t, 0.04, 0.22 * v, 'highpass', 7000);
    else if (n === 46) hiss(ctx, t, 0.18, 0.2 * v, 'highpass', 6500);
    else if (n === 49 || n === 57) hiss(ctx, t, 0.9, 0.22 * v, 'highpass', 5000);
    else if (n === 51 || n === 59) hiss(ctx, t, 0.3, 0.12 * v, 'bandpass', 8000, 2);
    else if (n >= 41 && n <= 50) {                               // toms
      const o = ctx.createOscillator(), g = ctx.createGain(), f = 80 + (n - 41) * 18;
      o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
      g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g).connect(/** @type {GainNode} */ (bus)); o.start(t); o.stop(t + 0.27);
    } else hiss(ctx, t, 0.08, 0.15 * v, 'bandpass', 3000);
  }
  /** NES noise channel: short bursts of white noise at a few pitches; the kick also gets a triangle drop */
  function nesDrum(ctx, n, t, v) {
    if (n === 35 || n === 36) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.09);
      g.gain.setValueAtTime(0.5 * v, t); g.gain.linearRampToValueAtTime(0, t + 0.12);
      o.connect(g).connect(/** @type {GainNode} */ (bus)); o.start(t); o.stop(t + 0.14);
      hiss(ctx, t, 0.05, 0.25 * v, 'lowpass', 1200);
    } else if (n === 38 || n === 40) hiss(ctx, t, 0.14, 0.45 * v, 'lowpass', 5000);
    else if (n === 42 || n === 44) hiss(ctx, t, 0.035, 0.22 * v, 'highpass', 8000);
    else if (n === 46) hiss(ctx, t, 0.15, 0.2 * v, 'highpass', 7000);
    else if (n === 49 || n === 57) hiss(ctx, t, 0.7, 0.25 * v, 'highpass', 4000);
    else if (n >= 41 && n <= 50) hiss(ctx, t, 0.12, 0.35 * v, 'lowpass', 700 + (n - 41) * 150);
    else hiss(ctx, t, 0.06, 0.15 * v, 'highpass', 5000);
  }
  function playNes(ctx, /** @type {Note} */ x, t) {
    const f = hz(x.n), d = x.d, v = x.v;
    if (x.ch === 9) nesDrum(ctx, x.n, t, v);
    else if (x.ch === 0) tone(ctx, pulse[0.25], f, t, d, 0.12 * v, { a: 0.002, r: 0.03 });     // pulse 1: lead
    else if (x.ch === 1) tone(ctx, pulse[0.5], f, t, d, 0.08 * v, { a: 0.002, r: 0.03 });      // pulse 2: harmony
    else if (x.ch === 2) tone(ctx, 'triangle', f, t, d, 0.3, { a: 0.002, r: 0.01 });            // triangle: no volume control on a NES
    else tone(ctx, pulse[0.125], f, t, d, 0.08 * v, { a: 0.002, r: 0.03 });
  }
  function play(ctx, /** @type {Note} */ x, t) {
    if (NES) { playNes(ctx, x, t); return; }
    if (x.ch === 9) { drum(ctx, x.n, t, x.v); return; }
    const f = hz(x.n), d = x.d, v = x.v;
    switch (x.prog) {
      case 80: tone(ctx, 'square', f, t, d, 0.11 * v, { r: 0.05, cut: 4200 }); break;                       // square lead
      case 81: tone(ctx, 'sawtooth', f, t, d, 0.1 * v, { r: 0.08, cut: 3000 }); tone(ctx, 'sawtooth', f, t, d, 0.05 * v, { r: 0.08, cut: 3000, detune: 9 }); break;   // saw lead
      case 38: case 39: tone(ctx, 'square', f, t, d, 0.2 * v, { r: 0.04, cut: 900 }); tone(ctx, 'triangle', f / 2, t, d, 0.2 * v, { r: 0.04 }); break;   // pulse bass
      case 89: case 88: case 90: for (const dt of [-8, 8]) tone(ctx, 'sawtooth', f, t, d, 0.05 * v, { a: 0.25, r: 0.5, cut: 1300, detune: dt }); break;   // warm pad
      default: tone(ctx, 'square', f, t, d, 0.08 * v, { r: 0.06, cut: 3000 });
    }
  }

  function tick() {
    const ctx = sfx.ctx; if (!ctx || !song || !bus || ctx.state !== 'running') return;
    const now = ctx.currentTime, until = now + AHEAD, { notes, length } = song;
    for (;;) {
      if (idx >= notes.length) { idx = 0; loop++; }
      const x = notes[idx], at = t0 + loop * length + x.t;
      if (at > until) break;
      if (at >= now - 0.02) play(ctx, x, Math.max(at, now));   // behind (the tab was hidden)? skip, don't pile up
      idx++;
    }
  }

  return {
    /** start (or resume) the music; needs the AudioContext, so call it after a user gesture */
    async start() {
      if (playing) return; await loading;
      const ctx = sfx.ctx; if (!ctx || !song || playing) return;
      playing = true; if (!bus) setup(ctx);
      t0 = ctx.currentTime + 0.1; idx = 0; loop = 0;
      timer = /** @type {any} */ (setInterval(tick, 50)); tick();
    },
    stop() { playing = false; clearInterval(timer); },
    setMuted(/** @type {boolean} */ m) {
      const ctx = sfx.ctx; if (!ctx || !bus) return;
      bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(m ? 0 : VOL, ctx.currentTime, 0.08);
    },
    get playing() { return playing; },
    get song() { return song; },
  };
}
