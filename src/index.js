// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The design system: the controls every module is built from, the frame every module stands in, and
// the stage that holds a rig. Plain ES modules, custom elements in the light DOM, no build step.
// This file is the one entry point: importing it defines every element. Pages link src/tokens.css
// and src/kit.css; a module file adds its own sheet with style(). This comment is the whole API.
//
// HELPERS (exports; core.js, units.js and route.js need no page and also run in Node)
//   clamp(x, lo, hi)       the one clamp (0 to 1 by default)
//   follow(now, target, seconds, fall, rise)   the one rise-and-fall every level light uses: fast up, slow down (at least 0.4 s)
//   axis(hz), hzAt(f), bandOf(hz), BANDS, BAND_NAMES, BEATS_PER_BAR   where a frequency sits (0 to 1), and the three bands
//   decibels(gain), gainOf(v), levelOf(bands), peakOf(track, band, from, to)
//   lightOf(numbers, f, level, alpha)   the light formula on numbers; light(f, level, alpha) is it with the theme's numbers
//   say.gain|level|db|hz|filter|tempo|percent|time   how a value is said, on the desk and in aria-valuetext
//   SCALES                 the scales in real units: plain (per cent), gain, level (dB), tempo (per cent), filter (the control from
//                          -1 to 1, said as its cutoff); add one, name it in "scale"
//   TEMPO_RANGE            the Tempo fader's range (0.08: 8 % either way)
//   layCable(a, b), strandPath(line, offset)   the way of a cable as plain geometry
//   clock, drive(source), release(source), onFrame(fn)   the frame clock: one loop for the page. drive puts anything with
//                          step(seconds) (a rig) on it; onFrame(fn) calls fn(seconds, clock) after the sources moved. clock.reduced
//                          is true when the person asked for less motion (system or Pause); clock.frozen stops time.
//   watch(el), unwatch(el) calls el.frame(seconds) once a frame, only while el is on screen (modules are watched already). Inside
//                          an ancestor with data-dj-draw="all" (the root, or a frame that clips or scales a desk) it is always
//                          called; set the attribute before the elements are made. A frame() that throws is taken out of the
//                          loop and its element marked data-dj-broken; the rest of the desk plays on.
//   style(url)             adds a stylesheet once: style(new URL("./deck.css", import.meta.url))
//   announce(text)         says one event in the page's one polite status region (never levels or beats)
//   setTheme(name)         "olive" | "putty" | "graphite" | "clay" | "" (follow the system)
//   setRamp(name)          "spectrum" | "blue-yellow" | "one-hue". Whoever changes data-dj-theme, data-dj-ramp or the style of
//                          the root, by these helpers or not, the kit sends "dj-themechange" on the document and every canvas follows.
//   setMotion(reduced)     the Pause motion control: sets clock.reduced and data-dj-motion on the root
//   setControls(name, scope)   "sliders" | "knobs" | "" (sliders, the default on every screen): the skin of every dj-knob inside
//                          `scope` (the root by default; a desk passes itself). It writes data-dj-controls there.
//   setTouch(on, scope)    marks a screen worked with whole hands (the long and the tall form of a desk) with data-dj-touch:
//                          targets of 56 px, large read-outs
//   lit(node, level)       sets --lv on an element of class "dj-lit" (give it --f too), only when it changed. Paint it with
//                          background: var(--lamp) (the unlit lamp shows under no light) or stroke/fill: var(--light)
//   tone(name)             a role token as a colour for canvas: tone("--dj-ink"); read again after a theme change
//   shade(f, level)        the light formula for canvas, kept in sixteen steps of level (level 0: the unlit lamp)
//   time(name)             a motion token in seconds: time("--dj-base"). No raw duration in canvas code.
//   surface(canvas)        keeps a canvas's pixels in step with its box and the screen: { ctx, w, h, k, key }; clear `key` to redraw
//   slot(ctx, x, base, w, unit, lo, mi, hi, mirror, k, on)   one slot of a waveform: three nested pipes, low at the core, high
//                          at the tips. k 0: still to come, an empty pipe in outline. k above 0: sounded, filled with its bands' light.
//   named(host)            { name: element } for every part with a name attribute
//   HOLD                   a long press, in milliseconds
//   rigOf(element), useRigs(make, load)   see THE RIG below
//
// CONTROLS (elements)
//   dj-knob, dj-fader      the one continuous control, a skin over <input type="range">. The whole element is the target: cap,
//                          scale, name and number.
//                          attributes: label, min (0), max (1), step, fine, big, default, value, detent, scale (a name in SCALES),
//                                      knob: bands ("low" | "mid" | "high" | "all": its light), stack (name above, number below);
//                                      fader: flat (it lies down). A fader lies flat wherever its run (.dj-c-body) is wider than
//                                      high, so a module's layout may lay it down: inline-size 100%, block-size var(--dj-target).
//                          properties: value, format(value, fine) -> text (after setting it on a connected control, call sync()),
//                                      set(value, { quiet, snap }), input (the native range), knob: glow(bands, gate) lights it
//                                      from a `lit` reading
//                          events: "input" (bubbles) whenever a hand, a key or set() without `quiet` moves it; after a tap on
//                          the scale, once a double click can no longer come (350 ms), so a double click to the default never
//                          tells the tapped value
//                          Every hand works it: a drag from anywhere on it (it never jumps; it follows the hand one to one from
//                          where the hand landed), a tap on its scale (a tap on the cap itself leaves it where it is), a double
//                          click or a double tap back to the default, the wheel once the pointer has rested on it (Ctrl or Cmd
//                          with the wheel stays the page's zoom), the arrow keys. Where its run lies flat, a finger that first
//                          moves more up or down than sideways scrolls the page and leaves the value.
//                          A dj-knob has two skins, and a module never chooses: a short slider, the default on every screen, or
//                          a knob where the person chose knobs (setControls). Lay it out so both fit: the slider
//                          skin takes the full width of its cell and is about 80 px high. Nobody turns anything round: a finger
//                          that moves on a knob opens a straight track under it (upright, or flat where there is no room; the
//                          value stands above the finger); a tap opens the same track and keeps it, with a plus and a minus key
//                          and a scale to tap, until a tap elsewhere or Escape. The track stays inside the window, and inside
//                          the nearest ancestor with data-dj-bounds (a frame that clips a desk). A long press (touch) that
//                          never moved goes back to the default when it lets go; so do a double click and Delete.
//   dj-ring                the bar clock and the slider for the place in the track, with two Nudge keys (attributes: label, nudge
//                          in beats). properties: deck, turn(seconds, gate, energy) once a frame. A hand works it with a straight
//                          drag sideways, to the right for later (the rim's top follows the hand: one bar is the rim's length).
//                          It seeks the deck itself, and a hand on the wheel holds the music: a mouse from its press, a finger
//                          only once it moves sideways; the drag goes on from where the music is then. A finger that first
//                          moves more up or down than sideways scrolls the page, and the music plays on. The wheel works it
//                          only while it has the focus (a seek is heard).
//   dj-button              attributes: label, toggle, lamp, size ("l" | "xl"), aria (its spoken name), f (a lamp with a hue, 0 to 1),
//                          glyph (the label is a sign such as + or -), arrow ("back" | "forth").
//                          properties: pressed, lamp(level), button (the native button), text (its spoken name). events: "click"
//   dj-choice              one of a few: a row of keys behind one tab stop (a radio group; arrows move and choose).
//                          attributes: label, options ("smooth:Smooth|sharp:Sharp"), value. properties: options = [[value, label], ...],
//                          value, chosen (the label of the choice), text (its name). events: "input" when a person chooses
//   dj-grid                the one grid of toggles: one tab stop, arrow keys, real buttons with aria-pressed.
//                          attributes: label, columns (or --cols from CSS), mode ("pads": a cell travels with the finger, any
//                          number at once; "steps": a cell stays down). properties: cells = [{ name, note, f, label }],
//                          light(i, level), set(i, on), show(states) (steps: once a frame, the row of true and false the rig holds;
//                          every screen on the same rig then agrees), note(i, text) (also spoken), at(node) -> index, columns,
//                          column (steps: the play column, -1 for none).
//                          events: "dj-cell" { index, on, held, bare } (pads: on at the press, off at the lift with the
//                          milliseconds it was held, bare when a screen reader, a switch or the voice pressed it with a
//                          bare click, a press and a lift a frame later; steps: the new state)
//   dj-meter               three band columns with peak marks, a number and the Clip sign (held a second, never flickering).
//                          show(bands, seconds, hot, level, sides): give it a `lit` reading (rig.tap(id) or state.lit), never
//                          `out`; `level` (0 to 1) is the number, from the engine; without it, levelOf(bands).
//                          attribute sides: two columns, the left and the right channel (a master), from `sides` = [left,
//                          right] (each 0 to 1, lit as a band is), each lit in the colour of where the bands' light sits
//                          on the ramp
//   dj-readout             attributes: label, unit, value, big (read from a step away: it grows with the module, and large on a
//                          touch screen). set(text, weight), note(text) (the small text), notice(text) (a calm notice in place of
//                          the label; "" takes it away)
//   dj-wave                attributes: mode ("close": the music passes a fixed mark; "whole": the whole track), plain (whole, no
//                          part names), slider (whole: its place slider is a tab stop; give it where the module has no ring).
//                          properties: deck, draw(gate, energy, { cues, loop }), now(partName). Part names are shown only where
//                          the track carries them (track.sections): a real track's parts are told by their light.
//                          What is to come is unlit; what has sounded is lit. The whole track is a slider for the place: a tap
//                          goes there, a drag scrubs (from where the music is when it starts), arrows move a beat; a finger that
//                          moves up or down scrolls the page.
//   dj-cable               three strands lit from rig.tap(id), dark where no sound can leave (rig.flows). attributes: from, to
//                          (ids of modules in the rig, found on the cable's own stage; or the id of any element there), out, port
//                          (which port at each end: "out" and "in" by default, or a named one such as "in.left"), tap (the
//                          module id whose light it carries; by default the module of `from`), or path (an SVG path in the
//                          cable's own box; form="upright" if it runs downwards). It fills its positioned parent, leaves each
//                          port straight out, turns square and keeps out of its own two modules; it hides while an end has no
//                          box. Leave 28 px between modules for round turns. <dj-stage cables> makes the cables itself.
//   dj-legend              the colour code, 20 Hz to 20 kHz
//   A deck, for dj-ring and dj-wave, is any object with: track { title, beats, bars, columns, low, mid, high (each `columns`
//   values from 0 to 1, spread evenly over the beats), sections? [{ name, from, to }] }, beat, playing, bpm, cue, seek(beat).
//
// THE MODULE FRAME
//   class DjModule         every module element extends it. A whole module:
//       class DjFilter extends DjModule {
//         static label = "Filter";
//         static caption = "Turned down, the high colours go first.";
//         build() { return `<dj-knob name="filter" label="Filter" bands="all" detent></dj-knob>${this.caption}`; }
//         wire(p) { this.bind(p.filter, "filter", say.filter); }
//         draw() { this.parts.filter.glow(this.state.lit, this.gate()); }
//       }
//       customElements.define("dj-filter", DjFilter);
//     <dj-filter module="filter:A" [ports="in:top out:bottom"] [side="left|right"] [fill] [without="..."]>
//     static label         its name; a module of a deck gets the giant letter and the pips from state.spec.deck, and data-side
//                          ("left" for decks A and C, "right" for B and D; the attribute side says otherwise) for mirrored layouts
//     static caption       the teaching sentence, shown only inside an ancestor with data-dj-learn
//     static ports         "in:left out:right" by default: name:edge. A name may have a part after a dot ("in.left:left
//                          in.right:right"). The desk may move ports from CSS, by container query: --ports: "in:top out:bottom"
//                          on the module; --port moves them along the edge. port(name) is the socket (read when a cable is laid).
//     inputPort(input, i)  the port a cable from the module's i-th input plugs into ("in.1" ...); a module with named inputs
//                          (a crossfader's left and right) says which
//     this.rig, this.state the rig (rigOf) and rig.get(id); bound again on the rig's "change" event. No state: the element has
//                          no box (it grows in and shrinks away when the rig changes while the desk is up; a desk may set
//                          --grow-from on it, a transform origin, to say which neighbour it grows out of).
//     this.parts           { name: element } of the module's own named parts, after each build. this.body is the body element,
//                          this.label the spoken name ("Deck A").
//     get key()            what besides the state decides the build (a deck: its form); a new key builds the module again
//     head()               HTML for the header, after the name          build()   HTML of the body; put ${this.caption} under the
//                          main display (left out, it stands under the body)
//     wire(parts)          called after each build with the named parts: set properties, bind controls, add listeners TO PARTS
//                          (the module itself outlives a build). Return the stages for "standing up", in signal order, as
//                          { name: elements } (or a list): three stages make the brief's 180 ms. Default: the body.
//     unwire()             called before the module is built again and when it leaves the page: stop timers, observers and
//                          listeners on the document
//     bind(control, name, how)   a knob, fader, toggle button or dj-choice reads and writes state.controls[name] through rig.set,
//                          follows it when anything else changes it, and says its value with `how` (say.gain, say.level ...)
//     press(name, key)     a dj-button in the body was pressed. A module may stand inside another (build() writes its tag):
//                          each keeps its own parts and presses.
//     draw(seconds)        once a frame while on screen and in the rig (and once when built). gate(stage) is how much light a
//                          stage holds (0 to 1; by name or number): multiply that stage's lights by it.
//     data-power="on|off"  set by the frame from state.on; off puts the body out of the tab order (inert)
//     fill, without        attributes a desk sets: "fill" where it gives the module a cell of a set height (the module fills it,
//                          and its sheet may then ask for its height too: @container dj-module (max-height: ...));
//                          without="wave ..." names optional parts the desk takes away (a module's sheet honours the names it knows)
//     edit mode            inside an ancestor with data-dj-edit the header shows a grip and a Remove key. Remove takes the module
//                          out of the rig; arrow keys on the grip send "dj-move" { by: -1 | 1 } for the desk to act on.
//     Keep your own state in private fields (#x) or under names of your own: an element already has part, title, hidden, role,
//     slot, translate, dir, lang and more, and the frame uses rig, state, parts, body, switch, label, ports, built, bound, stages,
//     pass, listening, key, caption, port, inputPort, gate, bind, frame, render, bindRig and handleEvent.
//   dj-stage               holds a rig: stage.rig = rig (the app keeps it and stops it), or, with useRigs(make, load) once for the
//                          page, a stage that was given none asks make(stage) for one and stops it when it leaves the page (moved
//                          in the page in one step, it keeps it playing; back on the page later, it asks make(stage) again);
//                          off the page it never asks, so there stage.rig is null and stage.setup undefined unless it was given
//                          a rig. load(stage, rig) is called when its attribute "setup" changes. Give it another stage's rig
//                          (stage.rig = other.rig) to show the same desk twice. stage.setup = a setup calls rig.load (with no rig
//                          to load into, it throws). Attribute
//                          cables: it keeps one dj-cable for every input of every module that stands on it (through modules that
//                          do not), also after the rig changes. lay() lays all its cables again; rebind() lets every module and
//                          cable on it find its rig again (useRigs does this for every stage).
//
// THE RIG (the app's: the kit only asks this of it)
//   get(id) -> state { id, spec { deck? }, on, controls, lit { low, mid, high }, inputs [ids] }, set(id, name, value),
//   power(id, on), remove(id), tap(id) -> { low, mid, high }, flows(id) -> whether sound can leave the module, modules (a Map of
//   states), load(setup), setup, stop() (optional), and the EventTarget methods: it sends "change" after a load, an insert, a
//   remove and a power switch. Whoever makes a rig moves it once a frame (drive(rig), or its sound engine).

