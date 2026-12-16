import type { VoxelWorld } from './types.js';

/** Block ids used by {@link GridWorld}. */
export const Block = {
  AIR: 0,
  STONE: 1,
  WATER: 2,
  LAVA: 3,
  SOFT: 4,
  BEDROCK: 5,
} as const;

const ASCII: Record<string, number> = {
  '.': Block.AIR,
  ' ': Block.AIR,
  '#': Block.STONE,
  '~': Block.WATER,
  '^': Block.LAVA,
  ':': Block.SOFT,
  X: Block.BEDROCK,
};

/**
 * Simple in-memory world for tests and demos. Everything outside the grid is
 * solid and unbreakable, so the grid sits inside a closed box: the floor
 * under y=0 is solid, and the ceiling above the top layer is solid.
 */
export class GridWorld implements VoxelWorld {
  readonly minY = 0;
  readonly maxY: number;
  private readonly data: Uint8Array;

  constructor(
    readonly sizeX: number,
    readonly sizeY: number,
    readonly sizeZ: number,
  ) {
    this.maxY = sizeY - 1;
    this.data = new Uint8Array(sizeX * sizeY * sizeZ);
  }

  /**
   * Build a world from ASCII layers, bottom layer first. `layers[y][z][x]`.
   * Legend: `.` air, `#` stone, `:` soft (cheap to dig), `~` water, `^` lava, `X` bedrock.
   */
  static fromAscii(layers: string[][]): GridWorld {
    const sizeZ = Math.max(...layers.map((l) => l.length));
    const sizeX = Math.max(...layers.flatMap((l) => l.map((r) => r.length)));
    const w = new GridWorld(sizeX, layers.length, sizeZ);
    layers.forEach((layer, y) =>
      layer.forEach((row, z) => {
        for (let x = 0; x < row.length; x++) {
          const id = ASCII[row[x] as string];
          if (id === undefined) throw new Error(`Unknown block character '${row[x]}'`);
          w.set(x, y, z, id);
        }
      }),
    );
    return w;
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sizeX && y < this.sizeY && z < this.sizeZ;
  }

  private idx(x: number, y: number, z: number): number {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  get(x: number, y: number, z: number): number {
    return this.inBounds(x, y, z) ? (this.data[this.idx(x, y, z)] as number) : Block.BEDROCK;
  }

  set(x: number, y: number, z: number, id: number): void {
    if (!this.inBounds(x, y, z)) throw new RangeError(`(${x},${y},${z}) is outside the grid`);
    this.data[this.idx(x, y, z)] = id;
  }

  /** Fill an inclusive box. */
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void {
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
  }

  isSolid(x: number, y: number, z: number): boolean {
    const b = this.get(x, y, z);
    return b === Block.STONE || b === Block.SOFT || b === Block.BEDROCK;
  }

  isLiquid(x: number, y: number, z: number): boolean {
    return this.get(x, y, z) === Block.WATER;
  }

  isDangerous(x: number, y: number, z: number): boolean {
    return this.get(x, y, z) === Block.LAVA;
  }

  breakCost(x: number, y: number, z: number): number {
    switch (this.get(x, y, z)) {
      case Block.STONE:
        return 3;
      case Block.SOFT:
        return 1.5;
      case Block.BEDROCK:
        return Infinity;
      default:
        return 0;
    }
  }
}
