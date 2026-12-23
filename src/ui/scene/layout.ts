/**
 * The generated neighborhood: where every block, building, tree and car lane sits.
 *
 * This is scenery. It is invented, it is not a map of Salt Lake City, and it
 * carries no deal information. It borrows one real trait of the city: very
 * large square blocks on wide streets.
 *
 * Pure arithmetic with its own small seeded generator, so the same seed always
 * gives the same neighborhood and the layout can be tested without a browser.
 */

export interface Lot {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** 0 to 1: how light the model's wall is. Variation only, no meaning. */
  readonly tone: number;
}

export interface Tree {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
}

export interface Block {
  readonly x: number;
  readonly z: number;
  readonly park: boolean;
}

export interface CarLane {
  readonly eastWest: boolean;
  /** The street's center line: a z value for an east-west street, an x value otherwise. */
  readonly line: number;
  readonly direction: 1 | -1;
  readonly start: number;
  readonly speed: number;
  readonly tone: number;
}

export interface Layout {
  readonly blockSize: number;
  readonly streetWidth: number;
  readonly columns: number;
  readonly rows: number;
  readonly blocks: readonly Block[];
  readonly lots: readonly Lot[];
  readonly trees: readonly Tree[];
  readonly cars: readonly CarLane[];
  /** The listed building's plot. A plain shape: nothing about it is a fact of the deal. */
  readonly subject: Lot;
}

export const BLOCK_SIZE = 120;
export const STREET_WIDTH = 24;
const COLUMNS = 4;
const ROWS = 3;
/** The block the listed building stands on, counted from the north-west corner. */
const SUBJECT_BLOCK = { column: 1, row: 1 } as const;

function generator(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildLayout(seed: number): Layout {
  const next = generator(seed);
  const pitch = BLOCK_SIZE + STREET_WIDTH;
  const half = BLOCK_SIZE / 2;
  const blocks: Block[] = [];
  const lots: Lot[] = [];
  const trees: Tree[] = [];

  const subjectCenter = { x: (SUBJECT_BLOCK.column - (COLUMNS - 1) / 2) * pitch, z: (SUBJECT_BLOCK.row - (ROWS - 1) / 2) * pitch };
  const subject: Lot = { x: subjectCenter.x, z: subjectCenter.z + half - 4 - 7, width: 24, height: 7, depth: 14, tone: 1 };
  const reserved = 22; // clear ground either side of the listed building's center

  for (let column = 0; column < COLUMNS; column++) {
    for (let row = 0; row < ROWS; row++) {
      const cx = (column - (COLUMNS - 1) / 2) * pitch;
      const cz = (row - (ROWS - 1) / 2) * pitch;
      const park = column === COLUMNS - 1 && row === ROWS - 1;
      const mine = column === SUBJECT_BLOCK.column && row === SUBJECT_BLOCK.row;
      const facesSubject = column === SUBJECT_BLOCK.column && row === SUBJECT_BLOCK.row + 1;
      blocks.push({ x: cx, z: cz, park });
      if (park) {
        for (let k = 0; k < 46; k++) trees.push({ x: cx + (next() - 0.5) * 104, z: cz + (next() - 0.5) * 104, scale: 0.8 + next() * 0.7 });
        continue;
      }
      // Taller toward the north-west corner, as if downtown lay that way.
      const core = Math.max(0, 46 - Math.hypot(cx + 1.5 * pitch, cz + pitch) * 0.16);
      for (const side of ["north", "south", "east", "west"] as const) {
        // The block across the street from the listed building is left open, so it can be seen from the street.
        if (facesSubject && side === "north") continue;
        const along = side === "north" || side === "south";
        const from = along ? -half + 3 : -half + 30;
        const to = along ? half - 3 : half - 30;
        let at = from;
        while (at < to - 10) {
          const width = Math.min(16 + next() * 24, to - at);
          const depth = 16 + next() * 10;
          const height = 5 + next() * 11 + core * (0.3 + next());
          const keep = next() > 0.12;
          const tone = next();
          const mid = at + width / 2;
          const offset = half - 4 - depth / 2;
          const overlapsSubject = mine && side === "south" && Math.abs(mid) < reserved + width / 2;
          if (keep && !overlapsSubject) {
            lots.push(
              along
                ? { x: cx + mid, z: cz + (side === "north" ? -offset : offset), width: width - 1.5, height, depth, tone }
                : { x: cx + (side === "west" ? -offset : offset), z: cz + mid, width: depth, height, depth: width - 1.5, tone },
            );
          }
          at += width;
        }
      }
      for (let k = 0; k < 7; k++) trees.push({ x: cx + (next() - 0.5) * 50, z: cz + (next() - 0.5) * 50, scale: 0.7 + next() * 0.5 });
      for (let k = -50; k <= 50; k += 25) {
        if (!mine) trees.push({ x: cx + k, z: cz + half - 1.6, scale: 0.6 });
        if (!facesSubject) trees.push({ x: cx + k, z: cz - half + 1.6, scale: 0.6 });
      }
    }
  }

  const cars: CarLane[] = [];
  for (let k = 0; k < 54; k++) {
    const eastWest = k % 2 === 0;
    const street = eastWest ? Math.floor(next() * (ROWS + 1)) : Math.floor(next() * (COLUMNS + 1));
    cars.push({
      eastWest,
      line: eastWest ? (street - ROWS / 2) * pitch : (street - COLUMNS / 2) * pitch,
      direction: next() > 0.5 ? 1 : -1,
      start: next(),
      speed: 0.012 + next() * 0.01,
      tone: next(),
    });
  }

  return { blockSize: BLOCK_SIZE, streetWidth: STREET_WIDTH, columns: COLUMNS, rows: ROWS, blocks, lots, trees, cars, subject };
}
