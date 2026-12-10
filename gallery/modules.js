// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Four small modules for the gallery, written the way a module author writes one: a deck, a
// channel, pads and steps. They show the kit; the app's own modules are built the same way.

import { BAND_NAMES, DjModule, TEMPO_RANGE, announce, axis, follow, say } from "../src/index.js";

const EQ = [["high", "High"], ["mid", "Mid"], ["low", "Low"]];

customElements.define("ds-deck", class extends DjModule {
  static label = "Deck";
  static caption = "One mark is one beat. What has played is lit; what is to come is not.";
  static ports = "out:right";

  head() {
    return '<div class="g-info"><dj-readout name="left" label="Time left" big></dj-readout><dj-readout name="bpm" label="Tempo" unit="BPM"></dj-readout></div>';
  }

  build() {
    return `<div class="g-deck"><dj-wave name="wave" mode="close"></dj-wave>${this.caption}<dj-wave name="over" mode="whole"></dj-wave>
      <div class="g-row"><div class="g-keys"><dj-button name="play" label="Play" size="xl" toggle lamp></dj-button><dj-button name="cue" label="Cue" size="l" lamp></dj-button></div>
      <dj-ring name="place" label="Place"></dj-ring><dj-fader name="tempo" label="Tempo" scale="tempo" step="0.0125" fine="0.00125" big="0.0625" default="0.5" detent></dj-fader></div></div>`;
  }

  wire(p) {
    const { deck } = this.state;
    for (const part of [p.wave, p.over, p.place]) part.deck = deck;
    this.bind(p.tempo, "tempo");
    this.energy = deck.playing ? 1 : 0;
    return { displays: [p.wave, p.over, p.tempo], keys: [p.play, p.cue], ring: p.place };
  }

  press(name, key) {
    const { deck } = this.state;
    if (name === "play") {
      deck.playing = key.pressed;
      announce(`${this.label} ${deck.playing ? "playing" : "paused"}`);
    } else if (name === "cue") deck.seek(deck.cue);
  }

  draw(dt) {
    const { state, parts: p } = this;
    const { deck } = state;
    deck.rate = 1 + (state.controls.tempo - 0.5) * 2 * TEMPO_RANGE;
    this.energy = follow(this.energy, deck.playing && state.on ? 1 : 0, dt, 0.4, 0.11);
    const light = this.gate("displays");
    p.wave.draw(light, this.energy);
    p.over.draw(light, this.energy);
    p.over.now(deck.track.sections?.find((part) => deck.beat < part.to)?.name);
    p.place.turn(dt, this.gate("ring"), this.energy);
    p.left.set(`−${say.time(((deck.track.beats - deck.beat) * 60) / deck.bpm)}`);
    p.bpm.set(deck.bpm.toFixed(1));
    if (p.play.pressed !== deck.playing) p.play.pressed = deck.playing;
  }
});

customElements.define("ds-channel", class extends DjModule {
  static label = "Channel";
  static caption = "The light of each control shows the sound after it.";

  build() {
    const eq = EQ.map(([band, name]) => `<dj-knob name="${band}" label="${name}" bands="${band}" scale="gain" detent></dj-knob>`).join("");
    return `<div class="g-channel"><dj-knob name="gain" label="Gain" bands="all" scale="gain" detent></dj-knob>${eq}${this.caption}
      <div class="g-out"><dj-fader name="level" label="Level" scale="level" default="0.8"></dj-fader><dj-meter name="meter"></dj-meter></div>
      <dj-choice name="curve" label="Curve" options="smooth:Smooth|sharp:Sharp"></dj-choice></div>`;
  }

  wire(p) {
    for (const name of ["gain", "high", "mid", "low", "level"]) this.bind(p[name], name, name === "level" ? say.level : say.gain);
    this.bind(p.curve, "curve");
    return { gain: p.gain, eq: [p.high, p.mid, p.low], out: [p.level, p.curve] };
  }

  draw(dt) {
    const { state, parts: p, rig } = this;
    p.gain.glow(rig.tap(state.inputs[0]) ?? state.lit, this.gate("gain"));
    for (const [band] of EQ) p[band].glow(state.lit, this.gate("eq"));
    p.meter.show(state.lit, dt, BAND_NAMES.some((band) => state.out[band] >= 1));
  }
});

const PADS = [["Kick", 60], ["Snare", 220], ["Clap", 1400], ["Hat", 8000], ["Tom", 110], ["Rim", 900], ["Shaker", 5200], ["Bell", 2600]];

customElements.define("ds-pads", class extends DjModule {
  static label = "Pads";
  static ports = "";
  #levels = PADS.map(() => 0);

  build() {
    return '<div class="g-pads"><dj-grid name="pads" label="Pads" columns="4"></dj-grid><dj-choice name="mode" label="Mode" options="samples:Samples|cues:Cues|roll:Loop roll"></dj-choice></div>';
  }

  wire(p) {
    p.pads.cells = PADS.map(([name, hz]) => ({ name, note: say.hz(hz), f: axis(hz) }));
    p.pads.addEventListener("dj-cell", (e) => e.detail.on && (this.#levels[e.detail.index] = 1));
    this.bind(p.mode, "mode");
  }

  draw(dt) {
    this.#levels = this.#levels.map((level, i) => {
      this.parts.pads.light(i, level * this.gate());
      return level * Math.exp(-dt / 0.35);
    });
  }
});

customElements.define("ds-steps", class extends DjModule {
  static label = "Steps";
  static ports = "";
  #t = 0;

  build() {
    return '<dj-grid name="steps" label="Kick, steps 1 to 8" mode="steps"></dj-grid>';
  }

  wire(p) {
    this.state.controls.steps ??= [true, false, false, false, true, false, false, false];
    p.steps.cells = this.state.controls.steps.map((_, i) => ({ name: String(i + 1), f: axis(60), label: `Kick, step ${i + 1}` }));
    p.steps.addEventListener("dj-cell", (e) => (this.state.controls.steps[e.detail.index] = e.detail.on));
  }

  draw(dt) {
    const { state, parts: p } = this;
    this.#t += dt;
    const step = Math.floor(this.#t * 4) % 8; // 120 beats a minute, two steps a beat
    p.steps.show(state.controls.steps);
    p.steps.column = p.steps.columns === 8 ? step : -1; // folded in two on a narrow screen: no play column
    for (let i = 0; i < 8; i += 1) p.steps.light(i, i === step && state.controls.steps[i] ? this.gate() : 0);
  }
});
