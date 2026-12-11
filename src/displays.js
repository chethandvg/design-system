// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Displays: the meter, the read-out, the waveform (close-up and whole track) and the colour code.

import { BANDS, BAND_NAMES, BEATS_PER_BAR, axis, clamp, follow, levelOf, peakOf } from "./core.js";
import { clock } from "./clock.js";
import { esc } from "./dom.js";
import { epoch, lit, shade, slot, surface, time, tone } from "./light.js";
import { say } from "./units.js";

const BAND_F = BAND_NAMES.map((band) => BANDS[band].f);
const PEAK_FALL = 0.5; // how much of the scale a meter's peak mark falls in a second, after its hold
const CLIP_HOLD = 1; // seconds the Clip sign stays after the last clip

/**
 * Three columns, low, mid and high, each a comb of light slots with a peak mark; a number; the Clip sign.
 * With the attribute `sides`: two columns, the left and the right channel (a master's meters), each lit
 * in the colour of the sound's mix of bands.
 */
export class DjMeter extends HTMLElement {
  connectedCallback() {
    if (this.sf) return;
    this.sides = this.hasAttribute("sides");
    const names = this.sides ? "<b>L</b><b>R</b>" : "<b>L</b><b>M</b><b>H</b>";
    this.innerHTML = `<span class="dj-clip"><i class="dj-lit"></i>Clip</span><span class="dj-meter-well"><canvas></canvas><span class="dj-meter-bands">${names}</span></span><span class="dj-c-value" aria-hidden="true">Off</span>`;
    this.setAttribute("role", "img");
    this.setAttribute("aria-label", this.getAttribute("label") ?? (this.sides ? "Level meter: left and right" : "Level meter: low, mid, high"));
    [this.clip, , this.num] = this.children;
    this.sf = surface(this.querySelector("canvas"));
    const n = this.sides ? 2 : 3;
    Object.assign(this, { peak: new Array(n).fill(0), held: new Array(n).fill(0), hot: 0, clipped: 0, wait: 0 });
  }

  /**
   * `bands` is a `lit` reading; `hot` is true while the sound clips; `level` (0 to 1) is the number, if the
   * engine gives one; `sides` ([left, right], each 0 to 1, lit as a band is) the two columns of a meter with
   * the attribute `sides` (without them, both show the bands' level).
   */
  show(bands, dt, hot = false, level = levelOf(bands), sides = null) {
    const { peak, held, sf } = this;
    // each column: its light and the --f of its colour (a side's is where the bands' light sits on the ramp)
    const lights = BAND_NAMES.map((band) => bands[band]);
    const sum = lights.reduce((a, b) => a + b, 0);
    const mix = sum > 0 ? lights.reduce((a, b, i) => a + b * BAND_F[i], 0) / sum : 0.5;
    const cols = this.sides ? (sides ?? [levelOf(bands), levelOf(bands)]).map((v) => [v, mix]) : lights.map((v, i) => [v, BAND_F[i]]);
    cols.forEach(([v], i) => {
      if (v >= peak[i]) {
        peak[i] = v;
        held[i] = time("--dj-slow") * 3; // a peak mark waits, then falls
      } else if ((held[i] -= dt) < 0) peak[i] = Math.max(v, peak[i] - dt * PEAK_FALL);
    });
    // The Clip sign is held after the last clip and then goes out slowly: it never flickers with the music.
    this.clipped = hot ? CLIP_HOLD : this.clipped - dt;
    const warn = this.clipped > 0;
    this.hot = warn ? 1 : follow(this.hot, 0, dt, 0.6);
    lit(this.clip.firstChild, this.hot);
    if (warn !== this.warn) this.clip.toggleAttribute("data-on", (this.warn = warn));
    if ((this.wait -= dt) <= 0) {
      this.wait = time("--dj-base");
      const text = say.level(level);
      if (text !== this.text) this.num.textContent = this.text = text;
    }
    const { ctx, w, h } = sf;
    const n = 12;
    const key = `${cols.map(([v, f], i) => `${Math.round(v * n * 4)}:${Math.round(f * 32)}:${Math.round(peak[i] * h)}`).join()}|${warn}|${epoch}`;
    if (!w || key === sf.key) return;
    sf.key = key;
    const [pad, top, gap] = [6, 8, 5];
    const cw = (w - pad * 2 - gap * (cols.length - 1)) / cols.length;
    const sh = (h - top - (n - 1) * 2) / n;
    ctx.clearRect(0, 0, w, h);
    cols.forEach(([v, f], i) => {
      const x = pad + i * (cw + gap);
      for (let s = 0; s < n; s += 1) {
        const on = clamp(v * n - s);
        ctx.fillStyle = on && s === n - 1 && warn ? tone("--dj-white") : shade(f, on * (0.55 + 0.45 * v));
        ctx.beginPath();
        ctx.roundRect(x, h - (s + 1) * sh - s * 2, cw, sh, 2);
        ctx.fill();
      }
      if (peak[i] > 0.03) {
        ctx.fillStyle = tone("--dj-ink");
        ctx.fillRect(x, h - peak[i] * (h - top) - 1, cw, 2);
      }
    });
  }
}

