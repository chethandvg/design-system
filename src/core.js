// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The small helpers every part of the kit shares, written once. No page needed: this module also
// runs in Node. Three readings drive the whole look:
//   f      where a frequency sits on the log axis from 20 Hz (0) to 20 kHz (1)   -> hue
//   level  how strong it is, 0 to 1                                               -> strength of light
//   beat   where the music is in time                                             -> motion

export const BEATS_PER_BAR = 4;

/** The one clamp: 0 to 1 unless told otherwise. */
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

const OCTAVES = Math.log2(20000 / 20);
/** Where a frequency in hertz sits on the log axis from 20 Hz (0) to 20 kHz (1): the `--f` of a light. */
export const axis = (hz) => clamp(Math.log2(hz / 20) / OCTAVES);
/** The frequency in hertz at a place on the axis (0 to 1): the inverse of `axis`. */
export const hzAt = (f) => 20 * 2 ** (clamp(f) * OCTAVES);

/** The three bands of a DJ mixer, each with the axis place of its centre (the geometric mean). */
export const BANDS = {
  low: { from: 20, to: 250, f: axis(Math.sqrt(20 * 250)) },
  mid: { from: 250, to: 2500, f: axis(Math.sqrt(250 * 2500)) },
  high: { from: 2500, to: 20000, f: axis(Math.sqrt(2500 * 20000)) },
};
export const BAND_NAMES = Object.keys(BANDS);
/** The band a frequency in hertz belongs to: "low", "mid" or "high". */
export const bandOf = (hz) => (hz < BANDS.low.to ? "low" : hz < BANDS.mid.to ? "mid" : "high");

/**
 * Moves `current` toward `target` the way every light that shows a level must move: a fast rise
 * and a slow fall (never faster than 0.4 s). So a light pulses at most once a beat, however busy
 * the sound is, which keeps the desk inside the flashing limit. The default fall is for small
 * marks (a lamp, a collar, a strand): anything wider than about 80 px takes a `fall` of a second
 * or more, and a warning light is held (see the Clip sign of dj-meter).
 */
export function follow(current, target, seconds, fall = 0.4, rise = 0.03) {
  const time = target > current ? rise : Math.max(fall, 0.4);
  return current + (target - current) * (1 - Math.exp(-seconds / time));
}

/** A gain (1 leaves the sound as it is) in decibels; silence is minus infinity. */
export const decibels = (gain) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));

const GAIN_TOP = 10 ** (3 / 20); // the most a gain control adds: 3 dB
/** A gain control: 0 is silence, 0.5 leaves the sound as it is, 1 is 3 dB louder. The sound engine uses the same law. */
export const gainOf = (v) => (v <= 0.5 ? v * 2 : 1 + (v - 0.5) * 2 * (GAIN_TOP - 1));

/** One overall level, 0 to 1, from three band levels: what a meter's number says when it is not given one. */
export const levelOf = (bands) => clamp(0.55 * bands.low + 0.4 * bands.mid + 0.3 * bands.high);

/**
 * The highest value of one band of a track between two columns, for drawing it with fewer marks
 * than columns. A track holds `columns` values per band in `low`, `mid` and `high`, spread evenly
 * over its `beats`.
 */
export function peakOf(track, band, from, to) {
  const values = track[band];
  let peak = 0;
  for (let i = Math.max(0, Math.floor(from)); i < Math.min(track.columns, Math.ceil(to)); i += 1) peak = Math.max(peak, values[i]);
  return peak;
}

/**
 * The light formula on numbers: the colour of a light at frequency place `f` and `level` (both 0 to
 * 1), from the theme's numbers `t` = { restL, fullL, chroma, hueLo, hueHi, tilt }. The same formula
 * as the CSS class `.dj-lit` in kit.css; the tests hold the two to each other.
 */
export function lightOf(t, f, level = 1, alpha = 1) {
  const lv = clamp(level);
  const at = clamp(f);
  const l = t.restL + (t.fullL + t.tilt * (at - 0.5) - t.restL) * lv;
  const h = t.hueLo + (t.hueHi - t.hueLo) * at;
  return `oklch(${l.toFixed(3)} ${(t.chroma * lv).toFixed(3)} ${h.toFixed(1)} / ${alpha})`;
}
