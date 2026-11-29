import {
  BOARD_SIZE,
  STATE_VERSION,
  TRAY_SIZE,
  type GameState,
  type Hint,
  type Piece,
  type PlaceResult,
  type Tray,
} from './types';
import {
  anyPlacement,
  canPlace,
  clearLines,
  clearedCells,
  createBoard,
  fullCols,
  fullRows,
  placePiece,
} from './board';
import { generatePiece, getPieceDef } from './pieces';
import { randomSeed } from './rng';

const MAX_COMBO = 10;
const REFILL_ATTEMPTS = 16;

/**
 * Draws three new pieces. To avoid handing the player an instantly dead tray,
 * we retry a few times until at least one piece fits the current board.
 * The RNG keeps advancing, so the result stays deterministic.
 */
function refill(board: GameState['board'], rngState: number): { tray: Tray; rngState: number } {
  let rng = rngState >>> 0;
  let fallback: Tray = [null, null, null];

  for (let attempt = 0; attempt < REFILL_ATTEMPTS; attempt++) {
    const tray: Tray = [];
    for (let i = 0; i < TRAY_SIZE; i++) {
      const [piece, next] = generatePiece(rng);
      rng = next;
      tray.push(piece);
    }
    fallback = tray;
    const hasFit = tray.some(
      (piece) => piece !== null && anyPlacement(board, getPieceDef(piece.defId)) !== null,
    );
    if (hasFit) return { tray, rngState: rng };
  }

  return { tray: fallback, rngState: rng };
}

export function createGame(seed: number = randomSeed()): GameState {
  const normalizedSeed = seed >>> 0;
  const board = createBoard();
  const { tray, rngState } = refill(board, normalizedSeed);

  return {
    version: STATE_VERSION,
    board,
    tray,
    score: 0,
    lines: 0,
    combo: 0,
    maxCombo: 0,
    moves: 0,
    pieces: 0,
    seed: normalizedSeed,
    rngState,
    gameOver: false,
  };
}

export function isGameOver(state: GameState): boolean {
  const pieces = state.tray.filter((piece): piece is Piece => piece !== null);
  if (pieces.length === 0) return false;
  return !pieces.some((piece) => anyPlacement(state.board, getPieceDef(piece.defId)) !== null);
}

export function place(state: GameState, slot: number, x: number, y: number): PlaceResult {
  if (state.gameOver) return { ok: false, reason: 'game_over' };

  const piece = state.tray[slot];
  if (!piece) return { ok: false, reason: 'empty_slot' };

  const def = getPieceDef(piece.defId);
  if (x < 0 || y < 0 || x + def.w > BOARD_SIZE || y + def.h > BOARD_SIZE) {
    return { ok: false, reason: 'out_of_bounds' };
  }
  if (!canPlace(state.board, def, x, y)) {
    return { ok: false, reason: 'occupied' };
  }

  const withPiece = placePiece(state.board, def, x, y, piece.color);
  const rows = fullRows(withPiece);
  const cols = fullCols(withPiece);
  const cells = clearedCells(rows, cols);
  const lineCount = rows.length + cols.length;
  const combo = lineCount > 0 ? Math.min(state.combo + 1, MAX_COMBO) : 0;

  let points = def.size;
  if (lineCount > 0) {
    const multiplier = 1 + 0.5 * (combo - 1);
    const base = lineCount * 100 + Math.max(0, lineCount - 1) * 50;
    points += Math.round(base * multiplier);
  }

  const board = clearLines(withPiece, rows, cols);
  const tray = state.tray.slice();
  tray[slot] = null;

  let rngState = state.rngState;
  let refilled = false;
  const allEmpty = tray.every((entry) => entry === null);
  if (allEmpty) {
    const result = refill(board, rngState);
    (tray as Tray).splice(0, TRAY_SIZE, ...result.tray);
    rngState = result.rngState;
    refilled = true;
  }

  const next: GameState = {
    ...state,
    board,
    tray,
    rngState,
    score: state.score + points,
    lines: state.lines + lineCount,
    combo,
    maxCombo: Math.max(state.maxCombo, combo),
    moves: state.moves + 1,
    pieces: state.pieces + 1,
    gameOver: false,
  };
  next.gameOver = isGameOver(next);

  return {
    ok: true,
    state: next,
    slot,
    cleared: { rows, cols, cells, lines: lineCount },
    points,
    combo,
    refilled,
    gameOver: next.gameOver,
  };
}

/** Returns a placement that clears at least one line when possible. */
export function findHint(state: GameState): Hint | null {
  let fallback: Hint | null = null;

  for (let slot = 0; slot < state.tray.length; slot++) {
    const piece = state.tray[slot];
    if (!piece) continue;
    const def = getPieceDef(piece.defId);

    for (let y = 0; y <= BOARD_SIZE - def.h; y++) {
      for (let x = 0; x <= BOARD_SIZE - def.w; x++) {
        if (!canPlace(state.board, def, x, y)) continue;
        const withPiece = placePiece(state.board, def, x, y, piece.color);
        const lines = fullRows(withPiece).length + fullCols(withPiece).length;
        if (lines > 0) return { slot, x, y };
        if (!fallback) fallback = { slot, x, y };
      }
    }
  }

  return fallback;
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    board: state.board.map((row) => row.slice()),
    tray: state.tray.map((piece) => (piece ? { ...piece } : null)),
  };
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || parsed.version !== STATE_VERSION) return null;
    if (!Array.isArray(parsed.board) || parsed.board.length !== BOARD_SIZE) return null;
    if (!parsed.board.every((row) => Array.isArray(row) && row.length === BOARD_SIZE)) return null;
    if (!Array.isArray(parsed.tray) || parsed.tray.length !== TRAY_SIZE) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface ReplayMove {
  slot: number;
  x: number;
  y: number;
}

/**
 * Server-side validation: replay a match from its seed and the placement log.
 * Returns the recomputed state and the index of the first invalid move.
 */
export function replay(
  seed: number,
  moves: ReadonlyArray<ReplayMove>,
): { state: GameState; ok: boolean; failedAt?: number } {
  let state = createGame(seed);
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]!;
    const result = place(state, move.slot, move.x, move.y);
    if (!result.ok) return { state, ok: false, failedAt: i };
    state = result.state;
  }
  return { state, ok: true };
}
