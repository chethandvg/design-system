// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The frame every module stands in, and the stage that owns a rig. The rig itself (what the modules
// are, how sound flows, the state of every control) belongs to the app; index.js lists what the kit
// asks of it.

import { clamp } from "./core.js";
import { clock, frameOf, unwatch, watch } from "./clock.js";
import { esc, keyHTML, named, announce } from "./dom.js";
import { time } from "./light.js";
import { DjRange } from "./range.js";
import { DjButton } from "./keys.js";

/** The rig an element belongs to: the nearest ancestor (or the element itself) that carries one in `rig`. */
export function rigOf(element) {
  for (let node = element; node; node = node.parentElement) if (typeof node.rig?.get === "function" && typeof node.rig.addEventListener === "function") return node.rig;
  return null;
}

let maker = null;
/**
 * How a stage that was given no rig gets one, once for the page: make(stage) returns a new rig;
 * load(stage, rig), if given, is called when the stage's attribute "setup" changes.
 */
export function useRigs(make, load = null) {
  maker = { make, load };
  for (const stage of document.querySelectorAll("dj-stage")) stage.rebind?.(); // modules that stood before there was a maker find their rig now
}

export class DjModule extends HTMLElement {
  static label = "Module";
  static caption = "";
  static ports = "in:left out:right";

  bound = [];
  stages = [];
  #ported = null; // the places of the ports, as last put
  #leaving = 0; // the timer of a module on its way out
  #turning = 0; // seconds its caps still keep step with the light
  #turned = false;

  connectedCallback() {
    this.classList.add("dj-shell", "dj-module");
    if (!this.listening) {
      this.listening = true;
      this.addEventListener("click", (e) => {
        const key = e.target.closest("dj-button");
        if (key && this.state && this.body?.contains(key) && key.closest(".dj-module") === this) this.press(key.getAttribute("name"), key);
      });
    }
    watch(this);
    this.bindRig();
    this.closest("dj-stage")?.lay?.();
  }

