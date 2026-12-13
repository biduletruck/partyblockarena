import {
  BOARD_SIZE,
  STATE_VERSION,
  STONE_CELL,
  TRAY_SIZE,
  type Board,
  type GameState,
  type Hint,
  type Piece,
  type PieceDef,
  type PlaceResult,
  type Tray,
} from './types';
import {
  anyPlacement,
  canPlace,
  clearLines,
  clearedCells,
  countFilled,
  createBoard,
  fullCols,
  fullRows,
  placePiece,
} from './board';
import { generateCompactPiece, generatePiece, getPieceDef } from './pieces';
import { nextRandom, randomSeed } from './rng';

const MAX_COMBO = 10;
const COMBO_GRACE_MOVES = 3;
const CLUTCH_THRESHOLD = 48;
const MAX_TOTAL_MULTIPLIER = 10;
const PERFECT_CLEAR_BONUS = 500;
const PERFECT_CLEAR_BOOST_CLEARS = 2;
const CROSS_BONUS = 150;
const TRAY_SWEEP_BONUS = 200;
const REFILL_STANDARD_ATTEMPTS = 24;
const REFILL_COMPACT_ATTEMPTS = 12;
const SOLVER_NODE_BUDGET = 140;

function baseLinePoints(lineCount: number): number {
  switch (lineCount) {
    case 0:
      return 0;
    case 1:
      return 100;
    case 2:
      return 300;
    case 3:
      return 600;
    case 4:
      return 1000;
    default:
      return 1500 + (lineCount - 5) * 400;
  }
}

function collectCandidateBoards(
  board: Board,
  def: PieceDef,
): Array<{ board: Board }> {
  const clearing: Array<{ board: Board; lines: number }> = [];
  const normal: Array<{ board: Board }> = [];

  for (let y = 0; y <= BOARD_SIZE - def.h; y++) {
    for (let x = 0; x <= BOARD_SIZE - def.w; x++) {
      if (!canPlace(board, def, x, y)) continue;
      const withPiece = placePiece(board, def, x, y, 0);
      const rows = fullRows(withPiece);
      const cols = fullCols(withPiece);
      const lines = rows.length + cols.length;
      if (lines > 0) {
        clearing.push({ board: clearLines(withPiece, rows, cols), lines });
      } else {
        normal.push({ board: withPiece });
      }
    }
  }

  clearing.sort((a, b) => b.lines - a.lines);
  const result: Array<{ board: Board }> = clearing.slice(0, 4).map(({ board: b }) => ({ board: b }));

  if (normal.length > 0) {
    const indices = new Set<number>([0, Math.floor(normal.length / 2), normal.length - 1]);
    for (const index of indices) {
      result.push(normal[index]!);
    }
  }

  return result;
}

function canSolveRemaining(
  board: Board,
  remaining: ReadonlyArray<PieceDef>,
  budget: { remaining: number },
): boolean {
  if (remaining.length === 0) return true;
  if (remaining.length === 1) return anyPlacement(board, remaining[0]!) !== null;
  if (budget.remaining <= 0) return false;

  for (let i = 0; i < remaining.length; i++) {
    const def = remaining[i]!;
    const candidates = collectCandidateBoards(board, def);
    if (candidates.length === 0) continue;

    const rest = remaining.filter((_, index) => index !== i);
    for (const candidate of candidates) {
      if (budget.remaining <= 0) return false;
      budget.remaining -= 1;
      if (canSolveRemaining(candidate.board, rest, budget)) return true;
    }
  }

  return false;
}

/**
 * Returns `true` when there is at least one placement order (accounting for
 * intermediate row/column clears) that places every piece currently in `tray`.
 */
export function isTraySolvable(board: Board, tray: ReadonlyArray<Piece | null>): boolean {
  const defs = tray
    .filter((piece): piece is Piece => piece !== null)
    .map((piece) => getPieceDef(piece.defId));

  if (defs.length === 0) return true;
  if (defs.length === 1) return anyPlacement(board, defs[0]!) !== null;

  return canSolveRemaining(board, defs, { remaining: SOLVER_NODE_BUDGET });
}

function hasAnyFit(board: Board, tray: ReadonlyArray<Piece | null>): boolean {
  return tray.some(
    (piece) => piece !== null && anyPlacement(board, getPieceDef(piece.defId)) !== null,
  );
}

function drawTray(
  rngState: number,
  drawFn: (rng: number) => [Piece, number],
): { tray: Tray; rngState: number } {
  let rng = rngState >>> 0;
  const tray: Tray = [];
  for (let i = 0; i < TRAY_SIZE; i++) {
    const [piece, next] = drawFn(rng);
    rng = next;
    tray.push(piece);
  }
  return { tray, rngState: rng };
}

/**
 * Draws three new pieces. Prefers a standard weighted tray that has a valid
 * placement sequence for all three pieces, falls back to compact shapes (<= 4
 * cells) when the board is crowded, and finally keeps at least one playable
 * piece so natural game overs still occur when the board is nearly full.
 */
