// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Which file answers which address, for the local server (serve.mjs) and for the browser tests
// (test/harness.js), so that both serve exactly the same thing. No dependencies.
//
//   /                 this folder (the library, its gallery, its test pages)
//   /mockup/          the design mock-up folder named by DJ_MOCKUP, as it is (the old kit)
//   /on-library/      the same folder, but its kit and its two style sheets are this library's:
//                     the mock-up's own pages and modules then run on the library, unchanged

import { statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MOCKUP = process.env.DJ_MOCKUP ? resolve(process.env.DJ_MOCKUP) : null;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".md": "text/plain; charset=utf-8",
};
export const typeOf = (file) => TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";

// In /on-library/ these files of the mock-up are replaced by the library's.
const SWAPPED = {
  "js/kit.js": join(HERE, "test", "pages", "mockup-kit.js"),
  "css/tokens.css": join(HERE, "src", "tokens.css"),
  "css/kit.css": join(HERE, "src", "kit.css"),
};

/** The file under `root` that `rest` names, or null; a folder gives its index.html. Never a file outside `root`. */
function within(root, rest) {
  try {
    const file = resolve(join(root, decodeURIComponent(rest)));
    if (file !== root && !file.startsWith(root + sep)) return null;
    const found = statSync(file).isDirectory() ? join(file, "index.html") : file;
    return statSync(found).isFile() ? found : null;
  } catch {
    return null;
  }
}

/** The file that answers an address's path, or null. */
export function fileFor(pathname) {
  for (const [mount, swap] of [["/mockup/", false], ["/on-library/", true]]) {
    if (!pathname.startsWith(mount)) continue;
    if (!MOCKUP) return null;
    const rest = pathname.slice(mount.length);
    return (swap && SWAPPED[rest]) || within(MOCKUP, rest);
  }
  return within(HERE, pathname);
}
