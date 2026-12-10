// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The way of a cable between two ports, as plain geometry: no page, no element. dj-cable draws it.

/** The outward direction of a port on each edge of its module. */
export const EDGES = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
/** How far a cable runs straight out of a port before it may turn. */
export const STUB = 14;

/** A free lane across the way between two modules: the middle of the gap between them, else just outside both, on the nearer side. */
export function lane(a0, a1, b0, b1, from, to) {
  if (a1 < b0) return (a1 + b0) / 2;
  if (b1 < a0) return (b1 + a0) / 2;
  const [lo, hi] = [Math.min(a0, b0) - STUB, Math.max(a1, b1) + STUB];
  return Math.abs(from - lo) + Math.abs(to - lo) <= Math.abs(from - hi) + Math.abs(to - hi) ? lo : hi;
}

/**
 * The middle line of a cable between two ports, as points. A port is { x, y, nx, ny, box }: where it
 * is, which way is out, and the box of its module ({ l, t, r, b }). The cable leaves each port
 * straight out, then runs square: straight across where the ports face each other, else round its
 * own two modules through a free lane, never back through either.
 */
export function layCable(a, b) {
  const facing = a.nx && b.nx === -a.nx && (b.x - a.x) * a.nx >= 0 ? Math.abs(b.x - a.x) : a.ny && b.ny === -a.ny && (b.y - a.y) * a.ny >= 0 ? Math.abs(b.y - a.y) : Infinity;
  const s = Math.min(STUB, facing / 2);
  const p = [a.x + a.nx * s, a.y + a.ny * s];
  const q = [b.x + b.nx * s, b.y + b.ny * s];
  const mid = [];
  if (a.nx && b.nx) {
    if (facing < Infinity) mid.push([(p[0] + q[0]) / 2, p[1]], [(p[0] + q[0]) / 2, q[1]]);
    else {
      const y = lane(a.box.t, a.box.b, b.box.t, b.box.b, p[1], q[1]);
      mid.push([p[0], y], [q[0], y]);
    }
  } else if (a.ny && b.ny) {
    if (facing < Infinity) mid.push([p[0], (p[1] + q[1]) / 2], [q[0], (p[1] + q[1]) / 2]);
    else {
      const x = lane(a.box.l, a.box.r, b.box.l, b.box.r, p[0], q[0]);
      mid.push([x, p[1]], [x, q[1]]);
    }
  } else mid.push(...corner(a, b, p, q));
  // the same point twice, or three in a line: the one in the middle goes (only when exact: a point merged
  // with a neighbour half a pixel away would leave a run that is no longer square)
  const line = [];
  const near = (u, v) => Math.abs(u - v) < 1e-6;
  for (const point of [[a.x, a.y], p, ...mid, q, [b.x, b.y]]) {
    const n = line.length;
    if (n && near(line[n - 1][0], point[0]) && near(line[n - 1][1], point[1])) continue;
    if (n > 1 && ((near(line[n - 2][0], line[n - 1][0]) && near(line[n - 1][0], point[0])) || (near(line[n - 2][1], line[n - 1][1]) && near(line[n - 1][1], point[1])))) line.pop();
    line.push(point);
  }
  return line;
}

/** Lanes across one axis: the middle of the gap between two spans, if there is one, and just outside both on each side. */
const lanes = (a0, a1, b0, b1) => [...(a1 < b0 ? [(a1 + b0) / 2] : b1 < a0 ? [(b1 + a0) / 2] : []), Math.min(a0, b0) - STUB, Math.max(a1, b1) + STUB];
/** Whether a square run from u to v passes through the inside of a box. */
const through = (box, [x0, y0], [x1, y1]) => Math.max(x0, x1) > box.l + 0.5 && Math.min(x0, x1) < box.r - 0.5 && Math.max(y0, y1) > box.t + 0.5 && Math.min(y0, y1) < box.b - 0.5;
const length = (points) => points.slice(1).reduce((sum, [x, y], i) => sum + Math.abs(x - points[i][0]) + Math.abs(y - points[i][1]), 0);

