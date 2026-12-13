export const BOARD_SIZE = 8;
export const TRAY_SIZE = 3;
export const PALETTE_SIZE = 8;
export const STATE_VERSION = 1;
/** Sentinel cell value for garbage/stone blocks sent in 1v1 duels. */
export const STONE_CELL = -1;

/** A board cell holds a palette index (0..7), STONE_CELL (-1), or null when empty. */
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
  /** Remaining moves without a line clear before the combo resets (max 3). */
  comboMovesLeft: number;
  /** Number of pieces in the current tray of 3 that cleared at least one line. */
  trayClears: number;
  /** Remaining line-clear moves that receive the x5 Perfect Clear boost. */
  perfectClearBoost: number;
  moves: number;
  pieces: number;
  seed: number;
  /** Mutable PRNG state, serialized with the game so runs are reproducible. */
  rngState: number;
  gameOver: boolean;
}

export interface ScoreBonuses {
  cross: boolean;
  clutch: boolean;
  traySweep: boolean;
  perfectClear: boolean;
  perfectBoostApplied: boolean;
  multiplier: number;
  level: number;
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
      bonuses: ScoreBonuses;
      refilled: boolean;
      gameOver: boolean;
    }
  | { ok: false; reason: PlaceFailure };

export interface Hint {
  slot: number;
  x: number;
  y: number;
}
