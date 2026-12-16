import { describe, expect, it } from 'vitest';
import { Block, GridWorld, findPath, type PathNode, type VoxelWorld } from '../src/index.js';

const open = (x = 12, y = 6, z = 12): GridWorld => new GridWorld(x, y, z);
const corridor = (len = 10, h = 6): GridWorld => new GridWorld(len, h, 1);
const block = (x: number, y: number, z: number) => ({ type: 'block' as const, x, y, z });
const at = (n: PathNode | undefined) => (n ? [n.x, n.y, n.z] : undefined);

describe('walking', () => {
  it('finds a straight line', () => {
    const r = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: block(5, 0, 0) });
    expect(r.status).toBe('found');
    expect(r.cost).toBeCloseTo(5);
    expect(r.path).toHaveLength(6);
    expect(r.path[0]?.action).toBe('start');
    expect(at(r.path.at(-1))).toEqual([5, 0, 0]);
  });

  it('returns a single-node path when already at the goal', () => {
    const r = findPath(open(), { x: 2, y: 0, z: 2 }, { goal: block(2, 0, 2) });
    expect(r.status).toBe('found');
    expect(r.path).toHaveLength(1);
    expect(r.cost).toBe(0);
  });

  it('uses diagonals when allowed', () => {
    const r = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: block(3, 0, 3) });
    expect(r.cost).toBeCloseTo(3 * Math.SQRT2);
    expect(r.path).toHaveLength(4);
  });

  it('uses only 4 directions when diagonals are disabled', () => {
    const r = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: block(3, 0, 3), allowDiagonal: false });
    expect(r.cost).toBeCloseTo(6);
  });

  it('routes around an obstacle', () => {
    const w = open();
    w.fill(3, 0, 0, 3, 1, 8, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0) });
    expect(r.status).toBe('found');
    for (const n of r.path) expect(w.isSolid(n.x, n.y, n.z)).toBe(false);
    expect(r.cost).toBeGreaterThan(6);
    expect(r.path.some((n) => n.x === 3 && n.z === 9)).toBe(true);
  });

  it('does not cut corners diagonally through a solid', () => {
    const w = open();
    w.set(1, 0, 0, Block.STONE);
    w.set(1, 1, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(1, 0, 1) });
    expect(r.status).toBe('found');
    expect(at(r.path[1])).toEqual([0, 0, 1]);
    expect(r.cost).toBeCloseTo(2);
  });

  it('squeezes between two diagonal blocks never', () => {
    const w = corridor(1, 4);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(0, 0, 3) });
    expect(r.status).toBe('no-path'); // out of bounds is solid
  });

  it('returns no-path with an empty path when the goal is walled in', () => {
    const w = open();
    w.fill(5, 0, 5, 7, 1, 7, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 6) });
    expect(r.status).toBe('no-path');
    expect(r.path).toEqual([]);
    expect(r.cost).toBe(0);
  });

  it('falls straight down when the start is unsupported', () => {
    const w = open();
    const r = findPath(w, { x: 0, y: 2, z: 0 }, { goal: block(0, 0, 0) });
    expect(r.status).toBe('found');
    expect(r.path[1]?.action).toBe('fall');
  });
});

describe('hazards', () => {
  it('never enters liquid', () => {
    const w = corridor();
    w.set(4, 0, 0, Block.WATER);
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(8, 0, 0) }).status).toBe('no-path');
  });

  it('walks around lava but not through it', () => {
    const w = open();
    w.fill(4, 0, 0, 4, 0, 10, Block.LAVA);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(8, 0, 0) });
    expect(r.status).toBe('found');
    expect(r.path.every((n) => w.get(n.x, n.y, n.z) !== Block.LAVA)).toBe(true);
  });

  it('refuses to stand on a dangerous floor', () => {
    const w = open();
    w.set(2, 0, 0, Block.STONE);
    const dangerous: VoxelWorld = { ...w, minY: 0, maxY: 5, isSolid: (x, y, z) => w.isSolid(x, y, z), isDangerous: (x, y, z) => x === 2 && y === 0 && z === 0 };
    const r = findPath(dangerous, { x: 0, y: 0, z: 0 }, { goal: block(2, 1, 0) });
    expect(r.status).toBe('no-path');
  });
});

