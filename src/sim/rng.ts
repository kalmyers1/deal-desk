/**
 * Seeded randomness.
 *
 * The same seed and the same player actions must produce the same world
 * (SPEC section 3). Each subject gets its own stream (market, property
 * generation, tenants, characters), so drawing a number for one subject
 * never changes what another subject draws next.
 *
 * Generator: sfc32, seeded through the xmur3 string hash. Both are small,
 * well-known public-domain algorithms. This is for game simulation only and
 * is not suitable for security.
 */

export const STREAM_NAMES = ["market", "properties", "tenants", "characters"] as const;
export type StreamName = (typeof STREAM_NAMES)[number];

/** The four 32-bit numbers that fully describe where a stream is. Saved with the game. */
export type RngState = readonly [number, number, number, number];

export interface Rng {
  /** A number from 0 (inclusive) to 1 (exclusive). */
  next(): number;
  /** A whole number from `low` to `high`, both inclusive. */
  int(low: number, high: number): number;
  /** A number from `low` (inclusive) to `high` (exclusive). */
  range(low: number, high: number): number;
  /** True with the given probability (0 to 1). */
  chance(probability: number): boolean;
  /** One item from a non-empty list. */
  pick<T>(items: readonly T[]): T;
  /** Where the stream is now, for saving. */
  snapshot(): RngState;
}

function xmur3(text: string): () => number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

export function rngFromState(state: RngState): Rng {
  let [a, b, c, d] = state.map((n) => n >>> 0) as [number, number, number, number];

  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };

  const int = (low: number, high: number): number => {
    if (!Number.isInteger(low) || !Number.isInteger(high) || high < low) {
      throw new RangeError(`Invalid whole-number range: ${low} to ${high}`);
    }
    return low + Math.floor(next() * (high - low + 1));
  };

  return {
    next,
    int,
    range: (low, high) => low + next() * (high - low),
    chance: (probability) => next() < probability,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new RangeError("Cannot pick from an empty list");
      return items[int(0, items.length - 1)] as T;
    },
    snapshot: () => [a >>> 0, b >>> 0, c >>> 0, d >>> 0],
  };
}

/** A stream for one subject of one world. Sub-streams (e.g. one per property) use `key`. */
export function createStream(seed: string, stream: StreamName, key = ""): Rng {
  const hash = xmur3(`${seed}|${stream}|${key}`);
  const rng = rngFromState([hash(), hash(), hash(), hash()]);
  // Discard the first draws so that similar seeds do not start out similar.
  for (let i = 0; i < 16; i++) rng.next();
  return rng;
}

export type Streams = Readonly<Record<StreamName, Rng>>;

export function createStreams(seed: string): Streams {
  return {
    market: createStream(seed, "market"),
    properties: createStream(seed, "properties"),
    tenants: createStream(seed, "tenants"),
    characters: createStream(seed, "characters"),
  };
}

export type StreamsState = Readonly<Record<StreamName, RngState>>;

export function snapshotStreams(streams: Streams): StreamsState {
  return {
    market: streams.market.snapshot(),
    properties: streams.properties.snapshot(),
    tenants: streams.tenants.snapshot(),
    characters: streams.characters.snapshot(),
  };
}

export function restoreStreams(state: StreamsState): Streams {
  return {
    market: rngFromState(state.market),
    properties: rngFromState(state.properties),
    tenants: rngFromState(state.tenants),
    characters: rngFromState(state.characters),
  };
}