function refill(board: GameState['board'], rngState: number): { tray: Tray; rngState: number } {
  let rng = rngState >>> 0;
  let fallbackFit: Tray | null = null;
  let fallbackAny: Tray = [null, null, null];

  for (let attempt = 0; attempt < REFILL_STANDARD_ATTEMPTS; attempt++) {
    const drawn = drawTray(rng, generatePiece);
    rng = drawn.rngState;
    fallbackAny = drawn.tray;
    if (isTraySolvable(board, drawn.tray)) return drawn;
    if (!fallbackFit && hasAnyFit(board, drawn.tray)) fallbackFit = drawn.tray;
  }

  for (let attempt = 0; attempt < REFILL_COMPACT_ATTEMPTS; attempt++) {
    const drawn = drawTray(rng, (state) => generateCompactPiece(state, 4));
    rng = drawn.rngState;
    if (isTraySolvable(board, drawn.tray)) return drawn;
    if (!fallbackFit && hasAnyFit(board, drawn.tray)) fallbackFit = drawn.tray;
  }

  return { tray: fallbackFit ?? fallbackAny, rngState: rng };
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
    comboMovesLeft: 0,
    trayClears: 0,
    perfectClearBoost: 0,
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

export interface PlaceOptions {
  /** Score multiplier (e.g. 2 during 1v1 Fever mode). Defaults to 1. */
  scoreMultiplier?: number;
}

export function place(
  state: GameState,
  slot: number,
  x: number,
  y: number,
  options: PlaceOptions = {},
): PlaceResult {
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

  const filledBefore = countFilled(state.board);
  const withPiece = placePiece(state.board, def, x, y, piece.color);
  const rows = fullRows(withPiece);
  const cols = fullCols(withPiece);
  const cells = clearedCells(rows, cols);
  const lineCount = rows.length + cols.length;

  let combo: number;
  let comboMovesLeft: number;
  if (lineCount > 0) {
    combo = Math.min(state.combo + 1, MAX_COMBO);
    comboMovesLeft = COMBO_GRACE_MOVES;
  } else {
    comboMovesLeft = Math.max(0, state.comboMovesLeft - 1);
    combo = comboMovesLeft > 0 ? state.combo : 0;
  }

  const board = clearLines(withPiece, rows, cols);
  const tray = state.tray.slice();
  tray[slot] = null;

  const allEmpty = tray.every((entry) => entry === null);
  const clearedInTray = lineCount > 0 ? state.trayClears + 1 : state.trayClears;
  const traySweep = allEmpty && clearedInTray >= TRAY_SIZE;
  const nextTrayClears = allEmpty ? 0 : clearedInTray;

  const perfectClear = lineCount > 0 && countFilled(board) === 0;
  const perfectBoostApplied = lineCount > 0 && state.perfectClearBoost > 0;
  const nextPerfectClearBoost = perfectClear
    ? PERFECT_CLEAR_BOOST_CLEARS
    : perfectBoostApplied
      ? state.perfectClearBoost - 1
      : state.perfectClearBoost;

  const level = 1 + Math.floor(state.lines / 20);
  const levelMult = 1 + 0.1 * (level - 1);
  const comboMult = lineCount > 0 ? 1 + 0.5 * (combo - 1) : 1;
  const clutch = lineCount > 0 && filledBefore >= CLUTCH_THRESHOLD;
  const clutchMult = clutch ? 1.5 : 1;
  const feverMult = options.scoreMultiplier && options.scoreMultiplier > 1 ? options.scoreMultiplier : 1;
  const perfectBoostMult = perfectBoostApplied ? 5 : 1;
  const totalMultiplier = Math.min(
    MAX_TOTAL_MULTIPLIER,
    comboMult * clutchMult * levelMult * feverMult * perfectBoostMult,
  );

  const placementPoints = Math.round(def.size * Math.min(MAX_TOTAL_MULTIPLIER, feverMult));
  const clearPoints = lineCount > 0 ? Math.round(baseLinePoints(lineCount) * totalMultiplier) : 0;
  const cross = rows.length > 0 && cols.length > 0;
  const flatBonuses =
    (cross ? CROSS_BONUS : 0) +
    (traySweep ? TRAY_SWEEP_BONUS : 0) +
    (perfectClear ? PERFECT_CLEAR_BONUS : 0);
  const points = placementPoints + clearPoints + flatBonuses;

  let rngState = state.rngState;
  let refilled = false;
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
    comboMovesLeft,
    trayClears: nextTrayClears,
    perfectClearBoost: nextPerfectClearBoost,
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
    bonuses: {
      cross,
      clutch,
      traySweep,
      perfectClear,
      perfectBoostApplied,
      multiplier: Math.round(totalMultiplier * 100) / 100,
      level,
    },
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
    return {
      ...parsed,
      comboMovesLeft: parsed.comboMovesLeft ?? 0,
      trayClears: parsed.trayClears ?? 0,
      perfectClearBoost: parsed.perfectClearBoost ?? 0,
    };
  } catch {
    return null;
  }
}