import { DjCable } from "./cable.js";
import { DjLegend, DjMeter, DjReadout, DjWave } from "./displays.js";
import { DjModule, DjStage } from "./frame.js";
import { DjButton, DjChoice, DjGrid } from "./keys.js";
import { DjFader, DjKnob, DjPlace, DjRing } from "./range.js";

export * from "./core.js";
export * from "./units.js";
export { EDGES, STUB, layCable, strandPath } from "./route.js";
export { clock, drive, onFrame, release, unwatch, watch } from "./clock.js";
export { announce, named, style } from "./dom.js";
export { light, lightTokens, lit, shade, slot, surface, time, tone } from "./light.js";
export { setControls, setMotion, setRamp, setTheme, setTouch } from "./theme.js";
export { DjModule, DjStage, rigOf, useRigs } from "./frame.js";
export { HOLD, DjFader, DjKnob, DjPlace, DjRange, DjRing } from "./range.js";
export { DjButton, DjChoice, DjGrid } from "./keys.js";
export { DjLegend, DjMeter, DjReadout, DjWave } from "./displays.js";
export { DjCable } from "./cable.js";

// A part that others are built from is defined before them: a wave holds a place, a ring holds buttons.
for (const [name, element] of Object.entries({
  "dj-stage": DjStage, "dj-button": DjButton, "dj-choice": DjChoice, "dj-knob": DjKnob, "dj-fader": DjFader, "dj-place": DjPlace, "dj-ring": DjRing,
  "dj-grid": DjGrid, "dj-meter": DjMeter, "dj-readout": DjReadout, "dj-wave": DjWave, "dj-legend": DjLegend, "dj-cable": DjCable,
})) if (!customElements.get(name)) customElements.define(name, element);