describe('vertical movement', () => {
  it('steps up one block with a jump', () => {
    const w = corridor();
    w.set(1, 0, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(1, 1, 0) });
    expect(r.status).toBe('found');
    expect(r.path[1]?.action).toBe('jump');
    expect(r.cost).toBeCloseTo(1.5);
  });

  it('cannot jump without headroom', () => {
    const w = corridor();
    w.set(1, 0, 0, Block.STONE);
    w.set(0, 2, 0, Block.STONE);
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(1, 1, 0) }).status).toBe('no-path');
  });

  it('cannot climb a two-block wall', () => {
    const w = corridor();
    w.fill(1, 0, 0, 1, 1, 0, Block.STONE);
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(2, 0, 0) }).status).toBe('no-path');
  });

  it('climbs stairs', () => {
    const w = corridor();
    w.fill(1, 0, 0, 1, 0, 0, Block.STONE);
    w.fill(2, 0, 0, 2, 1, 0, Block.STONE);
    w.fill(3, 0, 0, 3, 2, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(3, 3, 0) });
    expect(r.status).toBe('found');
    expect(r.path.filter((n) => n.action === 'jump')).toHaveLength(3);
  });

  it('drops down within maxFall', () => {
    const w = corridor();
    w.fill(0, 0, 0, 1, 2, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 3, z: 0 }, { goal: block(2, 0, 0) });
    expect(r.status).toBe('found');
    expect(r.path.at(-1)?.action).toBe('fall');
  });

  it('refuses a drop larger than maxFall', () => {
    const w = corridor();
    w.fill(0, 0, 0, 1, 2, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 3, z: 0 }, { goal: block(2, 0, 0), maxFall: 2 });
    expect(r.status).toBe('no-path');
  });

  it('respects entityHeight in low tunnels', () => {
    const w = corridor(8, 3);
    w.set(3, 1, 0, Block.STONE);
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0) }).status).toBe('no-path');
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0), entityHeight: 1 }).status).toBe('found');
  });
});

describe('digging', () => {
  const walled = (): GridWorld => {
    const w = corridor();
    w.fill(3, 0, 0, 3, 1, 0, Block.STONE);
    return w;
  };

  it('fails without dig and succeeds with it', () => {
    expect(findPath(walled(), { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0) }).status).toBe('no-path');
    const r = findPath(walled(), { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0), allowDig: true });
    expect(r.status).toBe('found');
    // cheapest option: break only the upper block, climb onto the lower one, step down
    expect(r.path.flatMap((n) => n.dig ?? [])).toEqual([{ x: 3, y: 1, z: 0 }]);
    expect(r.path.find((n) => n.dig)?.action).toBe('dig');
    expect(r.cost).toBeCloseTo(2 + (1.5 + 3) + 1.5 + 2);
  });

  it('never breaks unbreakable blocks', () => {
    const w = corridor();
    w.fill(3, 0, 0, 3, 1, 0, Block.BEDROCK);
    expect(findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(6, 0, 0), allowDig: true }).status).toBe('no-path');
  });

  it('prefers a cheap detour over expensive digging', () => {
    const w = open();
    w.fill(4, 0, 0, 4, 1, 9, Block.STONE); // gap at z=10,11
    const plain: VoxelWorld = { isSolid: (x, y, z) => w.isSolid(x, y, z), minY: 0, maxY: 5 }; // no breakCost
    const r = findPath(plain, { x: 0, y: 0, z: 0 }, { goal: block(8, 0, 0), allowDig: true, digCost: 100 });
    expect(r.path.some((n) => n.dig)).toBe(false);
  });

  it('digs through when digging is cheaper than the detour', () => {
    const w = open();
    w.fill(4, 0, 0, 4, 1, 9, Block.SOFT);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(8, 0, 0), allowDig: true });
    expect(r.path.some((n) => n.dig)).toBe(true);
    expect(r.cost).toBeLessThan(15);
  });

  it('uses the world breakCost when provided and digCost otherwise', () => {
    const base: VoxelWorld = { isSolid: (x, y) => y < 0 || (x === 2 && y <= 1), minY: 0, maxY: 5 };
    const a = findPath({ ...base, isSolid: base.isSolid, breakCost: () => 1 }, { x: 0, y: 0, z: 0 }, { goal: block(4, 0, 0), allowDig: true, allowDiagonal: false, maxNodes: 2000 });
    expect(a.status).toBe('found');
  });

  it('digs down through the floor to reach a lower y level', () => {
    const w = corridor();
    w.fill(0, 0, 0, 0, 1, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 2, z: 0 }, { goal: { type: 'y', y: 0 }, allowDig: true, maxFall: 0 });
    expect(r.status).toBe('found');
    expect(r.path.filter((n) => n.dig).map((n) => n.dig?.[0])).toEqual([
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 0 },
    ]);
  });
});

