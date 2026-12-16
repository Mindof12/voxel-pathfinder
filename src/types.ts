/** An integer block position. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Minimal view of a voxel world. Only `isSolid` is required; every other
 * method is optional and has a sensible default.
 *
 * Coordinates are integer block coordinates. An entity "stands" at the block
 * cell containing its feet, so a node at (x, y, z) occupies cells y..y+height-1
 * and rests on the block at (x, y-1, z).
 */
export interface VoxelWorld {
  /** True if the block blocks movement (and can be stood on, unless `isWalkable` says otherwise). */
  isSolid(x: number, y: number, z: number): boolean;
  /** True for liquids. Liquid cells are never entered by the search. Default: false. */
  isLiquid?(x: number, y: number, z: number): boolean;
  /** True for blocks that must never be entered or stood on (lava, fire, cactus...). Default: false. */
  isDangerous?(x: number, y: number, z: number): boolean;
  /** Whether an entity may stand ON this block. Default: same as `isSolid`. */
  isWalkable?(x: number, y: number, z: number): boolean;
  /**
   * Cost of breaking the block, only consulted when digging is enabled and
   * the block is solid. Return `Infinity` for unbreakable blocks.
   * Default: the `digCost` option.
   */
  breakCost?(x: number, y: number, z: number): number;
  /** Lowest valid node y (feet). Default: unbounded. */
  readonly minY?: number;
  /** Highest valid block y. Nodes whose head would exceed it are skipped. Default: unbounded. */
  readonly maxY?: number;
}

export type Goal =
  /** Stand exactly on this feet cell. */
  | ({ type: 'block' } & Vec3)
  /** Come within `radius` (euclidean, in blocks) of the target. */
  | ({ type: 'near'; radius: number } & Vec3)
  /** Reach this x/z column at any height. */
  | { type: 'xz'; x: number; z: number }
  /** Reach this y level at any x/z. */
  | { type: 'y'; y: number }
  /** Any node for which `isGoal` returns true. `heuristic` is an optional admissible estimate. */
  | {
      type: 'custom';
      isGoal: (x: number, y: number, z: number) => boolean;
      heuristic?: (x: number, y: number, z: number) => number;
    };

export interface PathOptions {
  goal: Goal;
  /** Entity height in blocks. Default 2. */
  entityHeight?: number;
  /** Maximum drop in blocks. Default 3. */
  maxFall?: number;
  /** Allow 8-directional walking (never cuts corners through solids). Default true. */
  allowDiagonal?: boolean;
  /** Allow breaking solid blocks that are in the way. Default false. */
  allowDig?: boolean;
  /** Break cost used when the world has no `breakCost`. Default 4. */
  digCost?: number;
  /** Allow placing blocks (pillar up). Default false. */
  allowPlace?: boolean;
  /** Cost of placing one block. Default 3. */
  placeCost?: number;
  /** Cost of a one-block step up. Default 1.5. */
  jumpCost?: number;
  /** Extra cost per block fallen. Default 0.5. */
  fallCost?: number;
  /** Multiplier for the heuristic. 1 = optimal, larger = faster but greedier. Default 1. */
  heuristicWeight?: number;
  /** Node expansion budget. Default 100000. */
  maxNodes?: number;
  /** Wall-clock budget in milliseconds. Default: none. */
  timeoutMs?: number;
}

export type PathAction = 'start' | 'walk' | 'jump' | 'fall' | 'dig' | 'pillar';

export interface PathNode extends Vec3 {
  /**
   * How this node was reached from the previous one. `dig` is used whenever
   * blocks must be broken first (compare y with the previous node to tell
   * whether it is a level move, a step up or a step down).
   */
  action: PathAction;
  /** Accumulated cost from the start up to and including this step. */
  cost: number;
  /** Blocks to break before making this move, in the order they should be broken. */
  dig?: Vec3[];
  /** Blocks to place before making this move. */
  place?: Vec3[];
}

export type PathStatus = 'found' | 'partial' | 'no-path' | 'timeout';

export interface PathResult {
  /**
   * found: path ends at a goal node.
   * partial: node budget exhausted; path leads to the explored node closest to the goal.
   * timeout: time budget exhausted; same as partial.
   * no-path: search space exhausted without reaching the goal; path is empty.
   */
  status: PathStatus;
  /** Nodes from start (action 'start') to the end of the path. Empty for 'no-path'. */
  path: PathNode[];
  /** Total cost of the path (0 when empty). */
  cost: number;
  nodesExpanded: number;
  timeMs: number;
}
