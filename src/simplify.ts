import { canStandAt } from './terrain.js';
import type { PathNode, VoxelWorld } from './types.js';

export interface SimplifyOptions {
  /** When given, flat runs are also shortened with a line-of-sight check against this world. */
  world?: VoxelWorld;
  /** Entity height used by the line-of-sight check. Default 2. */
  entityHeight?: number;
}

function plainWalk(n: PathNode): boolean {
  return n.action === 'walk' && !n.dig && !n.place;
}

/**
 * Drop intermediate nodes of straight runs of plain walk steps. The remaining
 * nodes keep their original accumulated cost. Pure; does not need a world.
 */
export function collapseStraightRuns(path: PathNode[]): PathNode[] {
  if (path.length <= 2) return path.slice();
  const out: PathNode[] = [path[0] as PathNode];
  for (let i = 1; i < path.length - 1; i++) {
    const prev = path[i - 1] as PathNode;
    const cur = path[i] as PathNode;
    const next = path[i + 1] as PathNode;
    const straight =
      plainWalk(cur) &&
      plainWalk(next) &&
      cur.y === prev.y &&
      next.y === cur.y &&
      cur.x - prev.x === next.x - cur.x &&
      cur.z - prev.z === next.z - cur.z;
    if (!straight) out.push(cur);
  }
  out.push(path[path.length - 1] as PathNode);
  return out;
}

/** True if a straight walk from (x0,z0) to (x1,z1) at level y never leaves standable ground or cuts a corner. */
export function lineOfWalk(
  world: VoxelWorld,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y: number,
  height = 2,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const nx = Math.abs(dx);
  const nz = Math.abs(dz);
  const sx = Math.sign(dx);
  const sz = Math.sign(dz);
  let x = x0;
  let z = z0;
  let ix = 0;
  let iz = 0;
  while (ix < nx || iz < nz) {
    const d = (1 + 2 * ix) * nz - (1 + 2 * iz) * nx;
    if (d === 0) {
      // passes exactly through a corner: both side cells must be walkable
      if (!canStandAt(world, x + sx, y, z, height) || !canStandAt(world, x, y, z + sz, height)) return false;
      x += sx;
      z += sz;
      ix++;
      iz++;
    } else if (d < 0) {
      x += sx;
      ix++;
    } else {
      z += sz;
      iz++;
    }
    if (!canStandAt(world, x, y, z, height)) return false;
  }
  return true;
}

/**
 * Simplify a path: with `options.world`, shortcut flat walking runs with
 * line-of-sight (costs are recomputed with euclidean length); then collapse
 * straight runs. Digging, jumping, falling and pillar steps are never removed.
 */
export function simplifyPath(path: PathNode[], options: SimplifyOptions = {}): PathNode[] {
  let work = path;
  const world = options.world;
  if (world && path.length > 2) {
    const h = options.entityHeight ?? 2;
    const out: PathNode[] = [path[0] as PathNode];
    let delta = 0;
    let i = 0;
    while (i < path.length - 1) {
      const a = path[i] as PathNode;
      let runEnd = i;
      while (runEnd + 1 < path.length) {
        const n = path[runEnd + 1] as PathNode;
        if (!plainWalk(n) || n.y !== a.y) break;
        runEnd++;
      }
      let j = i + 1;
      for (let k = runEnd; k > i + 1; k--) {
        const b = path[k] as PathNode;
        if (lineOfWalk(world, a.x, a.z, b.x, b.z, a.y, h)) {
          j = k;
          break;
        }
      }
      const target = path[j] as PathNode;
      const shortCost = Math.hypot(target.x - a.x, target.z - a.z);
      const prevOut = out[out.length - 1] as PathNode;
      if (j > i + 1) {
        const newCost = prevOut.cost + shortCost;
        out.push({ ...target, cost: newCost });
        delta = newCost - target.cost;
      } else {
        out.push({ ...target, cost: target.cost + delta });
      }
      i = j;
    }
    work = out;
  }
  return collapseStraightRuns(work);
}