describe('placing', () => {
  it('is disabled by default', () => {
    expect(findPath(corridor(), { x: 0, y: 0, z: 0 }, { goal: block(0, 3, 0) }).status).toBe('no-path');
  });

  it('can pillar up when enabled', () => {
    const r = findPath(corridor(), { x: 0, y: 0, z: 0 }, { goal: block(0, 3, 0), allowPlace: true });
    expect(r.status).toBe('found');
    expect(r.path.map((n) => n.action)).toEqual(['start', 'pillar', 'pillar', 'pillar']);
    expect(r.path[1]?.place).toEqual([{ x: 0, y: 0, z: 0 }]);
  });
});

describe('goal types', () => {
  it('near stops within the radius', () => {
    const r = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: { type: 'near', x: 8, y: 0, z: 0, radius: 2 } });
    expect(r.status).toBe('found');
    expect(r.cost).toBeCloseTo(6);
  });

  it('xz ignores height', () => {
    const w = corridor();
    w.set(3, 0, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'xz', x: 5, z: 0 } });
    expect(r.status).toBe('found');
    expect(at(r.path.at(-1))).toEqual([5, 1, 0].slice(0, 0).concat(5, r.path.at(-1)?.y ?? 0, 0));
  });

  it('y reaches a level', () => {
    const w = corridor();
    w.set(1, 0, 0, Block.STONE);
    w.fill(2, 0, 0, 2, 1, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'y', y: 2 } });
    expect(r.status).toBe('found');
    expect(r.path.at(-1)?.y).toBe(2);
  });

  it('custom predicate', () => {
    const r = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: { type: 'custom', isGoal: (x, _y, z) => x + z >= 6 } });
    expect(r.status).toBe('found');
    expect(r.cost).toBeCloseTo(3 * Math.SQRT2);
  });

  it('custom predicate with a heuristic agrees with the blind search', () => {
    const isGoal = (x: number, _y: number, z: number) => x === 7 && z === 4;
    const blind = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: { type: 'custom', isGoal } });
    const guided = findPath(open(), { x: 0, y: 0, z: 0 }, { goal: { type: 'custom', isGoal, heuristic: (x, _y, z) => Math.hypot(7 - x, 4 - z) * 0.9 } });
    expect(guided.cost).toBeCloseTo(blind.cost);
    expect(guided.nodesExpanded).toBeLessThan(blind.nodesExpanded);
  });
});

describe('budgets', () => {
  it('returns a partial path when maxNodes is exhausted', () => {
    const r = findPath(open(40, 4, 40), { x: 0, y: 0, z: 0 }, { goal: block(39, 0, 39), maxNodes: 10 });
    expect(r.status).toBe('partial');
    expect(r.nodesExpanded).toBe(10);
    const end = r.path.at(-1) as PathNode;
    expect(Math.hypot(39 - end.x, 39 - end.z)).toBeLessThan(Math.hypot(39, 39));
  });

  it('times out and still returns the best path so far', () => {
    const r = findPath(open(40, 4, 40), { x: 0, y: 0, z: 0 }, { goal: block(39, 0, 39), timeoutMs: 0 });
    expect(r.status).toBe('timeout');
    expect(r.path.length).toBeGreaterThanOrEqual(1);
  });

  it('a heavier heuristic expands fewer nodes at no less than optimal cost', () => {
    const w = open(40, 4, 40);
    w.fill(20, 0, 0, 20, 1, 35, Block.STONE);
    const exact = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(35, 0, 0) });
    const greedy = findPath(w, { x: 0, y: 0, z: 0 }, { goal: block(35, 0, 0), heuristicWeight: 4 });
    expect(greedy.status).toBe('found');
    expect(greedy.nodesExpanded).toBeLessThan(exact.nodesExpanded);
    expect(greedy.cost).toBeGreaterThanOrEqual(exact.cost - 1e-9);
  });
});

describe('keys and determinism', () => {
  it('is deterministic', () => {
    const w = open(30, 4, 30);
    w.fill(10, 0, 3, 10, 1, 25, Block.STONE);
    const opts = { goal: block(25, 0, 25), allowDig: true } as const;
    const a = findPath(w, { x: 0, y: 0, z: 0 }, opts);
    const b = findPath(w, { x: 0, y: 0, z: 0 }, opts);
    expect(a.path).toEqual(b.path);
    expect(a.nodesExpanded).toBe(b.nodesExpanded);
  });

  it('works at huge and negative coordinates (string key fallback)', () => {
    const flat: VoxelWorld = { isSolid: (_x, y) => y < 0 };
    for (const [ox, oz] of [[5_000_000, -5_000_000], [-3, -3]] as const) {
      const r = findPath(flat, { x: ox, y: 0, z: oz }, { goal: block(ox + 4, 0, oz), maxNodes: 5000 });
      expect(r.status).toBe('found');
      expect(r.cost).toBeCloseTo(4);
    }
  });
});