/**
 * One port faces sideways and the other up or down. The ways: one corner (where both runs go
 * forward), or two corners through a lane. The shortest way that keeps out of both modules wins.
 */
function corner(a, b, p, q) {
  const flip = !a.nx;
  const [h, v, ph, pv] = flip ? [b, a, q, p] : [a, b, p, q]; // the sideways port, the upright one, and their stubs
  const ways = [
    ...((pv[0] - ph[0]) * h.nx >= 0 && (ph[1] - pv[1]) * v.ny >= 0 ? [[[pv[0], ph[1]]]] : []),
    [[ph[0], pv[1]]],
    ...lanes(a.box.t, a.box.b, b.box.t, b.box.b).filter((y) => (y - pv[1]) * v.ny >= 0).map((y) => [[ph[0], y], [pv[0], y]]),
    ...lanes(a.box.l, a.box.r, b.box.l, b.box.r).filter((x) => (x - ph[0]) * h.nx >= 0).map((x) => [[x, ph[1]], [x, pv[1]]]),
  ].map((way) => ({ way, line: [[h.x, h.y], ph, ...way, pv, [v.x, v.y]] }));
  const clear = ways.filter(({ line }) => line.slice(1).every((point, i) => !through(a.box, line[i], point) && !through(b.box, line[i], point)));
  const best = (clear.length ? clear : ways).reduce((one, other) => (length(other.line) < length(one.line) ? other : one));
  return flip ? best.way.reverse() : best.way;
}

/**
 * One strand of a cable as an SVG path: the middle line moved `o` to the right of its way, every
 * corner a quarter circle. The strands stay side by side round a corner (the inner one turns
 * tighter, down to a sharp corner where there is no room, never less).
 */
export function strandPath(line, o, round = 14) {
  const n = line.length;
  if (n < 2) return "";
  const far = (u, v) => Math.hypot(v[0] - u[0], v[1] - u[1]);
  const way = line.slice(1).map((point, i) => [(point[0] - line[i][0]) / (far(line[i], point) || 1), (point[1] - line[i][1]) / (far(line[i], point) || 1)]);
  const turnAt = (i) => (i > 0 && i < n - 1 ? way[i - 1][0] * way[i][1] - way[i - 1][1] * way[i][0] : 0); // above 0: a turn to the right, as the cable runs
  // each point moved sideways: by its one side's normal, a corner by both
  const pts = line.map(([x, y], i) => {
    const [d0, d1] = [way[Math.max(0, i - 1)], way[Math.min(n - 2, i)]];
    return Math.abs(turnAt(i)) < 0.01 ? [x - o * d0[1], y + o * d0[0]] : [x - o * (d0[1] + d1[1]), y + o * (d0[0] + d1[0])];
  });
  const f = (v) => v.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < n - 1; i += 1) {
    const [d0, d1, right] = [way[i - 1], way[i], turnAt(i) > 0];
    const room = Math.min(far(pts[i - 1], pts[i]), far(pts[i], pts[i + 1])) / 2;
    const r = Math.abs(turnAt(i)) < 0.01 ? 0 : Math.min(Math.max(Math.min(round, far(line[i - 1], line[i]) / 2, far(line[i], line[i + 1]) / 2) - (right ? o : -o), 0), room);
    d += r < 0.5 ? `L${f(pts[i][0])} ${f(pts[i][1])}` : `L${f(pts[i][0] - d0[0] * r)} ${f(pts[i][1] - d0[1] * r)}A${f(r)} ${f(r)} 0 0 ${right ? 1 : 0} ${f(pts[i][0] + d1[0] * r)} ${f(pts[i][1] + d1[1] * r)}`;
  }
  return `${d}L${f(pts[n - 1][0])} ${f(pts[n - 1][1])}`;
}
