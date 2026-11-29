import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  PIECE_DEFS,
  anyPlacement,
  canPlace,
  createGame,
  deserializeState,
  findHint,
  getPieceDef,
  isGameOver,
  nextRandom,
  place,
  replay,
  serializeState,
  type Board,
  type GameState,
  type Piece,
  type PieceDef,
  type Tray,
} from '../src/index';

const EMPTY_ROW = '........';

function defWhere(predicate: (def: PieceDef) => boolean): PieceDef {
  const def = PIECE_DEFS.find(predicate);
  if (!def) throw new Error('Piece definition not found');
  return def;
}

const SINGLE = defWhere((def) => def.size === 1 && def.w === 1 && def.h === 1);
const H2 = defWhere((def) => def.size === 2 && def.w === 2 && def.h === 1);
const V2 = defWhere((def) => def.size === 2 && def.w === 1 && def.h === 2);
const H4 = defWhere((def) => def.size === 4 && def.w === 4 && def.h === 1);

function piece(def: PieceDef, color = 0): Piece {
  return { defId: def.id, color };
}

function trayOf(...pieces: Piece[]): Tray {
  return [pieces[0] ?? null, pieces[1] ?? null, pieces[2] ?? null];
}

function boardFrom(rows: string[]): Board {
  if (rows.length !== BOARD_SIZE) throw new Error(`Expected ${BOARD_SIZE} rows`);
  return rows.map((row) => {
    const cells = [...row];
    if (cells.length !== BOARD_SIZE) throw new Error(`Expected ${BOARD_SIZE} columns`);
    return cells.map((cell) => (cell === '.' ? null : Number(cell)));
  });
}

function fullBoard(): Board {
  return boardFrom(Array.from({ length: BOARD_SIZE }, () => '11111111'));
}

function emptyBoard(): Board {
  return boardFrom(Array.from({ length: BOARD_SIZE }, () => EMPTY_ROW));
}

function makeState(board: Board, tray: Tray, extra: Partial<GameState> = {}): GameState {
  return {
    version: 1,
    board,
    tray,
    score: 0,
    lines: 0,
    combo: 0,
    maxCombo: 0,
    moves: 0,
    pieces: 0,
    seed: 7,
    rngState: 7,
    gameOver: false,
    ...extra,
  };
}

describe('rng', () => {
  it('is deterministic for a given state', () => {
    const a = nextRandom(42);
    const b = nextRandom(42);
    expect(a).toEqual(b);
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[0]).toBeLessThan(1);
    expect(a[1]).not.toBe(42);
  });
});

describe('piece catalogue', () => {
  it('has unique, normalized definitions', () => {
    const keys = new Set(
      PIECE_DEFS.map((def) => def.cells.map(([x, y]) => `${x},${y}`).join('|')),
    );
    expect(keys.size).toBe(PIECE_DEFS.length);

    for (const def of PIECE_DEFS) {
      expect(def.size).toBe(def.cells.length);
      expect(def.w).toBeGreaterThan(0);
      expect(def.h).toBeGreaterThan(0);
      for (const [x, y] of def.cells) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(def.w);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(def.h);
      }
    }
  });

  it('contains every size from 1 to 5', () => {
    const sizes = new Set(PIECE_DEFS.map((def) => def.size));
    for (let size = 1; size <= 5; size++) {
      expect(sizes.has(size)).toBe(true);
    }
  });
});

describe('game creation', () => {
  it('starts empty with three playable pieces', () => {
    const game = createGame(1234);
    expect(game.board.flat().every((cell) => cell === null)).toBe(true);
    expect(game.tray.filter(Boolean)).toHaveLength(3);
    expect(game.score).toBe(0);
    expect(game.gameOver).toBe(false);
    expect(
      game.tray.every(
        (entry) => entry !== null && anyPlacement(game.board, getPieceDef(entry.defId)) !== null,
      ),
    ).toBe(true);
  });

  it('is reproducible from a seed', () => {
    expect(createGame(999)).toEqual(createGame(999));
  });
});

describe('placement', () => {
  it('places a piece and removes it from the tray', () => {
    const game = createGame(1);
    const entry = game.tray[0]!;
    const def = getPieceDef(entry.defId);
    const position = anyPlacement(game.board, def)!;
    const result = place(game, 0, position.x, position.y);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.board[position.y]![position.x]).toBe(entry.color);
    expect(result.state.tray[0]).toBeNull();
    expect(result.state.moves).toBe(1);
    expect(result.state.score).toBe(def.size);
    expect(result.refilled).toBe(false);
  });

  it('rejects out-of-bounds, occupied and empty slots', () => {
    const game = createGame(2);
    expect(place(game, 0, 7, 7).ok).toBe(false);

    const board = emptyBoard();
    board[0]![0] = 3;
    const occupied = place(makeState(board, trayOf(piece(SINGLE))), 0, 0, 0);
    expect(occupied.ok).toBe(false);
    if (!occupied.ok) expect(occupied.reason).toBe('occupied');

    const emptySlot = place(makeState(emptyBoard(), trayOf()), 0, 0, 0);
    expect(emptySlot.ok).toBe(false);
    if (!emptySlot.ok) expect(emptySlot.reason).toBe('empty_slot');

    const finished = place(makeState(emptyBoard(), trayOf(piece(SINGLE)), { gameOver: true }), 0, 0, 0);
    expect(finished.ok).toBe(false);
    if (!finished.ok) expect(finished.reason).toBe('game_over');
  });
});

