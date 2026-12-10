// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Checks that run inside a page (the tests import this module with page.evaluate). Each returns
// plain data: the tests decide what passes.

const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

/** A CSS colour as the sRGB a screen shows: [r, g, b] from 0 to 255. */
export function rgb(color) {
  paint.clearRect(0, 0, 1, 1);
  paint.fillStyle = "#000";
  paint.fillStyle = color;
  paint.fillRect(0, 0, 1, 1);
  return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

const linear = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** The WCAG contrast ratio of two colours. */
export function contrast(a, b) {
  const [x, y] = [luminance(rgb(a)), luminance(rgb(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** A colour the page computes: a role token, or a light of the formula at frequency f and level lv. */
function computed(css) {
  const probe = document.createElement("i");
  probe.className = "dj-lit";
  probe.style.cssText = `position:absolute;${css}`;
  document.body.append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}
const token = (name) => computed(`background:var(${name})`);
const lightAt = (f) => computed(`--f:${f};--lv:1;background:var(--light)`);

/**
 * The contrast the brief promises, in the theme and ramp the page wears now: text 4.5 : 1, marks and
 * lights 3 : 1. Returns [{ pair, ratio, need }].
 */
export function themeContrast() {
  const t = Object.fromEntries(["--dj-ink", "--dj-ink-2", "--dj-ink-3", "--dj-body", "--dj-well", "--dj-raise", "--dj-pipe", "--dj-white", "--dj-focus", "--dj-focus-2"].map((n) => [n, token(n)]));
  const rows = [
    ["ink on body", t["--dj-ink"], t["--dj-body"], 4.5],
    ["ink on well", t["--dj-ink"], t["--dj-well"], 4.5],
    ["ink on cap", t["--dj-ink"], t["--dj-raise"], 4.5],
    ["ink-2 on body", t["--dj-ink-2"], t["--dj-body"], 4.5],
    ["ink-2 on well", t["--dj-ink-2"], t["--dj-well"], 4.5],
    ["scale marks (ink-3) on body", t["--dj-ink-3"], t["--dj-body"], 3],
    ["scale marks (ink-3) on well", t["--dj-ink-3"], t["--dj-well"], 3],
    ["unlit pipe on well", t["--dj-pipe"], t["--dj-well"], 3],
    ["danger light on well", t["--dj-white"], t["--dj-well"], 3],
    ["focus ring, its two tones", t["--dj-focus"], t["--dj-focus-2"], 3],
  ];
  for (let i = 0; i <= 10; i += 1) rows.push([`full light at f=${i / 10} on well`, lightAt(i / 10), t["--dj-well"], 3]);
  return rows.map(([pair, a, b, need]) => ({ pair, ratio: +contrast(a, b).toFixed(2), need }));
}

/** How far each laid cable's middle strand ends from the sockets it should plug into, in pixels (the largest). */
export function cableEnds() {
  let worst = 0;
  const seen = [];
  for (const cable of document.querySelectorAll("dj-cable")) {
    if (cable.hidden || cable.hasAttribute("path") || !cable.sets) continue;
    const d = cable.sets[1][0].getAttribute("d");
    const nums = d?.match(/-?\d+(\.\d+)?/g)?.map(Number);
    if (!nums || nums.length < 4) continue;
    const home = cable.parentElement.getBoundingClientRect();
    const k = home.width / cable.parentElement.offsetWidth || 1;
    const [x0, y0, x1, y1] = [nums[0], nums[1], nums.at(-2), nums.at(-1)].map((v, i) => v * k + (i % 2 ? home.top : home.left));
    const socket = (end, name) => {
      const node = cable.closest("dj-stage")?.querySelector(`[module="${CSS.escape(end)}"]`) ?? document.getElementById(end);
      const s = node?.port?.(name) ?? node;
      const r = s.getBoundingClientRect();
      const edge = s.dataset?.edge;
      return [edge === "left" ? r.left : edge === "right" ? r.right : (r.left + r.right) / 2, edge === "top" ? r.top : edge === "bottom" ? r.bottom : (r.top + r.bottom) / 2, !!s.dataset?.edge];
    };
    const [ax, ay, a] = socket(cable.getAttribute("from"), cable.getAttribute("out") ?? "out");
    const [bx, by, b] = socket(cable.getAttribute("to"), cable.getAttribute("port") ?? "in");
    const miss = Math.max(a ? Math.hypot(ax - x0, ay - y0) : 0, b ? Math.hypot(bx - x1, by - y1) : 0);
    seen.push(`${cable.getAttribute("from")}>${cable.getAttribute("to")}:${miss.toFixed(1)}`);
    worst = Math.max(worst, miss);
  }
  return { worst: +worst.toFixed(1), seen };
}

/** Text smaller than 11 px that is on screen (elements and their ::before and ::after). */
export function smallText() {
  const small = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!el.getClientRects().length) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && parseFloat(getComputedStyle(el).fontSize) < 10.95) small.push(el.className || el.localName);
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (s.content.startsWith("attr(") || /^"[^"]+"$/.test(s.content)) if (s.display !== "none" && parseFloat(s.fontSize) < 10.95) small.push(`${el.localName}${pseudo}`);
    }
  }
  return [...new Set(small)];
}

/** Whatever a hand works whose smaller side is under `min` px (on screen only): buttons and the runs of the continuous controls. */
export function smallTargets(min) {
  const out = [];
  for (const el of document.querySelectorAll("button:not(.dj-native), dj-knob, dj-fader, dj-ring > .dj-c-body, dj-place")) {
    if (!el.getClientRects().length || el.closest("[hidden], [inert]")) continue;
    const r = el.getBoundingClientRect();
    if (Math.min(r.width, r.height) < min - 0.5) out.push(`${el.localName}.${el.className}:${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return out;
}

/** Whether the page scrolls sideways. */
export const overflowX = () => document.documentElement.scrollWidth > document.documentElement.clientWidth;