/** Numerals with a label. A weight may follow the value: the number gets heavier as it rises. */
export class DjReadout extends HTMLElement {
  connectedCallback() {
    if (this.v) return;
    this.name = this.getAttribute("label") ?? "";
    this.innerHTML = `<span class="dj-r-label">${esc(this.name)}</span><span class="dj-r-value"><b></b> <small>${esc(this.getAttribute("unit") ?? "")}</small></span>`;
    [this.tag, this.v, this.small] = ["span", "b", "small"].map((s) => this.querySelector(s));
    this.set(this.getAttribute("value") ?? "");
  }

  set(text, weight) {
    if (text !== this.text) this.v.textContent = this.text = text;
    if (weight && weight !== this.weight) this.v.style.fontWeight = this.weight = weight;
  }

  note(text) {
    if (text !== this.unit) this.small.textContent = this.unit = text;
  }

  /** A calm notice in place of the label; "" takes it away. */
  notice(text) {
    if (text === (this.said ?? "")) return;
    this.said = text;
    this.tag.textContent = text || this.name;
    this.toggleAttribute("data-notice", !!text);
  }
}

/** The marks a person set, on a waveform: cue points as flags (one notch a number), the loop as a bracket. */
function flags(ctx, xOf, h, deck, { cues = [], loop } = {}) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = tone("--dj-ink");
  const flag = (x, up, n) => {
    ctx.beginPath();
    ctx.moveTo(x - 5, up ? h : 0);
    ctx.lineTo(x + 5, up ? h : 0);
    ctx.lineTo(x, up ? h - 8 : 8);
    ctx.fill();
    for (let i = 0; i < n; i += 1) ctx.fillRect(x + 7 + i * 4, up ? h - 5 : 2, 2, 3);
  };
  if (deck.cue != null) flag(xOf(deck.cue), true, 0);
  cues.forEach((beat, i) => beat != null && flag(xOf(beat), false, i + 1));
  if (!loop) return;
  const [a, b] = [xOf(loop.from), xOf(loop.to)];
  ctx.fillStyle = tone(loop.on ? "--dj-ink" : "--dj-ink-3");
  ctx.fillRect(a, h - 4, Math.max(2, b - a), 3);
  ctx.fillRect(a, h - 11, 2, 10);
  ctx.fillRect(Math.max(a, b - 2), h - 11, 2, 10);
}

/**
 * The waveform, as slots in a display. What is still to come is an empty pipe in outline: its height
 * is the level and its three parts are the bands, by place. What has sounded is filled with its
 * band's light. So nothing has colour before it has sounded. mode="close": the music passes a fixed
 * mark; mode="whole": the whole track, the played part softly lit, under a slider for the place.
 * Named parts are shown only where the track carries them (`track.sections`) and the wave is not plain.
 */
export class DjWave extends HTMLElement {
  connectedCallback() {
    if (this.sf) return;
    this.whole = this.getAttribute("mode") === "whole";
    this.innerHTML = `<canvas role="img"></canvas>${!this.whole ? '<i class="dj-playmark"></i>' : `${this.hasAttribute("plain") ? "" : '<ol class="dj-parts" aria-hidden="true"></ol>'}<dj-place label="Place in the track"></dj-place>`}`;
    this.sf = surface(this.firstChild);
    [this.list, this.playmark, this.place] = ["ol", ".dj-playmark", "dj-place"].map((s) => this.querySelector(s));
    if (this.place && !this.hasAttribute("slider")) this.place.input.tabIndex = -1; // beside a ring it is no tab stop of its own
  }

  set deck(deck) {
    const { track } = (this.music = deck);
    const parts = track.sections ?? [];
    this.firstChild.setAttribute("aria-label", this.whole ? `The whole track${parts.length ? `. Parts: ${parts.map((s) => s.name).join(", ")}` : ""}` : `Waveform of ${track.title}`);
    if (this.list) this.list.innerHTML = parts.map((s) => `<li style="--from:${s.from / track.beats}">${esc(s.name)}</li>`).join("");
    if (this.place) this.place.deck = deck;
    this.sf.key = "";
  }

  get deck() {
    return this.music;
  }

  /** Marks the part that is playing among the names along the whole track. */
  now(name) {
    if (!this.list || name === this.playing) return;
    this.playing = name;
    for (const li of this.list.children) li.toggleAttribute("data-now", li.textContent === name);
  }

