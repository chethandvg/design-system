// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Small page helpers the elements share: markup of a key, names, the status region, style sheets.

let ids = 0;
export const uid = () => `dj-${(ids += 1)}`;
/** Text made safe for markup and attribute values. */
export const esc = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** { name: element } for every part with a name attribute. */
export const named = (host) => Object.fromEntries([...host.querySelectorAll("[name]")].map((node) => [node.getAttribute("name"), node]));

/** Keeps a pointer with the part it pressed. A pointer that is gone already (or a made-up one) is no reason to fail. */
export function capture(node, e) {
  try {
    node.setPointerCapture(e.pointerId);
  } catch {
    // the press still counts; only the moves outside the part are lost
  }
}

/** A cap on its seat: every touched part is a cap that stands proud of its seat. */
export const CAP = '<span class="dj-seat"><span class="dj-cap"><i class="dj-notch"></i></span></span>';

/** The markup of a key: a cap on its seat, with a lamp (a light pipe; `f` gives it a hue) if asked. `face` is markup. */
export function keyHTML(face, { cls = "", attrs = "", lamp = false, f = null } = {}) {
  const pipe = lamp ? `<i class="dj-pipe dj-lit${f == null ? '"' : ` dj-hue" style="--f:${(+f).toFixed(3)}"`}></i>` : "";
  return `<button type="button" class="dj-seat dj-key${cls}"${attrs}><span class="dj-cap">${pipe}${face}</span></button>`;
}

const sheets = new Set();
/** Adds a stylesheet once: style(new URL("./my-module.css", import.meta.url)). */
export function style(url) {
  const href = String(url);
  if (sheets.has(href)) return;
  sheets.add(href);
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href }));
}

// The page's one polite status region: there, and empty, from the start, so that its first message
// is spoken too. A message is written a moment after the region was cleared, so the same words
// twice are spoken twice; what is said in the same moment is said together.
const region = Object.assign(document.createElement("p"), { className: "dj-sr" });
region.setAttribute("role", "status");
(document.body ?? document.documentElement).append(region);
const saying = [];
/** Says one event in the page's one polite status region (never levels or beats). */
export function announce(text) {
  if (!saying.length) {
    region.textContent = "";
    setTimeout(() => (region.textContent = saying.splice(0).join(". ")), 60);
  }
  saying.push(text);
}
