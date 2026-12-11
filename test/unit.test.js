// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The parts that need no page, in Node: the helpers, the units and scales, and the way of a cable.

import assert from "node:assert/strict";
import { test } from "node:test";
import { BANDS, axis, bandOf, clamp, decibels, follow, gainOf, hzAt, levelOf, lightOf, peakOf } from "../src/core.js";
import { EDGES, layCable, strandPath } from "../src/route.js";
import { SCALES, placeOf, say } from "../src/units.js";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test("clamp is 0 to 1 unless told otherwise", () => {
  assert.equal(clamp(-1), 0);
  assert.equal(clamp(2), 1);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, -2, 2), -2);
});

test("follow rises fast and never falls faster than 0.4 s", () => {
  // after one rise time (30 ms) a light has made 1 - 1/e of its way up
  near(follow(0, 1, 0.03), 1 - Math.exp(-1), 1e-12);
  // a fall asked to be faster than 0.4 s still takes 0.4 s
  near(follow(1, 0, 0.4, 0.1), Math.exp(-1), 1e-12);
  near(follow(1, 0, 1, 1), Math.exp(-1), 1e-12);
});

test("the frequency axis: 20 Hz is 0, 20 kHz is 1, and hzAt undoes axis", () => {
  near(axis(20), 0);
  near(axis(20000), 1);
  for (const hz of [31.5, 250, 1000, 2500, 12000]) near(hzAt(axis(hz)), hz, 1e-9 * hz);
  assert.deepEqual([bandOf(100), bandOf(250), bandOf(2499), bandOf(2500)], ["low", "mid", "mid", "high"]);
  assert.ok(BANDS.low.f < BANDS.mid.f && BANDS.mid.f < BANDS.high.f);
});

test("a gain control: 0.5 leaves the sound as it is, 1 is exactly +3 dB, 0 is silence", () => {
  assert.equal(gainOf(0.5), 1);
  near(decibels(gainOf(1)), 3, 1e-12);
  assert.equal(decibels(gainOf(0)), -Infinity);
  assert.equal(levelOf({ low: 1, mid: 1, high: 1 }), 1);
});

test("peakOf takes the highest value between two columns, inside the track", () => {
  const t = { columns: 6, low: Float32Array.from([0.1, 0.5, 0.2, 0.9, 0.3, 0.4]) };
  assert.equal(peakOf(t, "low", 0, 3), 0.5);
  near(peakOf(t, "low", 2.5, 4), 0.9, 1e-6);
  near(peakOf(t, "low", -3, 99), 0.9, 1e-6);
});

test("the light formula: no level is the rest lightness with no colour; a full light has the theme's lightness and chroma", () => {
  const t = { restL: 0.26, fullL: 0.8, chroma: 0.145, hueLo: 28, hueHi: 305, tilt: 0 };
  assert.equal(lightOf(t, 0.5, 0), "oklch(0.260 0.000 166.5 / 1)");
  assert.equal(lightOf(t, 0, 1), "oklch(0.800 0.145 28.0 / 1)");
  assert.equal(lightOf(t, 1, 1), "oklch(0.800 0.145 305.0 / 1)");
  assert.equal(lightOf({ ...t, tilt: 0.18 }, 1, 1), "oklch(0.890 0.145 305.0 / 1)");
});

test("values are said in real units", () => {
  assert.equal(say.gain(0.5), "0.0 dB");
  assert.equal(say.gain(1), "+3.0 dB");
  assert.equal(say.gain(0), "Off");
  assert.equal(say.gain(0.25, true), "−6.02 dB");
  assert.equal(say.hz(60), "60 Hz");
  assert.equal(say.hz(1250), "1.3 kHz");
  assert.equal(say.filter(0.5), "Open");
  // only the very middle is open: a hair off it already filters, and is said so
  assert.equal(say.filter(0.5025), "High pass 21 Hz");
  assert.equal(say.filter(0.4975), "Low pass 19 kHz");
  assert.equal(SCALES.filter.text(0.25), "Low pass 632 Hz");
  assert.equal(SCALES.filter.of(0.5), 0);
  assert.equal(say.tempo(1), "+8.0 %");
  assert.equal(say.tempo(0.5 + 0.02 / 0.16, undefined, 2), "+2.00 %");
  assert.equal(say.time(87), "1:27");
});

