// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// A stand-in rig and deck: the smallest things the kit's stage, modules, cables, ring and waves can
// show. Only for the gallery and the tests. An app brings its own rig, its kinds and its sound.

import { BAND_NAMES, BEATS_PER_BAR, clamp, follow, gainOf } from "../src/core.js";
import { release } from "../src/clock.js";

const PER = 24; // columns a beat

/** A made-up track: a kick on every beat (low), a clap on two and four (mid), hats between (high), louder in the middle. */
export function track({ bars = 16, bpm = 120, title = "Stand-in track", named = true } = {}) {
  const beats = bars * BEATS_PER_BAR;
  const columns = beats * PER;
  const band = (shape) => Float32Array.from({ length: columns }, (_, i) => clamp(shape(i / PER) * (0.55 + 0.45 * Math.sin((i / columns) * Math.PI))));
  const parts = [["Intro", 0, 0.25], ["Drop", 0.25, 0.75], ["Outro", 0.75, 1]].map(([name, from, to]) => ({ name, from: from * beats, to: to * beats }));
  return {
    title, bpm, bars, beats, columns, key: "A minor",
    ...(named ? { sections: parts } : {}),
    low: band((b) => Math.exp(-(b % 1) * 5)),
    mid: band((b) => (Math.floor(b) % 2 ? Math.exp(-(b % 1) * 6) * 0.9 : 0.12)),
    high: band((b) => Math.exp(-((b + 0.5) % 1) * 9) * 0.7),
  };
}

/** A deck: a track, a place in beats and a speed. step(seconds) moves it and writes its band levels into `bands`. */
export class Deck {
  constructor(t, { playing = true, beat = 0 } = {}) {
    Object.assign(this, { track: t, playing, beat, cue: beat, rate: 1, bands: { low: 0, mid: 0, high: 0 } });
  }

  get bpm() {
    return this.track.bpm * this.rate;
  }

  seek(beat) {
    this.beat = ((beat % this.track.beats) + this.track.beats) % this.track.beats;
  }

  step(seconds) {
    if (this.playing) this.seek(this.beat + (seconds * this.bpm) / 60);
    const i = Math.floor(this.beat * PER) % this.track.columns;
    for (const band of BAND_NAMES) this.bands[band] = this.playing ? this.track[band][i] : this.bands[band] * Math.exp(-seconds * 12);
  }
}

/**
 * A rig of a few modules in the order the sound flows: [{ id, inputs, controls, deck?, through? }].
 * A module with a deck plays it; every other one passes on the sum of its inputs, shaped by its
 * controls low, mid, high and gain (neutral at 0.5) and level (0 to 1). A switched-off module sends
 * nothing, unless it is `through`: then it passes its input on unchanged.
 */
export class Rig extends EventTarget {
  constructor(setup) {
    super();
    this.modules = new Map();
    this.load(setup);
  }

  load(setup) {
    const old = this.modules;
    this.setup = setup;
    this.modules = new Map(setup.map((spec) => {
      const state = old.get(spec.id) ?? { id: spec.id, on: true, controls: { ...spec.controls }, out: {}, lit: { low: 0, mid: 0, high: 0 }, deck: spec.deck ? new Deck(track(spec.track)) : null };
      return [spec.id, Object.assign(state, { spec, inputs: spec.inputs ?? [] })];
    }));
    this.dispatchEvent(new Event("change"));
  }

  get(id) {
    return this.modules.get(id);
  }

  set(id, name, value) {
    const state = this.get(id);
    if (state) state.controls[name] = value;
  }

  power(id, on) {
    const state = this.get(id);
    if (!state) return;
    state.on = !!on;
    this.dispatchEvent(new Event("change"));
  }

  /** Takes a module out; the flow closes around it. */
  remove(id) {
    const gone = this.get(id);
    if (!gone) return;
    this.load(this.setup.filter((spec) => spec.id !== id).map((spec) => ({ ...spec, inputs: (spec.inputs ?? []).flatMap((input) => (input === id ? gone.inputs : [input])) })));
  }

  tap(id) {
    return this.get(id)?.lit;
  }

  flows(id) {
    const state = this.get(id);
    return !!state && (state.on || !!state.spec.through);
  }

  step(seconds) {
    for (const state of this.modules.values()) {
      state.deck?.step(seconds);
      const c = state.controls;
      const pass = !state.on && state.spec.through;
      for (const band of BAND_NAMES) {
        const input = state.deck ? state.deck.bands[band] : state.inputs.reduce((sum, id) => sum + (this.get(id)?.out[band] ?? 0), 0);
        const shaped = pass ? input : state.on ? input * gainOf(c[band] ?? 0.5) * gainOf(c.gain ?? 0.5) * (c.level ?? 1) : 0;
        state.out[band] = clamp(shaped);
        state.lit[band] = follow(state.lit[band], state.out[band], seconds);
      }
    }
  }

  stop() {
    release(this);
  }
}
