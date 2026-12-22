# Ideas

Things that are not in the spec. Nothing here gets built without Kal's say-so.

- **Excel cross-check workbook for the golden tests.** A workbook with live formulas for G1 to G14, so each expected value can be checked independently of the engine.
- **Offline map tiles.** A small bundled map extract of the Salt Lake Valley, so the map works without an internet connection.
- **Simulation in a background thread.** The game layer already hands the screens copies through one function, so the simulation could move to a web worker if world generation ever makes the screens stutter.
- **Lightly scrambled save files.** With no server, the truth sits in the save file in plain text. Scrambling would stop accidental spoilers, not a determined player.