test("every scale rises with its control, and placeOf finds where a value stands", () => {
  for (const [name, scale] of Object.entries(SCALES)) {
    let last = -Infinity;
    for (let v = 0; v <= 1; v += 0.01) {
      const real = scale.of(v);
      assert.ok(real >= last, `${name} falls at ${v}`);
      last = real;
    }
    for (const mark of scale.marks.filter(Number.isFinite)) near(scale.of(placeOf(scale.of, mark)), mark, 1e-4 * Math.max(1, Math.abs(mark)));
  }
  near(placeOf(SCALES.gain.of, 0), 0.5, 1e-6);
});

// --- the way of a cable -----------------------------------------------------------------------

let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const portOn = (box, edge, t) => {
  const [nx, ny] = EDGES[edge];
  return { x: nx ? (nx > 0 ? box.r : box.l) : box.l + t * (box.r - box.l), y: ny ? (ny > 0 ? box.b : box.t) : box.t + t * (box.b - box.t), nx, ny, box };
};
const through = (box, [x0, y0], [x1, y1]) => {
  for (let k = 1; k < 40; k += 1) {
    const [x, y] = [x0 + ((x1 - x0) * k) / 40, y0 + ((y1 - y0) * k) / 40];
    if (x > box.l + 0.5 && x < box.r - 0.5 && y > box.t + 0.5 && y < box.b - 0.5) return true;
  }
  return false;
};

test("a cable runs square, leaves each port straight out, and never runs through its own two modules (15,000 random desks)", () => {
  const edges = Object.keys(EDGES);
  let cases = 0;
  const faults = [];
  for (let i = 0; i < 20000; i += 1) {
    const A = { l: 0, t: 0, r: 100 + rnd() * 200, b: 100 + rnd() * 200 };
    const [w, h, x, y] = [100 + rnd() * 200, 100 + rnd() * 200, (rnd() - 0.5) * 900, (rnd() - 0.5) * 900];
    const B = { l: x, t: y, r: x + w, b: y + h };
    if (B.l < A.r + 30 && B.r > A.l - 30 && B.t < A.b + 30 && B.b > A.t - 30) continue; // the brief's gutter of 28 px between modules
    cases += 1;
    const [a, b] = [portOn(A, edges[Math.floor(rnd() * 4)], rnd()), portOn(B, edges[Math.floor(rnd() * 4)], rnd())];
    const line = layCable(a, b);
    const out = (p, q, port) => Math.sign(q[0] - p[0]) === port.nx && Math.sign(q[1] - p[1]) === port.ny;
    if (!out(line[0], line[1], a) || !out(line.at(-1), line.at(-2), b)) faults.push(["not straight out", A, B, line]);
    for (let j = 1; j < line.length; j += 1) {
      const [p, q] = [line[j - 1], line[j]];
      if (Math.abs(p[0] - q[0]) > 0.01 && Math.abs(p[1] - q[1]) > 0.01) faults.push(["not square", A, B, line]);
      if (through(A, p, q) || through(B, p, q)) faults.push(["through a module", A, B, line]);
    }
  }
  assert.ok(cases > 10000, `only ${cases} desks`);
  assert.deepEqual(faults.slice(0, 3), []);
});

test("a strand is the middle line moved sideways, with round corners", () => {
  const line = [[0, 0], [100, 0], [100, 100]];
  assert.equal(strandPath(line, 0), "M0.0 0.0L86.0 0.0A14.0 14.0 0 0 1 100.0 14.0L100.0 100.0");
  // the inner strand of a right turn turns tighter
  assert.match(strandPath(line, 7), /A7\.0 7\.0/);
  assert.match(strandPath(line, -7), /A21\.0 21\.0/);
});
