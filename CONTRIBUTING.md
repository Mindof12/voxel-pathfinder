# Contributing

Thanks for helping out.

1. Fork and clone, then `npm install`.
2. Make your change. Keep the library dependency-free and game-agnostic: no engine-specific APIs in `src/`.
3. Add or update tests in `test/`.
4. Run `npm run lint && npm test && npm run build` and make sure all pass.
5. Open a pull request describing what changed and why. Update `CHANGELOG.md` for user-visible changes.

Bug reports: include a minimal world (a few lines of `GridWorld.fromAscii` are ideal), the options you passed and what you expected.
