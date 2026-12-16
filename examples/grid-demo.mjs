// Plain grid demo. Run `npm run build` first, then `node examples/grid-demo.mjs`.
import { GridWorld, findPath, simplifyPath } from '../dist/index.js';

// layers[y][z][x], bottom layer first. '#' stone, '~' water, '^' lava, '.' air
const world = GridWorld.fromAscii([
  [
    '..........',
    '..####....',
    '..#..#.~~.',
    '..#..#.~~.',
    '..#.##....',
    '..........',
  ],
  Array(6).fill('..........'),
  Array(6).fill('..........'),
]);

const result = findPath(world, { x: 0, y: 0, z: 0 }, { goal: { type: 'block', x: 9, y: 0, z: 5 } });
console.log(result.status, 'cost', result.cost.toFixed(2), 'expanded', result.nodesExpanded);

const smooth = simplifyPath(result.path, { world });
console.log('waypoints:', smooth.map((n) => `(${n.x},${n.y},${n.z})`).join(' -> '));