/** Places up to `count` stone blocks on empty cells deterministically. */
export function addStoneBlocks(
  state: GameState,
  count: number,
  seed: number = state.rngState,
): { state: GameState; added: Array<[number, number]> } {
  if (count <= 0 || state.gameOver) return { state, added: [] };

  const empty: Array<[number, number]> = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (state.board[y]![x] === null) empty.push([x, y]);
    }
  }
  if (empty.length === 0) return { state, added: [] };

  const board = state.board.map((row) => row.slice());
  const added: Array<[number, number]> = [];
  let rng = (seed >>> 0) || 1;
  const total = Math.min(count, empty.length);

  for (let i = 0; i < total; i++) {
    const [roll, nextRng] = nextRandom(rng);
    rng = nextRng;
    const index = Math.floor(roll * empty.length);
    const [x, y] = empty.splice(index, 1)[0]!;
    board[y]![x] = STONE_CELL;
    added.push([x, y]);
  }

  const next: GameState = { ...state, board };
  next.gameOver = isGameOver(next);
  return { state: next, added };
}

/** Removes up to `count` stone blocks from the board (counter-cleanse bonus). */
export function clearStoneBlocks(
  state: GameState,
  count: number,
): { state: GameState; removed: Array<[number, number]> } {
  if (count <= 0) return { state, removed: [] };

  const stones: Array<[number, number]> = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (state.board[y]![x] === STONE_CELL) stones.push([x, y]);
    }
  }
  if (stones.length === 0) return { state, removed: [] };

  const board = state.board.map((row) => row.slice());
  const removed = stones.slice(0, count);
  for (const [x, y] of removed) {
    board[y]![x] = null;
  }

  const next: GameState = { ...state, board };
  next.gameOver = isGameOver(next);
  return { state: next, removed };
}

/** Resets the current combo counter to 0 (combo-breaker malus). */
export function resetCombo(state: GameState): GameState {
  if (state.combo === 0 && state.comboMovesLeft === 0) return state;
  return { ...state, combo: 0, comboMovesLeft: 0 };
}

/**
 * Second-chance revive: clears the central 4x4 area (and expands to the two
 * central rows/columns if needed so at least one current tray piece fits).
 */
export function reviveGame(state: GameState): {
  state: GameState;
  clearedCells: Array<[number, number]>;
} {
  const board = state.board.map((row) => row.slice());
  const clearedCells: Array<[number, number]> = [];

  const clearCell = (x: number, y: number): void => {
    if (board[y]![x] !== null) {
      board[y]![x] = null;
      clearedCells.push([x, y]);
    }
  };

  for (let y = 2; y <= 5; y++) {
    for (let x = 2; x <= 5; x++) {
      clearCell(x, y);
    }
  }

  let next: GameState = {
    ...state,
    board,
    combo: 0,
    comboMovesLeft: 0,
    trayClears: 0,
    perfectClearBoost: 0,
    gameOver: false,
  };

  if (isGameOver(next)) {
    for (let i = 0; i < BOARD_SIZE; i++) {
      clearCell(i, 3);
      clearCell(i, 4);
      clearCell(3, i);
      clearCell(4, i);
    }
    next = {
      ...next,
      board: board.map((row) => row.slice()),
      gameOver: isGameOver({ ...next, board }),
    };
  }

  return { state: next, clearedCells };
}

export interface ReplayMove {
  slot: number;
  x: number;
  y: number;
  fever?: boolean;
  bonusScore?: number;
  clearedStones?: number;
  incomingStones?: Array<[number, number]>;
  comboBroken?: boolean;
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

    if (move.incomingStones && move.incomingStones.length > 0) {
      const board = state.board.map((row) => row.slice());
      for (const [sx, sy] of move.incomingStones) {
        if (sx >= 0 && sx < BOARD_SIZE && sy >= 0 && sy < BOARD_SIZE && board[sy]![sx] === null) {
          board[sy]![sx] = STONE_CELL;
        }
      }
      state = { ...state, board };
    }

    if (move.comboBroken) {
      state = resetCombo(state);
    }

    const result = place(state, move.slot, move.x, move.y, {
      scoreMultiplier: move.fever ? 2 : 1,
    });
    if (!result.ok) return { state, ok: false, failedAt: i };
    state = result.state;

    if (move.clearedStones && move.clearedStones > 0) {
      state = clearStoneBlocks(state, Math.min(2, move.clearedStones)).state;
    }
    if (move.bonusScore && move.bonusScore > 0) {
      state = { ...state, score: state.score + Math.min(50, Math.trunc(move.bonusScore)) };
    }
  }
  return { state, ok: true };
}
