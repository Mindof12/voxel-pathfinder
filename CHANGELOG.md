# Changelog

## 0.1.0

Initial release.

- A* search over 3D voxel worlds through a pluggable `VoxelWorld` interface.
- Moves: 4/8-direction walking without corner cutting, one-block step up, drops up to `maxFall`, optional digging (including digging down) and optional pillar placement.
- Goals: exact block, near (radius), XZ column, Y level, custom predicate.
- Node and time budgets with best-effort partial paths (`found` / `partial` / `no-path` / `timeout`).
- `simplifyPath` and `collapseStraightRuns` for path smoothing.
- In-memory `GridWorld` for tests and demos.
- Dual ESM + CJS build with bundled type declarations.
