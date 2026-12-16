import { describe, expect, it } from 'vitest';
import { Block, GridWorld, canStandAt, collapseStraightRuns, findPath, simplifyPath, lineOfWalk } from '../src/index.js';
import { MinHeap } from '../src/heap.js';

describe('simplify', () => {
  it('collapses straight runs', () => {
    const w = new GridWorld(12, 4, 12);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 8, y: 0, z: 0 } });
    expect(r.path).toHaveLength(9);
    const s = collapseStraightRuns(r.path);
    expect(s).toHaveLength(2);
    expect(s[1]).toMatchObject({ x: 8, z: 0, cost: 8 });
  });

  it('keeps corners', () => {
    const w = new GridWorld(12, 4, 12);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 4, y: 0, z: 4 }, allowDiagonal: false });
    const s = collapseStraightRuns(r.path);
    expect(s.length).toBeLessThan(r.path.length);
    expect(s.length).toBeGreaterThan(2);
  });

  it('smooths staircase walks with line of sight', () => {
    const w = new GridWorld(12, 4, 12);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 8, y: 0, z: 3 }, allowDiagonal: false });
    const s = simplifyPath(r.path, { world: w });
    expect(s).toHaveLength(2);
    expect(s[1]?.cost).toBeCloseTo(Math.hypot(8, 3));
  });

  it('does not smooth through obstacles', () => {
    const w = new GridWorld(12, 4, 12);
    w.fill(4, 0, 0, 4, 1, 6, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 8, y: 0, z: 0 } });
    const s = simplifyPath(r.path, { world: w });
    expect(s.length).toBeGreaterThan(2);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1]!;
      const b = s[i]!;
      expect(lineOfWalk(w, a.x, a.z, b.x, b.z, 0)).toBe(true);
    }
  });

  it('never removes jump, dig or fall steps', () => {
    const w = new GridWorld(10, 6, 1);
    w.fill(3, 0, 0, 3, 1, 0, Block.STONE);
    const r = findPath(w, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 6, y: 0, z: 0 }, allowDig: true });
    const s = simplifyPath(r.path, { world: w });
    const special = (p: typeof r.path) => p.filter((n) => n.action !== 'walk' && n.action !== 'start').length;
    expect(special(s)).toBe(special(r.path));
  });
});

describe('GridWorld and terrain', () => {
  it('parses ASCII layers', () => {
    const w = GridWorld.fromAscii([['#.~', '^:X'], ['...', '...']]);
    expect(w.get(0, 0, 0)).toBe(Block.STONE);
    expect(w.get(2, 0, 0)).toBe(Block.WATER);
    expect(w.get(0, 0, 1)).toBe(Block.LAVA);
    expect(w.get(1, 0, 1)).toBe(Block.SOFT);
    expect(w.get(2, 0, 1)).toBe(Block.BEDROCK);
    expect(w.isSolid(0, 1, 0)).toBe(false);
    expect(() => GridWorld.fromAscii([['?']])).toThrow();
  });

  it('treats the outside as solid and unbreakable', () => {
    const w = new GridWorld(2, 2, 2);
    expect(w.isSolid(-1, 0, 0)).toBe(true);
    expect(w.breakCost(0, -1, 0)).toBe(Infinity);
    expect(() => w.set(5, 0, 0, 1)).toThrow(RangeError);
  });

  it('canStandAt checks floor and headroom', () => {
    const w = new GridWorld(4, 4, 4);
    expect(canStandAt(w, 1, 0, 1)).toBe(true);
    expect(canStandAt(w, 1, 1, 1)).toBe(false); // no floor
    w.set(1, 1, 1, Block.STONE);
    expect(canStandAt(w, 1, 0, 1)).toBe(false); // blocked
    expect(canStandAt(w, 1, 2, 1)).toBe(true);
  });
});

describe('MinHeap', () => {
  const mk = (f: number, seq: number) => ({ f, h: 0, seq, heapIndex: -1 });
  it('pops in order and breaks ties by insertion order', () => {
    const h = new MinHeap<ReturnType<typeof mk>>();
    [5, 1, 4, 1, 3, 9, 0].forEach((f, i) => h.push(mk(f, i)));
    const out: Array<[number, number]> = [];
    while (h.size) {
      const n = h.pop()!;
      out.push([n.f, n.seq]);
    }
    expect(out).toEqual([[0, 6], [1, 1], [1, 3], [3, 4], [4, 2], [5, 0], [9, 5]]);
  });

  it('supports decrease-key', () => {
    const h = new MinHeap<ReturnType<typeof mk>>();
    const items = [10, 20, 30].map((f, i) => mk(f, i));
    items.forEach((n) => h.push(n));
    (items[2] as { f: number }).f = 1;
    h.update(items[2]!);
    expect(h.pop()).toBe(items[2]);
  });
});
