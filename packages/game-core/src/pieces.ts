import { PALETTE_SIZE, type Piece, type PieceDef } from './types';
import { nextRandom, randomInt } from './rng';

/**
 * Base shapes, written as small ASCII grids.
 *
 * Rotations are generated automatically, so each base shape only needs to be
 * declared once in any orientation. Pieces never rotate during play: the
 * orientation is baked into the piece when it is drawn.
 */
const BASE_SHAPES: ReadonlyArray<ReadonlyArray<string>> = [
  // Lines
  ['X'],
  ['XX'],
  ['X', 'X'],
  ['XXX'],
  ['X', 'X', 'X'],
  ['XXXX'],
  ['X', 'X', 'X', 'X'],
  ['XXXXX'],
  ['X', 'X', 'X', 'X', 'X'],

  // Rectangles
  ['XX', 'XX'],
  ['XXX', 'XXX'],
  ['XXX', 'XXX', 'XXX'],

  // L tromino
  ['X.', 'XX'],
  ['.X', 'XX'],
  ['XX', 'X.'],
  ['XX', '.X'],

  // L tetromino
  ['X..', 'XXX'],
  ['..X', 'XXX'],
  ['XXX', 'X..'],
  ['XXX', '..X'],
  ['X.', 'X.', 'XX'],
  ['.X', '.X', 'XX'],
  ['XX', 'X.', 'X.'],
  ['XX', '.X', '.X'],

  // T tetromino
  ['XXX', '.X.'],
  ['.X.', 'XXX'],
  ['X.', 'XX', 'X.'],
  ['.X', 'XX', '.X'],

  // S / Z
  ['XX.', '.XX'],
  ['.XX', 'XX.'],
  ['X.', 'XX', '.X'],
  ['.X', 'XX', 'X.'],

  // Plus
  ['.X.', 'XXX', '.X.'],

  // U
  ['X.X', 'XXX'],
  ['XXX', 'X.X'],
  ['XX', 'X.', 'XX'],
  ['XX', '.X', 'XX'],

  // Big L (5 cells)
  ['X..', 'X..', 'XXX'],
  ['..X', '..X', 'XXX'],
  ['XXX', 'X..', 'X..'],
  ['XXX', '..X', '..X'],

  // T pentomino
  ['X..', 'XXX', 'X..'],
  ['..X', 'XXX', '..X'],
];

function normalize(rows: ReadonlyArray<string>): string[] {
  const cells: Array<[number, number]> = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === 'X') cells.push([x, y]);
    }
  });
  if (cells.length === 0) return [];

  const minX = Math.min(...cells.map(([x]) => x));
  const minY = Math.min(...cells.map(([, y]) => y));
  const maxX = Math.max(...cells.map(([x]) => x));
  const maxY = Math.max(...cells.map(([, y]) => y));

  const occupied = new Set(cells.map(([x, y]) => `${x - minX},${y - minY}`));
  const out: string[] = [];
  for (let y = 0; y <= maxY - minY; y++) {
    let line = '';
    for (let x = 0; x <= maxX - minX; x++) {
      line += occupied.has(`${x},${y}`) ? 'X' : '.';
    }
    out.push(line);
  }
  return out;
}

function rotate(rows: ReadonlyArray<string>): string[] {
  const h = rows.length;
  const w = rows[0]?.length ?? 0;
  const out: string[] = [];
  for (let x = 0; x < w; x++) {
    let line = '';
    for (let y = h - 1; y >= 0; y--) {
      line += rows[y]?.[x] === 'X' ? 'X' : '.';
    }
    out.push(line);
  }
  return out;
}

function shapeKey(rows: ReadonlyArray<string>): string {
  return rows.join('/');
}

function weightFor(size: number): number {
  switch (size) {
    case 1:
      return 0.35;
    case 2:
      return 1;
    case 3:
      return 1.15;
    case 4:
      return 0.95;
    case 5:
      return 0.6;
    case 6:
      return 0.45;
    case 9:
      return 0.18;
    default:
      return 0.4;
  }
}

function buildDefs(): PieceDef[] {
  const seen = new Set<string>();
  const shapes: string[][] = [];

  for (const base of BASE_SHAPES) {
    let current = normalize(base);
    for (let rotation = 0; rotation < 4; rotation++) {
      const key = shapeKey(current);
      if (!seen.has(key)) {
        seen.add(key);
        shapes.push(current);
      }
      current = normalize(rotate(current));
    }
  }

  shapes.sort((a, b) => shapeKey(a).localeCompare(shapeKey(b)));

  return shapes.map((rows, index) => {
    const cells: Array<[number, number]> = [];
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === 'X') cells.push([x, y]);
      }
    });
    const size = cells.length;
    return {
      id: `p${size}-${String(index).padStart(2, '0')}`,
      w: rows[0]?.length ?? 0,
      h: rows.length,
      cells,
      size,
      weight: weightFor(size),
    };
  });
}

export const PIECE_DEFS: ReadonlyArray<PieceDef> = buildDefs();
export const PIECE_BY_ID: ReadonlyMap<string, PieceDef> = new Map(
  PIECE_DEFS.map((def) => [def.id, def]),
);

const TOTAL_WEIGHT = PIECE_DEFS.reduce((sum, def) => sum + def.weight, 0);

export function getPieceDef(id: string): PieceDef {
  const def = PIECE_BY_ID.get(id);
  if (!def) throw new Error(`Unknown piece definition: ${id}`);
  return def;
}

export function pickPieceDef(rngState: number): [def: PieceDef, nextState: number] {
  const [roll, nextState] = nextRandom(rngState);
  let cursor = roll * TOTAL_WEIGHT;
  for (const def of PIECE_DEFS) {
    cursor -= def.weight;
    if (cursor <= 0) return [def, nextState];
  }
  return [PIECE_DEFS[PIECE_DEFS.length - 1]!, nextState];
}

export function generatePiece(rngState: number): [piece: Piece, nextState: number] {
  const [def, afterDef] = pickPieceDef(rngState);
  const [color, nextState] = randomInt(afterDef, PALETTE_SIZE);
  return [{ defId: def.id, color }, nextState];
}
