import type { VoxelWorld } from './types.js';

/** True if an entity could stand on the block at (x, y, z). */
export function isFloor(w: VoxelWorld, x: number, y: number, z: number): boolean {
  if (w.isDangerous?.(x, y, z)) return false;
  if (w.isLiquid?.(x, y, z)) return false;
  return w.isWalkable ? w.isWalkable(x, y, z) : w.isSolid(x, y, z);
}

/** True if the cell can be occupied without breaking anything. */
export function isFree(w: VoxelWorld, x: number, y: number, z: number): boolean {
  return !w.isSolid(x, y, z) && !w.isLiquid?.(x, y, z) && !w.isDangerous?.(x, y, z);
}

/**
 * True if an entity of `height` blocks can stand with its feet in (x, y, z):
 * all body cells are free and the block below is a valid floor.
 */
export function canStandAt(
  w: VoxelWorld,
  x: number,
  y: number,
  z: number,
  height = 2,
): boolean {
  if (!isFloor(w, x, y - 1, z)) return false;
  for (let i = 0; i < height; i++) if (!isFree(w, x, y + i, z)) return false;
  return true;
}
