// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The cable: three light pipes, low, mid and high, from one port to another, each lit by what its
// module sends. Its way is plain geometry (route.js).

import { BANDS, BAND_NAMES, clamp } from "./core.js";
import { clock, unwatch, watch } from "./clock.js";
import { lit, time } from "./light.js";
import { EDGES, layCable, strandPath } from "./route.js";
import { rigOf } from "./frame.js";

const BAND_F = BAND_NAMES.map((band) => BANDS[band].f);

export class DjCable extends HTMLElement {
  connectedCallback() {
    if (!this.sets) {
      this.innerHTML = `<svg aria-hidden="true">${BAND_F.map((f) => `<path class="dj-sleeve"/><path class="dj-strand"/><path class="dj-strand-lit dj-lit" pathLength="1" style="--f:${f.toFixed(3)}"/>`).join("")}</svg>`;
      const paths = [...this.querySelectorAll("path")];
      this.sets = [0, 1, 2].map((i) => paths.slice(i * 3, i * 3 + 3));
      this.sizes = new ResizeObserver(() => this.route());
    }
    this.bindRig();
    this.sizes.observe(this.parentElement);
    watch(this);
  }

  disconnectedCallback() {
    this.sizes.disconnect();
    this.ends = null;
    unwatch(this);
  }

  bindRig() {
    this.rig = rigOf(this.parentElement);
    this.laid = false;
  }

  /** One end: a module of this stage by its id in the rig, or any element of the stage by its id. */
  #end(name) {
    const stage = this.closest("dj-stage") ?? this.parentElement;
    return name ? stage.querySelector(`[module="${CSS.escape(name)}"]`) ?? stage.querySelector(`#${CSS.escape(name)}`) : null;
  }

  /** Light pipes do not sag: they run straight and turn in quarter circles, side by side, low below (on the left where they run down). */
  route() {
    const given = this.getAttribute("path");
    const gap = 7;
    const [from, to] = ["from", "to"].map((end) => this.#end(this.getAttribute(end)));
    this.source = from;
    this.laid = true;
    if (given) {
      const upright = this.getAttribute("form") === "upright";
      this.sets.forEach((set, i) => {
        for (const path of set) {
          path.setAttribute("d", given);
          path.setAttribute("transform", upright ? `translate(${(i - 1) * gap} 0)` : `translate(0 ${(1 - i) * gap})`);
        }
      });
      return;
    }
    const seen = `${this.getAttribute("from")}|${this.getAttribute("to")}`;
    if (from && to && this.ends !== seen) {
      this.ends = seen;
      this.sizes.observe(from);
      this.sizes.observe(to);
    }
    const home = this.parentElement.getBoundingClientRect();
    const k = home.width / this.parentElement.offsetWidth || 1;
    const rect = (node) => {
      const r = node.getBoundingClientRect();
      return { l: (r.left - home.left) / k, t: (r.top - home.top) / k, r: (r.right - home.left) / k, b: (r.bottom - home.top) / k, there: r.width > 0 || r.height > 0 };
    };
    const [A, B] = [from && rect(from), to && rect(to)];
    const gone = !A?.there || !B?.there; // an end that is not on the desk: no cable
    if (gone !== this.hidden) this.hidden = gone;
    if (gone) return;
    const end = (node, own, other, name) => {
      const socket = node.port?.(name);
      const at = socket ? rect(socket) : own;
      const [dx, dy] = [(other.l + other.r - own.l - own.r) / 2, (other.t + other.b - own.t - own.b) / 2];
      const [nx, ny] = EDGES[socket?.dataset.edge ?? node.dataset.edge] ?? EDGES[Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top"];
      return { x: nx ? (nx > 0 ? at.r : at.l) : (at.l + at.r) / 2, y: ny ? (ny > 0 ? at.b : at.t) : (at.t + at.b) / 2, nx, ny, box: own };
    };
    const line = layCable(end(from, A, B, this.getAttribute("out") ?? "out"), end(to, B, A, this.getAttribute("port") ?? "in"));
    // low is below on the first sideways run (on the left of a cable that only runs down or up)
    const sideways = line.findIndex((point, i) => i && Math.abs(point[0] - line[i - 1][0]) > 0.5);
    const side = sideways > 0 ? Math.sign(line[sideways][0] - line[sideways - 1][0]) : line[1]?.[1] < line[0][1] ? -1 : 1;
    this.sets.forEach((set, i) => {
      const d = strandPath(line, (1 - i) * gap * side);
      for (const path of set) {
        path.setAttribute("d", d);
        path.removeAttribute("transform");
      }
    });
  }

  frame(dt) {
    if (!this.laid) this.route();
    const id = this.getAttribute("tap") ?? this.source?.getAttribute("module");
    const tap = this.rig?.tap(id);
    if (!tap || this.hidden) return;
    // The light has a front. A module that wakes stands up first, then its light runs out along the
    // cable; one that is switched off goes dark first, then the cable drains towards the far end.
    // After a module that is off but passes sound on (an EQ, a filter), the cable stays lit.
    const want = this.rig.flows(id);
    const still = clock.reduced;
    const pace = time("--dj-base");
    this.fill ??= want ? 1 : 0;
    if (want !== this.want) {
      this.want = want;
      this.wait = pace;
    }
    if ((this.wait -= dt) <= 0) this.fill = clamp(this.fill + ((want ? dt : -dt) / pace) * 0.5);
    const a = still || want ? 0 : 1 - this.fill;
    const b = still || !want ? 1 : this.fill;
    const span = `${a.toFixed(3)}|${b.toFixed(3)}`;
    if (span !== this.span) {
      this.span = span;
      for (const [, , lamp] of this.sets) {
        lamp.style.strokeDasharray = `${(b - a).toFixed(3)} 2`;
        lamp.style.strokeDashoffset = (-a).toFixed(3);
      }
    }
    this.sets.forEach(([, , lamp], i) => lit(lamp, this.fill > 0 ? tap[BAND_NAMES[i]] * (still ? this.fill : 1) : 0));
  }
}
