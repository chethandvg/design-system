// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Serves the library on this computer only, for looking at the gallery (scripts/files.mjs says
// which file answers which address). No dependencies.
//
//   node scripts/serve.mjs [port]       then open http://localhost:8821/gallery/
//   DJ_MOCKUP=<folder> ...              also serves the mock-up, as it is and on the library

import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { fileFor, typeOf } from "./files.mjs";

const port = Number(process.argv[2] ?? 8821);

createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const file = fileFor(pathname);
  if (!file) {
    response.writeHead(pathname === "/favicon.ico" ? 204 : 404, { "Content-Type": "text/plain; charset=utf-8" }).end();
    return;
  }
  if (file.endsWith("index.html") && !/(\/|index\.html)$/.test(pathname)) {
    response.writeHead(301, { Location: `${pathname}/` }).end(); // a folder's page needs its last slash for its relative addresses
    return;
  }
  response.writeHead(200, { "Content-Type": typeOf(file), "Cache-Control": "no-store" });
  createReadStream(file).pipe(response);
}).listen(port, "127.0.0.1", () => console.log(`Serving at http://localhost:${port}/ (Ctrl+C stops it)`));
