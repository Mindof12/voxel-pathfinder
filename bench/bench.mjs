// Run with `npm run bench` (builds first).
import { GridWorld, Block, findPath } from '../dist/index.js';

function maze(size, seed) {
  // Deterministic pseudo-random obstacles (xorshift).
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0xffffffff;
  };
  const w = new GridWorld(size, 6, size);
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) if (rnd() < 0.25 && x + z > 4) w.fill(x, 0, z, x, 1, z, Block.STONE);
  return w;
}

const cases = [
  { name: 'open 64x64', world: new GridWorld(64, 4, 64), goal: [63, 0, 63] },
  { name: 'open 256x256', world: new GridWorld(256, 4, 256), goal: [255, 0, 255] },
  { name: 'scattered 128x128', world: maze(128, 7), goal: [127, 0, 127] },
  { name: 'scattered 128x128 w=2', world: maze(128, 7), goal: [127, 0, 127], weight: 2 },
  { name: 'scattered 128x128 dig', world: maze(128, 7), goal: [127, 0, 127], dig: true },
];

console.log('case'.padEnd(26), 'status'.padEnd(8), 'expanded'.padStart(9), 'ms'.padStart(8), 'nodes/s'.padStart(12));
for (const c of cases) {
  const [gx, gy, gz] = c.goal;
  const opts = { goal: { type: 'block', x: gx, y: gy, z: gz }, maxNodes: 2_000_000, heuristicWeight: c.weight ?? 1, allowDig: !!c.dig };
  findPath(c.world, { x: 0, y: 0, z: 0 }, opts); // warm-up
  const runs = 5;
  let best = null;
  for (let i = 0; i < runs; i++) {
    const r = findPath(c.world, { x: 0, y: 0, z: 0 }, opts);
    if (!best || r.timeMs < best.timeMs) best = r;
  }
  const rate = Math.round(best.nodesExpanded / (best.timeMs / 1000));
  console.log(c.name.padEnd(26), best.status.padEnd(8), String(best.nodesExpanded).padStart(9), best.timeMs.toFixed(1).padStart(8), String(rate).padStart(12));
}