  /** Once a frame: `gate` is how much light the display holds, `energy` falls to 0 while nothing plays. */
  draw(gate, energy, marks = {}) {
    const { deck } = this;
    const { ctx, w, h } = this.sf;
    if (!deck || !w) return;
    const lightK = energy * gate;
    const state = `${lightK.toFixed(2)}|${epoch}|${deck.cue}|${marks.cues ?? ""}|${marks.loop ? `${marks.loop.from}:${marks.loop.to}:${marks.loop.on}` : ""}`;
    const t = deck.track;
    const cpb = t.columns / t.beats; // columns of the track in one beat
    if (this.whole) {
      const at = Math.round((deck.beat / t.beats) * w);
      if (`${at}|${state}` === this.sf.key) return;
      this.sf.key = `${at}|${state}`;
      const n = Math.floor(w / 4);
      if (this.sums?.n !== n || this.sums.track !== t) {
        const sum = (band) => Float32Array.from({ length: n }, (_, i) => peakOf(t, band, (i * t.columns) / n, ((i + 1) * t.columns) / n));
        this.sums = { n, track: t, low: sum("low"), mid: sum("mid"), high: sum("high") };
      }
      const { low, mid, high } = this.sums;
      const named = this.list && this.list.children.length;
      const top = named ? 21 : 3;
      const cy = top + (h - top) / 2;
      const unit = (h - top - 6) * 1.1;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = tone("--dj-line");
      if (named) for (const section of t.sections) if (section.from) ctx.fillRect(Math.round((section.from / t.beats) * w), 3, 1, h - 3);
      for (let i = 0; i < n; i += 1) slot(ctx, i * 4 + 0.75, cy, 2.5, unit, low[i], mid[i], high[i], true, i * 4 < at ? 0.75 : 0, lightK); // softly lit
      flags(ctx, (beat) => (beat / t.beats) * w, h, deck, marks);
      ctx.fillStyle = tone("--dj-ink"); // the place: a line of ink
      ctx.fillRect(at - 1.5, top - 2, 3, h - top + 2);
      return;
    }
    const ppb = clamp(w / 8, 56, 96); // pixels a beat
    const pitch = ppb / 12;
    const per = cpb / 12;
    let at = deck.beat;
    let mark = Math.round(w * 0.3);
    if (clock.reduced) {
      // less motion: the picture stands still a page at a time and the play mark steps through it
      const page = Math.max(1, Math.floor(w / ppb));
      at = Math.floor(deck.beat);
      mark = (at % page) * ppb + 7;
    }
    const key = `${at.toFixed(3)}|${mark}|${state}`;
    if (key === this.sf.key) return;
    this.sf.key = key;
    if (mark !== this.mark) this.playmark.style.transform = `translateX(${(this.mark = mark)}px)`;
    const first = Math.max(0, Math.floor(at * 12 - mark / pitch) - 1);
    const last = Math.min(t.columns / per - 1, Math.ceil(at * 12 + (w - mark) / pitch));
    const xOf = (beat) => mark + (beat - at) * ppb;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    // one mark is one beat; the first beat of a bar is a longer, bolder one
    for (let beat = Math.ceil(first / 12); beat <= last / 12; beat += 1) {
      const bar = beat % BEATS_PER_BAR === 0;
      const [bw, bh] = bar ? [3, 12] : [2, 5];
      ctx.fillStyle = tone(bar ? "--dj-ink-2" : "--dj-ink-3");
      ctx.fillRect(xOf(beat) - bw / 2, 7, bw, bh);
      ctx.fillRect(xOf(beat) - bw / 2, h - 5 - bh, bw, bh);
    }
    const unit = (h / 2 - 22) * 1.15;
    for (let j = first; j <= last; j += 1) {
      const x = mark + (j + 0.5 - at * 12) * pitch;
      slot(ctx, x - pitch * 0.35, h / 2 + 1, pitch * 0.7, unit, peakOf(t, "low", j * per, (j + 1) * per), peakOf(t, "mid", j * per, (j + 1) * per), peakOf(t, "high", j * per, (j + 1) * per), true, x < mark ? 1 : 0, lightK);
    }
    flags(ctx, xOf, h, deck, marks);
  }
}

/** The colour code, always in reach: the ramp from 20 Hz to 20 kHz with the words Low, Mid, High. */
export class DjLegend extends HTMLElement {
  connectedCallback() {
    if (this.firstChild) return;
    const n = 30;
    const words = { low: "Low", mid: "Mid", high: "High" };
    const ramp = Array.from({ length: n }, (_, i) => `<i class="dj-lit" style="--f:${((i + 0.5) / n).toFixed(3)};--lv:1"></i>`).join("");
    const bands = BAND_NAMES.map((band) => `<b style="--from:${axis(BANDS[band].from).toFixed(3)};--to:${axis(BANDS[band].to).toFixed(3)}">${words[band]}</b>`).join("");
    const marks = [20, 250, 2500, 20000].map((hz) => `<small style="--at:${axis(hz).toFixed(3)}">${say.hz(hz)}</small>`).join("");
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", "Colour code");
    this.innerHTML = `<b class="dj-legend-name" aria-hidden="true">Colour code</b><div class="dj-legend-body"><div class="dj-ramp" role="img" aria-label="Colour is pitch, from low sound to high sound. Strength is level."></div><div class="dj-scale">${bands}${marks}</div></div>`;
    this.querySelector(".dj-ramp").innerHTML = ramp;
  }
}