  disconnectedCallback() {
    unwatch(this);
    clearTimeout(this.#leaving);
    if (this.built !== undefined) this.unwire();
    this.built = undefined; // back on the page, it is built again
    this.rig?.removeEventListener("change", this);
    this.rig = this.state = null;
  }

  /** The rig changed (a load, a module added or removed, a power switch): find the state again. */
  handleEvent() {
    this.bindRig(true);
  }

  bindRig(later = false) {
    const rig = rigOf(this.parentElement); // from the parent: this element's own `rig` is the one being replaced
    if (rig !== this.rig) {
      this.rig?.removeEventListener("change", this);
      rig?.addEventListener("change", this);
      this.rig = rig;
    }
    const state = rig?.get(this.getAttribute("module")) ?? null;
    const fresh = state !== this.state;
    if (fresh) this.#appear(!!state, later && !state !== !this.state);
    this.state = state;
    if (!state) return;
    const { key } = this;
    if (fresh || key !== this.built) {
      if (this.built !== undefined) this.unwire();
      this.built = key;
      this.render();
    }
    this.dataset.power = state.on ? "on" : "off";
    this.switch.setAttribute("aria-checked", state.on);
    this.body.inert = !state.on; // readable, and out of the tab order
    if (fresh) frameOf(this, 0); // drawn once when built: a module that is off screen shows its values, not empty displays
  }

  /** In the rig or not. A module that arrives while the desk is up grows in; one that leaves shrinks away, then has no box. */
  #appear(here, moving) {
    clearTimeout(this.#leaving);
    this.removeAttribute("data-leave");
    if (here) {
      this.removeAttribute("data-empty");
      if (!moving) return;
      this.toggleAttribute("data-enter", true);
      requestAnimationFrame(() => requestAnimationFrame(() => this.removeAttribute("data-enter")));
    } else if (moving) {
      this.toggleAttribute("data-leave", true);
      if (this.body) this.body.inert = true;
      this.#leaving = setTimeout(() => {
        this.toggleAttribute("data-empty", true);
        this.removeAttribute("data-leave");
      }, time("--dj-slow") * 1000);
    } else this.toggleAttribute("data-empty", true);
  }

  render() {
    const C = this.constructor;
    const { spec, on } = this.state;
    const letter = spec.deck ?? "";
    const pips = letter ? "ABCD".indexOf(letter) + 1 : 0;
    const side = this.getAttribute("side") ?? (letter ? ("AC".includes(letter) ? "left" : "right") : "");
    if (side) this.dataset.side = side;
    else delete this.dataset.side;
    this.label = `${C.label}${letter ? ` ${letter}` : ""}`;
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", this.label);
    const name = esc(this.label);
    const body = this.build();
    const edit = `<span class="dj-m-edit">${keyHTML("<i></i>", { cls: " dj-grip", attrs: ` aria-label="Move ${name}"` })}${keyHTML("Remove", { attrs: ` aria-label="Remove ${name}"` })}</span>`;
    const ports = this.ports.split(" ").filter(Boolean).map((port) => `<i class="dj-port" data-port="${esc(port.split(":")[0])}"></i>`).join("");
    this.innerHTML = `<div class="dj-m-head">${letter ? `<span class="dj-m-letter" aria-hidden="true">${esc(letter)}</span>` : ""}<span class="dj-m-name">${esc(C.label)}${pips ? `<span class="dj-pips" aria-hidden="true">${"<i></i>".repeat(pips)}</span>` : ""}</span>${this.head()}<button type="button" class="dj-power" role="switch" aria-label="${name} power"><span class="dj-power-slot"><b>On</b><b>Off</b><span class="dj-seat"><span class="dj-cap"></span></span></span></button>${edit}</div><div class="dj-m-body">${body}</div>${body.includes("dj-m-caption") ? "" : this.caption}${ports}`;
    [this.body, this.switch] = [".dj-m-body", ".dj-power"].map((s) => this.querySelector(s));
    this.#ported = null;
    this.port();
    this.switch.addEventListener("click", () => {
      const next = !this.state.on;
      this.rig.power(this.state.id, next);
      announce(`${this.label} switched ${next ? "on" : "off"}`);
    });
    const [grip, remove] = this.querySelectorAll(":scope > .dj-m-head > .dj-m-edit > button");
    remove.addEventListener("click", () => {
      announce(`${this.label} removed`);
      this.rig.remove(this.state.id);
    });
    grip.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      this.dispatchEvent(new CustomEvent("dj-move", { bubbles: true, detail: { by } }));
    });
    // its own named parts: a module that stands inside this one (an EQ in a channel) keeps its own
    this.parts = Object.fromEntries(Object.entries(named(this)).filter(([, node]) => node.closest(".dj-module") === this));
    this.bound = [];
    const made = this.wire(this.parts) ?? [this.body];
    this.stages = (Array.isArray(made) ? made.map((els, i) => [String(i), els]) : Object.entries(made)).map(([stage, els]) => ({ name: stage, els: [].concat(els ?? []).filter(Boolean), s: on ? 1 : 0 }));
    for (const stage of this.stages) for (const node of stage.els) node.toggleAttribute("data-flush", !on);
    this.pass = on;
  }

  /** The teaching sentence as HTML, for build() to place under the main display. */
  get caption() {
    const text = this.constructor.caption;
    return text ? `<p class="dj-m-caption">${text}</p>` : "";
  }

  /** Where the ports sit, as "name:edge ...": the attribute ports, else the class's own. */
  get ports() {
    return this.getAttribute("ports") ?? this.constructor.ports;
  }

  get key() {
    return "";
  }

  head() {
    return "";
  }

  build() {
    return "";
  }

  wire() {}

  unwire() {}

  press() {}

  draw() {}

  /** The input port a cable from `input` (the id of a module in the rig, its `i`-th input) plugs into. A module with named inputs says which. */
  inputPort(input, i) {
    return `in.${i + 1}`;
  }

  /**
   * The socket a cable plugs into: "out", "in", or a named one ("in.left"; a name that is not there
   * falls back to its kind). Each call first puts the ports where the desk's CSS says (--ports), or
   * back where the module itself says.
   */
  port(name) {
    const asked = getComputedStyle(this).getPropertyValue("--ports").trim().replace(/^["']|["']$/g, "") || this.ports;
    const sockets = [...this.querySelectorAll(":scope > .dj-port")];
    if (asked !== this.#ported) {
      this.#ported = asked;
      for (const [port, edge = "right"] of asked.split(" ").filter(Boolean).map((pair) => pair.split(":"))) sockets.find((el) => el.dataset.port === port)?.setAttribute("data-edge", edge);
    }
    return name ? sockets.find((el) => el.dataset.port === name) ?? sockets.find((el) => el.dataset.port.split(".")[0] === name.split(".")[0]) ?? null : null;
  }

  /** How much light a stage holds, 0 to 1: by its name, or by its number. */
  gate(stage = 0) {
    return (typeof stage === "number" ? this.stages[Math.min(stage, this.stages.length - 1)] : this.stages.find((one) => one.name === stage))?.s ?? 0;
  }

  /** A knob, a fader, a toggle button or a choice reads and writes one control of the module. */
  bind(control, name, how) {
    const { rig, state } = this;
    const range = control instanceof DjRange;
    const key = control instanceof DjButton;
    if (range && how) control.format = how;
    const show = (value) => {
      control.seen = value;
      if (range) control.set(value, { quiet: true });
      else if (key) control.pressed = !!value;
      else control.value = value;
    };
    show(state.controls[name]);
    if (range) control.sync();
    control.addEventListener(key ? "click" : "input", () => {
      control.seen = key ? control.pressed : control.value;
      rig.set(state.id, name, control.seen);
      if (!range) announce(`${this.label}: ${control.text} ${key ? (control.pressed ? "on" : "off") : control.chosen}`);
    });
    this.bound.push([control, name, show]);
    return control;
  }

  frame(dt) {
    const { state, stages } = this;
    if (!state) return;
    // Standing up: light fills the stages one after the other in signal order and drains out the same
    // way; a stage's caps stand up when light reaches them and sink flush when it has gone. A stage
    // takes a third of --dj-base, so the order is seen. With less motion all stages cross-fade together.
    const still = clock.reduced;
    const pace = time("--dj-base");
    const step = (dt * 3) / pace;
    let pass = state.on;
    let moved = false;
    for (const stage of stages) {
      const arriving = still ? state.on : pass;
      const was = stage.s > 0;
      stage.s = clamp(stage.s + (arriving ? step : -step));
      if (was !== stage.s > 0) {
        moved = true;
        for (const node of stage.els) node.toggleAttribute("data-flush", !(stage.s > 0));
      }
      pass = arriving ? stage.s >= 1 : stage.s > 0;
    }
    this.pass = still ? state.on : pass;
    this.#turning = moved ? pace * 2 : this.#turning - dt;
    if (this.#turning > 0 !== this.#turned) this.toggleAttribute("data-turning", (this.#turned = this.#turning > 0));
    // A control follows its value when something else changed it: Sync, a controller, the same desk on another screen.
    for (const [control, name, show] of this.bound) if (state.controls[name] !== control.seen && !control.grab) show(state.controls[name]);
    this.draw(dt);
  }
}

/** A stage owns a rig; the modules and cables inside it find it with rigOf. */
export class DjStage extends HTMLElement {
  static observedAttributes = ["setup"];
  #rig = null;
  #own = true;
  #laying = false;

  /** Its rig. A stage on the page that was given none asks the maker; one off the page never does (that rig would play on, never stopped). */
  get rig() {
    if (!this.#rig && maker && this.isConnected) this.#rig = this.#hear(maker.make(this));
    return this.#rig;
  }

  /** Gives the stage a rig its maker keeps (and stops); another stage's rig shows the same desk twice. */
  set rig(rig) {
    if (this.#own) this.#rig?.stop?.();
    this.#rig?.removeEventListener("change", this);
    this.#rig = this.#hear(rig);
    this.#own = false;
    this.rebind();
  }

  /** Every module and cable on the stage finds its rig again. */
  rebind() {
    for (const node of this.querySelectorAll("[module], dj-cable")) node.bindRig?.();
    this.lay();
  }

  #hear(rig) {
    rig.addEventListener("change", this);
    return rig;
  }

  handleEvent() {
    this.lay();
  }

  set setup(setup) {
    const { rig } = this;
    if (!rig) throw new Error("dj-stage: no rig to load the setup into (give the stage a rig, or put it on the page after useRigs)");
    rig.load(setup);
  }

  get setup() {
    return this.#rig?.setup;
  }

  /** Lays every cable of the stage again (a moment later, once for many calls); with "cables" it first makes them from the rig. */
  lay() {
    if (this.#laying) return;
    this.#laying = true;
    queueMicrotask(() => {
      this.#laying = false;
      if (!this.isConnected) return; // off the page: nothing to lay, and no rig is asked for
      if (this.hasAttribute("cables") && this.rig) this.#derive();
      for (const cable of this.querySelectorAll("dj-cable")) cable.route?.();
    });
  }

  /** One cable for every input of every module that stands here; an input that does not stand here is followed up the flow. */
  #derive() {
    const { rig } = this;
    const here = (id) => this.querySelector(`[module="${CSS.escape(id)}"]`);
    const want = new Map();
    for (const module of rig.modules.values()) {
      const element = here(module.id);
      if (!element) continue;
      module.inputs.forEach((input, i) => {
        let from = rig.get(input);
        for (let hops = 0; from && !here(from.id) && hops < 32; hops += 1) from = rig.get(from.inputs[0]);
        if (!from) return;
        const port = element.inputPort?.(input, i) ?? `in.${i + 1}`;
        want.set(`${from.id}>${module.id}`, `from="${esc(from.id)}" to="${esc(module.id)}" tap="${esc(input)}" port="${esc(port)}"`);
      });
    }
    for (const cable of this.querySelectorAll("dj-cable[auto]")) if (!want.delete(cable.getAttribute("auto"))) cable.remove();
    for (const [key, ends] of want) this.insertAdjacentHTML("beforeend", `<dj-cable auto="${esc(key)}" ${ends}></dj-cable>`);
  }

  attributeChangedCallback(_name, was, now) {
    if (this.#rig && this.#own && was !== now) maker?.load?.(this, this.#rig);
  }

  connectedCallback() {
    this.lay();
  }

  // A stage moved in the page (appended elsewhere) is back before this microtask runs: its rig plays on.
  // One that has really left stops its own rig and lets it go; back on the page, it asks for a new one.
  disconnectedCallback() {
    queueMicrotask(() => {
      const rig = this.#rig;
      if (this.isConnected || !this.#own || !rig) return;
      rig.removeEventListener("change", this);
      rig.stop?.();
      this.#rig = null;
    });
  }
}
