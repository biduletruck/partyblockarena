export const BOARD_SIZE = 8;
export const TRAY_SIZE = 3;
export const PALETTE_SIZE = 8;
export const STATE_VERSION = 1;

/** A board cell holds a palette index, or null when empty. */
export type Cell = number | null;
export type Board = Cell[][];

export interface PieceDef {
  /** Stable identifier, e.g. "p4-07". */
  id: string;
  /** Width in cells. */
  w: number;
  /** Height in cells. */
  h: number;
  /** Occupied cells as [x, y] offsets from the top-left of the piece. */
  cells: ReadonlyArray<readonly [number, number]>;
  /** Number of occupied cells. */
  size: number;
  /** Relative probability of being drawn. */
  weight: number;
}

export interface Piece {
  defId: string;
  color: number;
}

export type Tray = (Piece | null)[];

export interface GameState {
  version: number;
  board: Board;
  tray: Tray;
  score: number;
  lines: number;
  combo: number;
  maxCombo: number;
  moves: number;
  pieces: number;
  seed: number;
  /** Mutable PRNG state, serialized with the game so runs are reproducible. */
  rngState: number;
  gameOver: boolean;
}

export interface ClearInfo {
  rows: number[];
  cols: number[];
  cells: Array<[number, number]>;
  lines: number;
}

export type PlaceFailure = 'out_of_bounds' | 'occupied' | 'empty_slot' | 'game_over';

export type PlaceResult =
  | {
      ok: true;
      state: GameState;
      slot: number;
      cleared: ClearInfo;
      points: number;
      combo: number;
      refilled: boolean;
      gameOver: boolean;
    }
  | { ok: false; reason: PlaceFailure };

export interface Hint {
  slot: number;
  x: number;
  y: number;
}
