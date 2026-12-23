# Ideas

Things that are not in the spec. Nothing here gets built without Kal's say-so.

- **Excel cross-check workbook for the golden tests.** A workbook with live formulas for G1 to G14, so each expected value can be checked independently of the engine.
- **Real streets in the neighborhood.** Streets and block shapes for Salt Lake City from open map data, saved as a data file so the game needs no map service, with generated buildings on them. Needs Kal's approval and a recorded license check (D-025).
- **Simulation in a background thread.** The game layer already hands the screens copies through one function, so the simulation could move to a web worker if world generation ever makes the screens stutter.
- **Lightly scrambled save files.** With no server, the truth sits in the save file in plain text. Scrambling would stop accidental spoilers, not a determined player.
