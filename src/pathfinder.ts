import { MinHeap, type HeapItem } from './heap.js';
import { isFloor, isFree } from './terrain.js';
import type {
  PathAction,
  PathNode,
  PathOptions,
  PathResult,
  PathStatus,
  Vec3,
  VoxelWorld,
} from './types.js';

const SQRT2 = Math.SQRT2;
const OFF = 1 << 20; // packed keys cover |x|,|z| < 2^20 and y in [-1024, 1023]
const OFF_Y = 1024;

function nodeKey(x: number, y: number, z: number): number | string {
  const px = x + OFF;
  const pz = z + OFF;
  const py = y + OFF_Y;
  if (px >= 0 && px < 2 * OFF && pz >= 0 && pz < 2 * OFF && py >= 0 && py < 2048) {
    return (px * 2097152 + pz) * 2048 + py; // < 2^53
  }
  return `${x},${y},${z}`;
}

class SearchNode implements HeapItem {
  f = 0;
  heapIndex = -1;
  closed = false;
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
    public g: number,
    public h: number,
    readonly seq: number,
    public parent: SearchNode | null,
    public action: PathAction,
    public dig: Vec3[] | undefined,
    public place: Vec3[] | undefined,
  ) {}
}

const CARDINALS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONALS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const now: () => number =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now();

/**
 * Find a path for an entity whose feet start in block (start.x, start.y, start.z).
 * Deterministic: identical inputs always produce the identical path.
 */
