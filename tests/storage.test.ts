/** Autosave: what is stored in the browser comes back and replays to the same game. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { fromSave, toSave, view } from "../src/game";
import { clearAutosave, loadAutosave, storeAutosave } from "../src/ui/storage";
import { playToContract } from "./helpers/play";

describe("autosave", () => {
  it("is empty before anything is saved", async () => {
    expect(await loadAutosave()).toBeNull();
  });

  it("stores a game and loads back the same game", async () => {
    const session = playToContract({ seed: "storage" });
    await storeAutosave(toSave(session));
    const restored = fromSave(await loadAutosave());
    expect(view(restored)).toEqual(view(session));
  });

  it("is small: the seed and the actions, not the state", async () => {
    const saved = JSON.stringify(await loadAutosave());
    expect(saved.length).toBeLessThan(20_000);
    expect(saved).not.toMatch(/sellerMinimum|fairValue/);
  });

  it("can be cleared", async () => {
    await clearAutosave();
    expect(await loadAutosave()).toBeNull();
  });
});
