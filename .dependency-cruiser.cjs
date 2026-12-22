// Layer rules from SPEC.md section 3. A violation fails `npm run lint`
// and the layers test.
//
//   schema  -> engine (types only)
//   engine  -> (nothing but itself)
//   sim     -> engine, schema
//   game    -> sim, engine, schema
//   excel   -> game, engine, schema
//   ui      -> game, excel, engine, schema      (never sim: that is where truth lives)
module.exports = {
  forbidden: [
    {
      name: "engine-is-pure",
      comment: "The engine imports nothing from the simulation, game, Excel layer, screens or data schemas.",
      severity: "error",
      from: { path: "^src/engine" },
      to: { path: "^src/(sim|game|excel|ui|schema)" },
    },
    {
      name: "schema-is-a-leaf",
      severity: "error",
      from: { path: "^src/schema" },
      to: { path: "^src/(sim|game|excel|ui)" },
    },
    {
      name: "sim-does-not-look-up",
      severity: "error",
      from: { path: "^src/sim" },
      to: { path: "^src/(game|excel|ui)" },
    },
    {
      name: "game-does-not-import-screens",
      severity: "error",
      from: { path: "^src/game" },
      to: { path: "^src/(ui|excel)" },
    },
    {
      name: "excel-sees-knowledge-only",
      comment: "Excel export is built from what the player knows, never from the truth.",
      severity: "error",
      from: { path: "^src/excel" },
      to: { path: "^src/(sim|ui)" },
    },
    {
      name: "screens-never-see-truth",
      comment: "The most important rule in the project: screens cannot import simulation code.",
      severity: "error",
      from: { path: "^src/ui" },
      to: { path: "^src/sim" },
    },
    {
      name: "screens-use-the-game-through-its-front-door",
      comment: "Screens and the Excel layer may import only src/game/index.ts, so they can reach view() and act() and nothing that holds state or truth.",
      severity: "error",
      from: { path: "^src/(ui|excel)" },
      to: { path: "^src/game/", pathNot: "^src/game/index\\.ts$" },
    },
    {
      name: "deal-truth-is-read-by-the-simulation-only",
      comment: "The deal files hold hidden facts. Only the simulation may read them.",
      severity: "error",
      from: { pathNot: "^src/sim" },
      to: { path: "^data/deals" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true, // type-only imports count too
    tsConfig: { fileName: "tsconfig.json" },
  },
};
