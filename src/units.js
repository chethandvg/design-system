// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Values in real units: how a value is said, on the desk and to a screen reader, and the scales a
// continuous control prints. No page needed: this module also runs in Node.

import { decibels, gainOf, hzAt } from "./core.js";

/** The Tempo fader goes from 8 % slower to 8 % faster. The app's deck uses the same range. */
export const TEMPO_RANGE = 0.08;

/**
 * How a value is said. Every module uses these, so one value reads the same everywhere. Where a
 * second argument `fine` is taken, true gives one more digit.
 */
export const say = {
  /** A gain control (0 to 1, neutral at 0.5) in decibels: "-6.0 dB", "0.0 dB", "Off". */
  gain: (v, fine) => say.db(decibels(gainOf(v)), fine === true ? 2 : 1),
  /** A level (0 to 1 of full scale) in decibels. */
  level: (level, fine) => say.db(decibels(level), fine === true ? 2 : 1),
  db: (db, digits = 1) => {
    const text = Math.abs(db).toFixed(digits);
    return db === -Infinity || db < -60 ? "Off" : `${+text === 0 ? "" : db > 0 ? "+" : "−"}${text} dB`;
  },
  /** A frequency: "60 Hz", "1.2 kHz". */
  hz: (hz) => (hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(hz < 10000 ? 1 : 0)} kHz`),
  /**
   * A filter control (0 to 1, open at 0.5): "Open", "Low pass 1.3 kHz", "High pass 200 Hz". Open only in the
   * very middle, where a filter passes the sound unchanged; a hair off it already filters (a high-pass at 21 Hz).
   */
  filter: (v) => (v === 0.5 ? "Open" : v < 0.5 ? `Low pass ${say.hz(hzAt(v * 2))}` : `High pass ${say.hz(hzAt((v - 0.5) * 2))}`),
  /** A tempo fader (0 to 1, neutral at 0.5, plus or minus `range`): "+2.0 %"; `digits` 2 for fine work: "+2.04 %". */
  tempo: (v, range = TEMPO_RANGE, digits = 1) => say.percent((v - 0.5) * 2 * range, digits),
  percent: (part, digits = 1) => {
    const text = Math.abs(part * 100).toFixed(digits);
    return `${+text === 0 ? "" : part > 0 ? "+" : "−"}${text} %`;
  },
  /** Seconds as minutes and seconds: "1:27". */
  time: (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`,
};

const run = (from, to, step = 1) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const TEMPO = Math.round(TEMPO_RANGE * 100);

/**
 * The scales a continuous control prints (attribute "scale"). of(v) is the real value at a control
 * value from 0 to 1 (it must rise with v). `marks` are the ticks always shown, `between` those that
 * appear in fine mode, `named` the marks that always carry their number (in fine mode every mark
 * does). text(v, fine) says the value; fine gives one more digit. Add one by naming it here.
 */
export const SCALES = {
  plain: { of: (v) => v * 100, marks: run(0, 100, 10), between: run(5, 95, 10), named: [], text: (v) => `${Math.round(v * 100)} %` },
  gain: { of: (v) => decibels(gainOf(v)), marks: [-Infinity, -24, -12, -6, -3, 0, 1, 2, 3], between: [-18, -9, -4.5, -1.5, 0.5, 1.5, 2.5], named: [-12, -6, 0, 3], text: say.gain },
  level: { of: decibels, marks: [-Infinity, -24, -12, -6, -3, 0], between: [-18, -9, -4.5, -1.5], named: [-24, -12, -6, 0], text: say.level },
  tempo: { of: (v) => (v - 0.5) * 2 * TEMPO, marks: run(-TEMPO, TEMPO), between: run(0.5 - TEMPO, TEMPO - 0.5), named: [-8, -4, 0, 4, 8], text: (v, fine) => say.tempo(v, TEMPO_RANGE, fine ? 2 : 1) },
  // A filter's one control, from -1 (low-pass) through the middle (0) to 1 (high-pass): its cutoff rises on
  // both sides of the middle, so the marks are the control's, and the value is said as the cutoff in Hz.
  filter: { of: (v) => (v - 0.5) * 2, marks: [-1, -0.5, 0, 0.5, 1], between: [-0.75, -0.25, 0.25, 0.75], named: [], text: (v) => say.filter(v) },
};

/** Where a real value stands on a control (0 to 1): the inverse of a scale's `of`, found by halving. */
export function placeOf(of, value) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (of(mid) < value) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
