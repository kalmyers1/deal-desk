/** Holds the current game for the screens, saves it after every action, and turns rule errors into messages. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { act, fromSave, newSession, RuleError, toSave, view } from "../game";
import type { Action, GameView, SaveFile, Session } from "../game";
import { clearAutosave, loadAutosave, storeAutosave } from "./storage";

export interface GameApi {
  readonly loading: boolean;
  readonly view: GameView | null;
  readonly error: string | null;
  /** Returns true when the action was allowed. */
  readonly perform: (action: Action) => boolean;
  readonly start: (seed: string) => void;
  readonly load: (data: unknown) => boolean;
  readonly save: () => SaveFile | null;
  readonly abandon: () => void;
  readonly dismissError: () => void;
}

export function useGame(): GameApi {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAutosave()
      .then((data) => {
        if (cancelled || data === null) return;
        try {
          setSession(fromSave(data));
        } catch (e) {
          setError(`Your saved game could not be loaded: ${e instanceof Error ? e.message : String(e)}`);
        }
      })
      .catch(() => setError("This browser would not open its storage, so the game cannot be saved here. You can still play, and export the save as a file."))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const adopt = useCallback((next: Session) => {
    setSession(next);
    setError(null);
    storeAutosave(toSave(next)).catch(() => undefined);
  }, []);

  const fail = (e: unknown) => {
    if (e instanceof RuleError) setError(e.message);
    else setError(`Something went wrong: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  };

  const perform = useCallback(
    (action: Action) => {
      if (!session) return false;
      try {
        adopt(act(session, action));
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [session, adopt],
  );

  const start = useCallback(
    (seed: string) => {
      try {
        adopt(newSession(seed));
      } catch (e) {
        fail(e);
      }
    },
    [adopt],
  );

  const load = useCallback(
    (data: unknown) => {
      try {
        adopt(fromSave(data));
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [adopt],
  );

  const abandon = useCallback(() => {
    setSession(null);
    clearAutosave().catch(() => undefined);
  }, []);

  const current = useMemo(() => (session ? view(session) : null), [session]);
  return { loading, view: current, error, perform, start, load, save: () => (session ? toSave(session) : null), abandon, dismissError: () => setError(null) };
}
