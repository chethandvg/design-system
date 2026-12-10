// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The light formula in the page: on elements (lit) and on canvases (light, shade, slot), with the
// theme's own numbers, read again after every theme change.

import { BANDS, BAND_NAMES, clamp, lightOf } from "./core.js";

const root = document.documentElement;

/** Counts theme changes: a drawing that keeps a picture adds it to the key of what it drew. */
export let epoch = 0;
let numbers = null;
const tones = new Map();
const shades = new Map();
const times = new Map();
document.addEventListener("dj-themechange", () => {
  epoch += 1;
  numbers = null;
  tones.clear();
  shades.clear();
  times.clear();
});

const number = (style, name, fallback) => {
  const value = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
};
/** The numbers of the light formula, read from the theme tokens. */
export function lightTokens() {
  if (!numbers) {
    const style = getComputedStyle(root);
    numbers = {
      hueLo: number(style, "--dj-hue-lo", 28),
      hueHi: number(style, "--dj-hue-hi", 305),
      tilt: number(style, "--dj-light-tilt", 0),
      restL: number(style, "--dj-rest-l", 0.26),
      fullL: number(style, "--dj-light-l", 0.8),
      chroma: number(style, "--dj-light-c", 0.145),
    };
  }
  return numbers;
}

/** The colour of a light for canvas drawing: hue from where the frequency sits (`f`, 0 to 1), strength from `level` (0 to 1). */
export const light = (f, level = 1, alpha = 1) => lightOf(lightTokens(), f, level, alpha);

/** Sets the level of one lit element (class "dj-lit", with its --f), and only when it changed: in silence nothing is written. */
export function lit(node, level) {
  const lv = !(level >= 0.004) ? 0 : Math.round(Math.min(level, 1) * 200) / 200; // no level, or not a number: no light
  if (node.lv !== lv) node.style.setProperty("--lv", (node.lv = lv));
}

const probe = document.createElement("i");
probe.hidden = true;
/** A role token as a colour for canvas: tone("--dj-ink"). */
export function tone(name) {
  if (!tones.has(name)) {
    if (!probe.isConnected) document.body.append(probe);
    probe.style.color = `var(${name})`;
    tones.set(name, getComputedStyle(probe).color);
  }
  return tones.get(name);
}

/** The light formula for canvas, kept in sixteen steps of level (level 0: the unlit lamp). */
export function shade(f, level) {
  const key = Math.round(f * 500) * 32 + Math.round(clamp(level) * 16);
  if (!shades.has(key)) shades.set(key, key % 32 ? light(f, (key % 32) / 16) : tone("--dj-unlit"));
  return shades.get(key);
}

/** A motion token in seconds: time("--dj-base"). No raw duration in canvas code. */
export function time(name) {
  if (!times.has(name)) {
    const value = getComputedStyle(root).getPropertyValue(name).trim();
    const n = parseFloat(value);
    times.set(name, n > 0 ? n * (value.endsWith("ms") ? 0.001 : 1) : 0.18); // never 0: springs and paces divide by it
  }
  return times.get(name);
}

const sized = new WeakMap(); // canvas -> what gives it its size
/** Keeps a canvas's pixels in step with its box and the screen: { ctx, w, h, k, key }; clear `key` to redraw. */
export function surface(canvas) {
  const sf = { ctx: canvas.getContext("2d"), w: 0, h: 0, k: 1, key: "" };
  const size = () => {
    const k = devicePixelRatio || 1;
    Object.assign(sf, { w: canvas.offsetWidth, h: canvas.offsetHeight, k, key: "" });
    canvas.width = Math.round(sf.w * k);
    canvas.height = Math.round(sf.h * k);
    sf.ctx.setTransform(k, 0, 0, k, 0, 0);
  };
  sized.set(canvas, size);
  new ResizeObserver(size).observe(canvas);
  return sf;
}
// The pixel ratio changed (a zoom, another screen): every canvas takes its size again.
(function ratio() {
  matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`).addEventListener("change", () => {
    for (const canvas of document.querySelectorAll("canvas")) sized.get(canvas)?.();
    ratio();
  }, { once: true });
})();

const BAND_F = BAND_NAMES.map((band) => BANDS[band].f);
const REACH = [0.46, 0.3, 0.24]; // the share of a slot each band may take
const part = new Float32Array(3);
/**
 * One slot of a waveform: three nested pipes that grow from `base0` (both ways when `mirror`), low
 * at the core, then mid, high at the tips, so the place says the band. `k` 0: the slot is still to
 * come: an empty pipe drawn in outline, with a rung where one band ends and the next begins (in a
 * slot too narrow for an outline: a hair line with a gap there). `k` above 0: it has sounded, and
 * each part is filled with its band's light, `k` times its level; `on` (0 to 1) is how much of that
 * light is there, for a display that wakes or goes dark. So what has sounded and what is to come
 * differ in form, not only in tone. Leaves ctx.globalAlpha changed.
 */
export function slot(ctx, x, base0, w, unit, lo, mi, hi, mirror, k = 0, on = 1) {
  part[0] = lo;
  part[1] = mi;
  part[2] = hi;
  const full = (lo * REACH[0] + mi * REACH[1] + hi * REACH[2]) * unit;
  if (full < 0.7) return;
  const span = mirror ? 2 : 1;
  const half = Math.max(full, w / 2);
  if (!k || on < 0.99) {
    const t = w >= 3 ? 1 : 0; // the outline; none in a narrow slot
    const [px, pw] = t ? [x, w] : [x + (w - Math.min(w, 1.25)) / 2, Math.min(w, 1.25)];
    const [rx, rw] = [px + t, pw - 2 * t];
    ctx.globalAlpha = 1;
    ctx.fillStyle = tone("--dj-pipe");
    ctx.beginPath();
    ctx.roundRect(px, base0 - half, pw, half * span, pw / 2);
    if (t && half * span > 4) ctx.roundRect(rx, base0 - half + t, rw, half * span - 2 * t, rw / 2);
    let reach = full;
    for (let i = 2; i > 0; i -= 1) {
      reach -= part[i] * REACH[i] * unit; // where band i begins
      if (part[i] <= 0.03 || reach < 2 || reach > half - 2) continue;
      ctx.rect(rx, base0 - reach - 0.5, rw, 1);
      if (mirror) ctx.rect(rx, base0 + reach - 0.5, rw, 1);
    }
    ctx.fill("evenodd");
  }
  if (!k || on <= 0.01) return;
  ctx.globalAlpha = on;
  let reach = full;
  for (let i = 2; i >= 0; i -= 1) {
    if (part[i] > 0.03) {
      const tall = Math.max(reach, w / 2);
      ctx.fillStyle = shade(BAND_F[i], (0.4 + 0.6 * part[i]) * k);
      ctx.beginPath();
      ctx.roundRect(x, base0 - tall, w, tall * span, w / 2);
      ctx.fill();
    }
    reach -= part[i] * REACH[i] * unit;
  }
}
