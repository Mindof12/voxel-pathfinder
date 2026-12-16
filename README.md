# voxel-pathfinder

A zero-dependency, game-agnostic A* pathfinder for 3D voxel (block) worlds. Use it from Node bots, browser voxel games and simulations. You describe your world with a tiny interface; it returns a step-by-step path with the action for each step.

> Note: the npm package name `voxel-pathfinder` must be checked for availability before publishing.

## Features

- Pluggable `VoxelWorld` interface (only `isSolid` is required)
- Walk in 4 or 8 directions (never cuts corners through solids), step up one block, drop up to `maxFall`
- Optional digging with per-block costs (including digging down) and optional pillar placement (off by default)
- Configurable entity height
- Goals: exact block, near (radius), XZ column, Y level, custom predicate
- Node and time budgets that return the best partial path
- Binary-heap open set, packed integer node keys, deterministic results
- Path simplification (straight-run collapsing and line-of-sight smoothing)
- ESM + CJS builds, strict TypeScript types, no runtime dependencies

## Install

```sh
npm install voxel-pathfinder
```

## Quick start

```ts
import { GridWorld, findPath, simplifyPath } from 'voxel-pathfinder';

// layers[y][z][x], bottom layer first. '#' stone, '.' air, '~' water, '^' lava
const world = GridWorld.fromAscii([
  ['.....', '.###.', '.....'],
  ['.....', '.....', '.....'],
  ['.....', '.....', '.....'],
]);

const result = findPath(world, { x: 0, y: 0, z: 0 }, {
  goal: { type: 'block', x: 4, y: 0, z: 2 },
});

if (result.status === 'found') {
  for (const step of result.path) console.log(step.action, step.x, step.y, step.z);
  const waypoints = simplifyPath(result.path, { world });
}
```

For your own game, implement `VoxelWorld`:

```ts
const world: VoxelWorld = {
  isSolid: (x, y, z) => myGame.getBlock(x, y, z).solid,
  isLiquid: (x, y, z) => myGame.getBlock(x, y, z).liquid,      // optional
  isDangerous: (x, y, z) => myGame.getBlock(x, y, z).harmful,  // optional
  breakCost: (x, y, z) => myGame.getBlock(x, y, z).hardness,   // optional, Infinity = unbreakable
};
```

See `examples/` for a runnable grid demo and a mineflayer adapter snippet.

## Coordinates

A node is the block cell containing the entity's feet. At `(x, y, z)` an entity of height `h` occupies `y .. y+h-1` and stands on the block at `(x, y-1, z)`. All coordinates are integers.

## API

### `findPath(world, start, options): PathResult`

`start` is `{x, y, z}` (floored). If the start has no floor under it, the entity first falls (up to `maxFall`).

**Options**

| Option | Default | Meaning |
| --- | --- | --- |
| `goal` | required | See goal types below |
| `entityHeight` | `2` | Body height in blocks |
| `maxFall` | `3` | Maximum drop in blocks |
| `allowDiagonal` | `true` | 8-direction walking (diagonals never cut corners) |
| `allowDig` | `false` | Break solid blocks that are in the way |
| `digCost` | `4` | Break cost when the world has no `breakCost` |
| `allowPlace` | `false` | Pillar up by placing blocks (assumes unlimited blocks) |
| `placeCost` | `3` | Cost per placed block |
| `jumpCost` | `1.5` | Cost of a one-block step up |
| `fallCost` | `0.5` | Extra cost per block fallen |
| `heuristicWeight` | `1` | `1` is optimal; larger is faster but may return longer paths |
| `maxNodes` | `100000` | Expansion budget |
| `timeoutMs` | none | Wall-clock budget |

**Goals**

- `{ type: 'block', x, y, z }` stand exactly there
- `{ type: 'near', x, y, z, radius }` end within `radius` blocks (euclidean)
- `{ type: 'xz', x, z }` reach the column at any height
- `{ type: 'y', y }` reach a height anywhere
- `{ type: 'custom', isGoal, heuristic? }` your own predicate; an admissible `heuristic` speeds it up, otherwise the search is uninformed (Dijkstra)

**Result**

```ts
{
  status: 'found' | 'partial' | 'no-path' | 'timeout',
  path: PathNode[],      // starts with action 'start'; empty for 'no-path'
  cost: number,
  nodesExpanded: number,
  timeMs: number,
}
```

- `found`: the path ends at a goal.
- `partial`: `maxNodes` was reached; the path leads to the explored node closest to the goal.
- `timeout`: `timeoutMs` was reached; same as `partial`.
- `no-path`: the reachable space was exhausted.

Each `PathNode` is `{ x, y, z, action, cost, dig?, place? }` where `action` is `walk`, `jump`, `fall`, `dig` or `pillar`. `dig` is a list of blocks to break before the move; whenever it is present, the action is `dig` (compare `y` with the previous node to see if it is a level move, step up or step down). `place` lists blocks to place. `cost` is the accumulated cost.

### `simplifyPath(path, { world?, entityHeight? }): PathNode[]`

Collapses straight runs of walk steps. When `world` is given, flat walking runs are also shortcut with a line-of-sight check (costs of shortcut nodes are recomputed as euclidean length). Jumps, falls, digs and pillars are never removed. Also exported separately: `collapseStraightRuns(path)` and `lineOfWalk(world, x0, z0, x1, z1, y, height)`.

### `GridWorld`

In-memory world for tests and demos: `new GridWorld(sizeX, sizeY, sizeZ)`, `set`, `get`, `fill`, `GridWorld.fromAscii(layers)`. Everything outside the grid is solid and unbreakable, so there is an implicit floor under `y = 0`.

### Helpers

`canStandAt(world, x, y, z, height?)`, `isFloor`, `isFree`.

### `VoxelWorld`

| Member | Required | Meaning |
| --- | --- | --- |
| `isSolid(x,y,z)` | yes | Blocks movement; also the default floor test |
| `isLiquid?` | no | Liquid cells are never entered |
| `isDangerous?` | no | Never entered or stood on |
| `isWalkable?` | no | Can be stood on (default `isSolid`) |
| `breakCost?` | no | Cost to break a solid block; `Infinity` = unbreakable |
| `minY?`, `maxY?` | no | Vertical bounds of the search |

## Benchmark

`npm run bench` builds the library and times a few grids (open, scattered obstacles, with digging).

## Limitations

- Movement model is simple: no ladders, swimming, sprint-jumps over gaps, diagonal jumps/falls, or slabs/stairs of fractional height.
- Liquids are treated as impassable.
- Digging does not model falling blocks, fluids flowing into dug cells, or tool selection; you supply costs through `breakCost`.
- Pillar placement assumes unlimited blocks and nothing else about the placement rules.
- Paths are computed on a snapshot; if the world changes, re-plan.
- Timeouts depend on the wall clock, so only node budgets are strictly reproducible.
- `heuristicWeight > 1` trades optimality for speed.

## License

MIT
