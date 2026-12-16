// Copy this file into a project that has mineflayer and voxel-pathfinder installed (npm i mineflayer voxel-pathfinder).
// It is CommonJS (.cjs) because this repo is "type": "module".
// Example only: adapt a mineflayer bot to the VoxelWorld interface.
// mineflayer is NOT a dependency of voxel-pathfinder; install it yourself.
const mineflayer = require('mineflayer');
const { findPath, simplifyPath } = require('voxel-pathfinder');

function botWorld(bot) {
  const at = (x, y, z) => bot.blockAt(bot.entity.position.floored().set(x, y, z));
  return {
    // Unloaded chunks return null: treat them as solid so the search never walks into them.
    isSolid: (x, y, z) => {
      const b = at(x, y, z);
      return b === null || b.boundingBox === 'block';
    },
    isLiquid: (x, y, z) => {
      const b = at(x, y, z);
      return b !== null && (b.name === 'water' || b.name === 'lava');
    },
    isDangerous: (x, y, z) => {
      const b = at(x, y, z);
      return b !== null && ['lava', 'fire', 'cactus', 'magma_block', 'sweet_berry_bush'].includes(b.name);
    },
    // Only used when allowDig is on. Use bot.digTime(block) for a realistic estimate.
    breakCost: (x, y, z) => {
      const b = at(x, y, z);
      if (b === null || b.hardness < 0) return Infinity; // unbreakable
      return 1 + b.hardness;
    },
    minY: bot.game.minY,
    maxY: bot.game.minY + bot.game.height - 1,
  };
}

const bot = mineflayer.createBot({ host: 'localhost', port: 25565, username: 'pathbot' });

bot.once('spawn', () => {
  const p = bot.entity.position.floored();
  const result = findPath(botWorld(bot), p, {
    goal: { type: 'near', x: p.x + 20, y: p.y, z: p.z, radius: 1 },
    maxNodes: 20000,
    timeoutMs: 50,
  });
  console.log(result.status, result.path.length, 'nodes');
  // Follow `simplifyPath(result.path, { world })` with your own controller:
  // look at each waypoint, set 'forward', and 'jump' when the next node is higher.
});
