// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Pictures of the gallery (every control, in the four themes, on every form of screen) and, when
// DJ_MOCKUP names the mock-up folder, of its deck page running on this library. Written to _shots/
// (not kept in git), with the two web fonts. One browser, one page at a time.
//
//   node scripts/shots.mjs [chromium|firefox|webkit]

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { HERE, MOCKUP } from "./files.mjs";
import { open, pause, visit } from "../test/harness.js";

const engine = process.argv[2] ?? "chromium";
const out = join(HERE, "_shots");
mkdirSync(out, { recursive: true });

const SHOTS = [
  ...["olive", "putty", "graphite", "clay"].map((theme) => [`gallery-${theme}-1280`, `/gallery/?all&still&theme=${theme}`, 1280, 800, true]),
  ["gallery-olive-390", "/gallery/?all&still&theme=olive", 390, 844, true],
  ["gallery-putty-320", "/gallery/?all&still&theme=putty", 320, 700, true],
  ["gallery-graphite-long-3440x1080", "/gallery/?all&still&theme=graphite&touch", 3440, 1080, false],
  ["gallery-clay-tall-1080x1920", "/gallery/?all&still&theme=clay&touch", 1080, 1920, false],
  ["gallery-olive-knobs-learn-edit-1280", "/gallery/?all&still&controls=knobs&learn&edit&ramp=blue-yellow", 1280, 800, true],
  ["gallery-putty-reduced-off-390", "/gallery/?all&still&theme=putty&motion=reduced&off", 390, 844, true],
  ...(MOCKUP ? [["deck-on-library-1280", "/on-library/dev/deck.html?all", 1280, 800, true], ["deck-on-library-390", "/on-library/dev/deck.html?all&theme=putty", 390, 844, true]] : []),
];

const b = await open(engine, { fonts: true });
const report = [];
try {
  for (const [name, path, width, height, full] of SHOTS) {
    await b.page.setViewportSize({ width, height });
    await visit(b.page, path);
    await b.page.evaluate(() => document.fonts.ready);
    await pause(900);
    const overflow = await b.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    const file = join(out, `${name}-${engine}.png`);
    await b.page.screenshot({ path: file, fullPage: full });
    report.push({ file, overflow });
  }
} finally {
  await b.close();
}
console.log(JSON.stringify({ shots: report, errors: b.errors }, null, 1));
process.exit(b.errors.length || report.some((r) => r.overflow) ? 1 : 0);
