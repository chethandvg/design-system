// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Served in place of the mock-up's own js/kit.js at /on-library/js/kit.js (scripts/files.mjs): the
// mock-up's pages and modules, unchanged, then run on this library. Its relative imports are the
// mock-up's own rig, setups, kinds and made-up signal; they belong to the app, not to the library.

import { setMotion as setKitMotion, useRigs } from "/src/index.js";
import { Rig } from "./rig.js";
import { setupOf } from "./setups.js";
import { clock } from "./signal.js";
import "./kinds.js";

export * from "/src/index.js";

// The mock-up's rig puts itself on its own clock when it is made; a stage asks for one by its level.
const levelOf = (stage) => +(stage.getAttribute("setup") ?? stage.getAttribute("level"));
useRigs((stage) => new Rig(setupOf(levelOf(stage))), (stage, rig) => rig.load(setupOf(levelOf(stage))));

/** The Pause motion control, for both clocks: the library's and the made-up signal's (the mock-up's page reads that one). */
export function setMotion(reduced) {
  setKitMotion(reduced);
  clock.reduced = !!reduced;
}