describe('line clears', () => {
  it('clears a full row', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const result = place(makeState(board, trayOf(p, p, p)), 0, 7, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cleared.rows).toEqual([0]);
    expect(result.cleared.cols).toEqual([]);
    expect(result.cleared.lines).toBe(1);
    expect(result.state.board[0]!.every((cell) => cell === null)).toBe(true);
    expect(result.state.score).toBe(101);
    expect(result.state.combo).toBe(1);
  });

  it('clears a full column', () => {
    const p = piece(SINGLE, 2);
    const rows = Array.from({ length: 8 }, (_, y) => (y === 0 ? EMPTY_ROW : '1.......'));
    const result = place(makeState(boardFrom(rows), trayOf(p, p, p)), 0, 0, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cleared.rows).toEqual([]);
    expect(result.cleared.cols).toEqual([0]);
    expect(result.cleared.lines).toBe(1);
    expect(result.state.board.every((row) => row[0] === null)).toBe(true);
    expect(result.state.score).toBe(101);
  });

  it('clears a row and a column at once, counting the intersection once', () => {
    const p = piece(SINGLE, 2);
    const rows = ['.1111111', ...Array(7).fill('1.......')];
    const result = place(makeState(boardFrom(rows), trayOf(p, p, p)), 0, 0, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cleared.rows).toEqual([0]);
    expect(result.cleared.cols).toEqual([0]);
    expect(result.cleared.lines).toBe(2);
    expect(result.cleared.cells).toHaveLength(15);
    expect(result.state.score).toBe(251);
  });
});

describe('combos', () => {
  it('increases the multiplier on consecutive clears', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const result = place(makeState(board, trayOf(p, p, p), { combo: 1 }), 0, 7, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.combo).toBe(2);
    expect(result.points).toBe(151);
    expect(result.state.maxCombo).toBe(2);
  });

  it('resets the combo when a placement clears nothing', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const first = place(makeState(board, trayOf(p, p, p), { combo: 1 }), 0, 7, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const second = place(first.state, 1, 0, 7);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.combo).toBe(0);
    expect(second.state.combo).toBe(0);
    expect(second.points).toBe(1);
  });

  it('caps the combo multiplier', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const result = place(makeState(board, trayOf(p, p, p), { combo: 10 }), 0, 7, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.combo).toBe(10);
    expect(result.points).toBe(551);
  });
});

describe('game over', () => {
  it('detects a board where no tray piece fits', () => {
    const full = fullBoard();
    expect(isGameOver(makeState(full, trayOf(piece(SINGLE))))).toBe(true);

    const almost = fullBoard();
    almost[0]![0] = null;
    expect(isGameOver(makeState(almost, trayOf(piece(SINGLE))))).toBe(false);
    expect(isGameOver(makeState(almost, trayOf(piece(V2))))).toBe(true);
  });

  it('does not declare game over with an empty tray', () => {
    expect(isGameOver(makeState(fullBoard(), trayOf()))).toBe(false);
  });
});

describe('hints', () => {
  it('prefers a placement that clears a line', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const hint = findHint(makeState(board, trayOf(p, p, p)));
    expect(hint).toEqual({ slot: 0, x: 7, y: 0 });
  });

  it('falls back to any valid placement', () => {
    const hint = findHint(makeState(emptyBoard(), trayOf(piece(H2))));
    expect(hint).toEqual({ slot: 0, x: 0, y: 0 });
  });
});

describe('determinism and replay', () => {
  it('replays a full game from its seed and move log', () => {
    const game = createGame(2024);
    const moves: Array<{ slot: number; x: number; y: number }> = [];
    let state = game;

    for (let i = 0; i < 40 && !state.gameOver; i++) {
      const hint = findHint(state);
      if (!hint) break;
      moves.push(hint);
      const result = place(state, hint.slot, hint.x, hint.y);
      if (!result.ok) break;
      state = result.state;
    }

    expect(moves.length).toBeGreaterThan(0);
    const replayed = replay(game.seed, moves);
    expect(replayed.ok).toBe(true);
    expect(replayed.state.score).toBe(state.score);
    expect(replayed.state.board).toEqual(state.board);
    expect(replayed.state.tray).toEqual(state.tray);
  });

  it('reports the first invalid move', () => {
    const game = createGame(11);
    const bad = replay(game.seed, [{ slot: 0, x: 7, y: 7 }]);
    expect(bad.ok).toBe(false);
    expect(bad.failedAt).toBe(0);
  });
});

describe('serialization', () => {
  it('round-trips a game state', () => {
    const game = createGame(5);
    expect(deserializeState(serializeState(game))).toEqual(game);
    expect(deserializeState('not json')).toBeNull();
    expect(deserializeState('{"version":99}')).toBeNull();
  });
});

describe('random play', () => {
  it('never throws over many simulated games', () => {
    for (let run = 0; run < 30; run++) {
      let state = createGame(1000 + run);

      for (let step = 0; step < 300 && !state.gameOver; step++) {
        const options: Array<{ slot: number; x: number; y: number }> = [];
        for (let slot = 0; slot < state.tray.length; slot++) {
          const entry = state.tray[slot];
          if (!entry) continue;
          const def = getPieceDef(entry.defId);
          for (let y = 0; y <= BOARD_SIZE - def.h; y++) {
            for (let x = 0; x <= BOARD_SIZE - def.w; x++) {
              if (canPlace(state.board, def, x, y)) options.push({ slot, x, y });
            }
          }
        }
        if (options.length === 0) break;

        const pick = options[Math.floor(Math.random() * options.length)]!;
        const result = place(state, pick.slot, pick.x, pick.y);
        expect(result.ok).toBe(true);
        if (!result.ok) break;
        state = result.state;
        expect(state.score).toBeGreaterThanOrEqual(0);
        expect(state.board.flat()).toHaveLength(BOARD_SIZE * BOARD_SIZE);
      }
    }
  });
});