export function findPath(world: VoxelWorld, start: Vec3, options: PathOptions): PathResult {
  const t0 = now();
  const H = Math.max(1, Math.floor(options.entityHeight ?? 2));
  const maxFall = Math.max(0, Math.floor(options.maxFall ?? 3));
  const diag = options.allowDiagonal ?? true;
  const allowDig = options.allowDig ?? false;
  const digCost = options.digCost ?? 4;
  const allowPlace = options.allowPlace ?? false;
  const placeCost = options.placeCost ?? 3;
  const jumpCost = options.jumpCost ?? 1.5;
  const fallCost = options.fallCost ?? 0.5;
  const weight = options.heuristicWeight ?? 1;
  const maxNodes = options.maxNodes ?? 100000;
  const timeoutMs = options.timeoutMs ?? Infinity;
  const minY = world.minY ?? -Infinity;
  const maxY = world.maxY ?? Infinity;
  const goalSpec = options.goal;

  // ---- heuristic & goal -------------------------------------------------
  const horiz = (dx: number, dz: number): number => {
    dx = Math.abs(dx);
    dz = Math.abs(dz);
    return diag ? dx + dz + (SQRT2 - 2) * Math.min(dx, dz) : dx + dz;
  };
  const upUnit = Math.min(jumpCost, allowPlace ? placeCost : Infinity);
  const downUnit = Math.min(fallCost, 1);
  const vert = (dy: number): number => (dy > 0 ? dy * upUnit : -dy * downUnit);
  const shrink = (d: number, r: number): number => Math.max(0, Math.abs(d) - r);

  let isGoal: (x: number, y: number, z: number) => boolean;
  let heur: (x: number, y: number, z: number) => number;
  switch (goalSpec.type) {
    case 'block': {
      const g = goalSpec;
      isGoal = (x, y, z) => x === g.x && y === g.y && z === g.z;
      heur = (x, y, z) => Math.max(horiz(g.x - x, g.z - z), vert(g.y - y));
      break;
    }
    case 'near': {
      const g = goalSpec;
      const r2 = g.radius * g.radius;
      isGoal = (x, y, z) => (g.x - x) ** 2 + (g.y - y) ** 2 + (g.z - z) ** 2 <= r2;
      heur = (x, y, z) =>
        Math.max(
          horiz(shrink(g.x - x, g.radius), shrink(g.z - z, g.radius)),
          vert(Math.sign(g.y - y) * shrink(g.y - y, g.radius)),
        );
      break;
    }
    case 'xz': {
      const g = goalSpec;
      isGoal = (x, _y, z) => x === g.x && z === g.z;
      heur = (x, _y, z) => horiz(g.x - x, g.z - z);
      break;
    }
    case 'y': {
      const g = goalSpec;
      isGoal = (_x, y) => y === g.y;
      heur = (_x, y) => vert(g.y - y);
      break;
    }
    case 'custom': {
      const g = goalSpec;
      isGoal = g.isGoal;
      heur = g.heuristic ?? (() => 0);
      break;
    }
    default:
      throw new TypeError('Unknown goal type');
  }

  // ---- terrain helpers --------------------------------------------------
  /** Cost to occupy a cell: 0 free, finite = needs breaking, Infinity = blocked. */
  const clear = (x: number, y: number, z: number): number => {
    if (world.isDangerous?.(x, y, z) || world.isLiquid?.(x, y, z)) return Infinity;
    if (!world.isSolid(x, y, z)) return 0;
    if (!allowDig) return Infinity;
    const c = world.breakCost ? world.breakCost(x, y, z) : digCost;
    return c >= 0 ? c : Infinity; // also rejects NaN
  };

  /** Cost to clear `count` cells upward from y, appending blocks to break to `digs`. */
  const cells = (x: number, y: number, z: number, count: number, digs: Vec3[]): number => {
    let total = 0;
    for (let i = 0; i < count; i++) {
      const c = clear(x, y + i, z);
      if (c === Infinity) return Infinity;
      if (world.isSolid(x, y + i, z)) digs.push({ x, y: y + i, z });
      total += c;
    }
    return total;
  };

  // ---- search state -----------------------------------------------------
  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  const sz = Math.floor(start.z);
  const nodes = new Map<number | string, SearchNode>();
  const heap = new MinHeap<SearchNode>();
  let seq = 0;

  const startNode = new SearchNode(sx, sy, sz, 0, heur(sx, sy, sz), seq++, null, 'start', undefined, undefined);
  startNode.f = weight * startNode.h;
  nodes.set(nodeKey(sx, sy, sz), startNode);
  heap.push(startNode);

  let best = startNode;
  let expanded = 0;
  let status: PathStatus = 'no-path';
  let goalNode: SearchNode | null = null;
  let cur = startNode;

  const add = (
    nx: number,
    ny: number,
    nz: number,
    cost: number,
    action: PathAction,
    dig?: Vec3[],
    place?: Vec3[],
  ): void => {
    if (ny < minY || ny + H - 1 > maxY) return;
    const key = nodeKey(nx, ny, nz);
    const g = cur.g + cost;
    let n = nodes.get(key);
    if (n === undefined) {
      const h = heur(nx, ny, nz);
      n = new SearchNode(nx, ny, nz, g, h, seq++, cur, action, dig?.length ? dig : undefined, place);
      n.f = g + weight * h;
      nodes.set(key, n);
      heap.push(n);
    } else if (!n.closed && g < n.g) {
      n.g = g;
      n.f = g + weight * n.h;
      n.parent = cur;
      n.action = action;
      n.dig = dig?.length ? dig : undefined;
      n.place = place;
      heap.update(n);
    }
  };

  /** Step into column (tx,tz) at the current level, then drop to the first floor within maxFall. */
  const fall = (tx: number, tz: number, entryCost: number, digs: Vec3[]): void => {
    for (let d = 1; d <= maxFall; d++) {
      const ny = cur.y - d;
      if (clear(tx, ny, tz) !== 0 || world.isSolid(tx, ny, tz)) return;
      if (isFloor(world, tx, ny - 1, tz)) {
        add(tx, ny, tz, 1 + fallCost * d + entryCost, digs.length ? 'dig' : 'fall', digs);
        return;
      }
    }
  };

  const expand = (): void => {
    const { x, y, z } = cur;

    if (cur.action !== 'pillar' && !isFloor(world, x, y - 1, z)) {
      // Not supported (only possible for the start node): fall straight down.
      for (let d = 1; d <= maxFall; d++) {
        const ny = y - d;
        if (clear(x, ny, z) !== 0 || world.isSolid(x, ny, z)) return;
        if (isFloor(world, x, ny - 1, z)) {
          add(x, ny, z, fallCost * d, 'fall');
          return;
        }
      }
      return;
    }

    for (const [dx, dz] of CARDINALS) {
      const tx = x + dx;
      const tz = z + dz;
      const digs: Vec3[] = [];
      const c = cells(tx, y, tz, H, digs);
      if (c !== Infinity) {
        if (isFloor(world, tx, y - 1, tz)) add(tx, y, tz, 1 + c, digs.length ? 'dig' : 'walk', digs);
        else fall(tx, tz, c, digs);
      }
      // Step up one block.
      if (isFloor(world, tx, y, tz)) {
        const jd: Vec3[] = [];
        const head = cells(x, y + H, z, 1, jd);
        if (head !== Infinity) {
          const up = cells(tx, y + 1, tz, H, jd);
          if (up !== Infinity) add(tx, y + 1, tz, jumpCost + head + up, jd.length ? 'dig' : 'jump', jd);
        }
      }
    }

    if (diag) {
      for (const [dx, dz] of DIAGONALS) {
        const tx = x + dx;
        const tz = z + dz;
        if (!isFloor(world, tx, y - 1, tz)) continue;
        let ok = true;
        for (let i = 0; i < H && ok; i++) {
          ok = isFree(world, tx, y + i, tz) && isFree(world, x + dx, y + i, z) && isFree(world, x, y + i, tz + dz);
        }
        if (ok) add(tx, y, tz, SQRT2, 'walk');
      }
    }

    if (allowDig) {
      // Dig straight down through the floor and drop one block.
      if (world.isSolid(x, y - 1, z)) {
        const bc = clear(x, y - 1, z);
        if (bc !== Infinity && isFloor(world, x, y - 2, z)) {
          add(x, y - 1, z, 1 + bc, 'dig', [{ x, y: y - 1, z }]);
        }
      }
    }

    if (allowPlace) {
      // Pillar: jump and place a block under our feet.
      const digs: Vec3[] = [];
      const head = cells(x, y + H, z, 1, digs);
      if (head !== Infinity) add(x, y + 1, z, placeCost + head, 'pillar', digs, [{ x, y, z }]);
    }
  };

  const reconstruct = (end: SearchNode): PathNode[] => {
    const out: PathNode[] = [];
    for (let n: SearchNode | null = end; n !== null; n = n.parent) {
      const p: PathNode = { x: n.x, y: n.y, z: n.z, action: n.action, cost: n.g };
      if (n.dig) p.dig = n.dig;
      if (n.place) p.place = n.place;
      out.push(p);
    }
    return out.reverse();
  };

  while (heap.size > 0) {
    if (expanded >= maxNodes) {
      status = 'partial';
      break;
    }
    if (timeoutMs !== Infinity && (expanded & 127) === 0 && now() - t0 > timeoutMs) {
      status = 'timeout';
      break;
    }
    cur = heap.pop() as SearchNode;
    cur.closed = true;
    if (isGoal(cur.x, cur.y, cur.z)) {
      status = 'found';
      goalNode = cur;
      break;
    }
    expanded++;
    if (cur.h < best.h || (cur.h === best.h && cur.g < best.g)) best = cur;
    expand();
  }

  let path: PathNode[] = [];
  if (goalNode) path = reconstruct(goalNode);
  else if (status === 'partial' || status === 'timeout') path = reconstruct(best);
  const last = path[path.length - 1];
  return {
    status,
    path,
    cost: last ? last.cost : 0,
    nodesExpanded: expanded,
    timeMs: now() - t0,
  };
}
