import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  PIECE_DEFS,
  STONE_CELL,
  addStoneBlocks,
  anyPlacement,
  canPlace,
  clearStoneBlocks,
  createGame,
  deserializeState,
  findHint,
  getPieceDef,
  isGameOver,
  isTraySolvable,
  nextRandom,
  place,
  replay,
  resetCombo,
  reviveGame,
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
const H5 = defWhere((def) => def.size === 5 && def.w === 5 && def.h === 1);
const V5 = defWhere((def) => def.size === 5 && def.w === 1 && def.h === 5);
const BOX2 = defWhere((def) => def.size === 4 && def.w === 2 && def.h === 2);
const BOX3 = defWhere((def) => def.size === 9 && def.w === 3 && def.h === 3);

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
    comboMovesLeft: 0,
    trayClears: 0,
    perfectClearBoost: 0,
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
    const board = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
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
    const rows = Array.from({ length: 8 }, (_, y) =>
      y === 0 ? '.......1' : '1.......',
    );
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
    const rows = ['.1111111', ...Array(6).fill('1.......'), '1......1'];
    const result = place(makeState(boardFrom(rows), trayOf(p, p, p)), 0, 0, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cleared.rows).toEqual([0]);
    expect(result.cleared.cols).toEqual([0]);
    expect(result.cleared.lines).toBe(2);
    expect(result.cleared.cells).toHaveLength(15);
    expect(result.bonuses.cross).toBe(true);
    // 1 (piece) + 300 (2 lines) + 150 (cross bonus) = 451
    expect(result.state.score).toBe(451);
  });
});

describe('combos', () => {
  it('increases the multiplier on consecutive clears', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
    const result = place(makeState(board, trayOf(p, p, p), { combo: 1, comboMovesLeft: 3 }), 0, 7, 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.combo).toBe(2);
    expect(result.state.comboMovesLeft).toBe(3);
    expect(result.points).toBe(151);
    expect(result.state.maxCombo).toBe(2);
  });

  it('keeps the combo for 2 non-clearing moves and resets it on the 3rd', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
    const first = place(makeState(board, trayOf(p, p, p), { combo: 1, comboMovesLeft: 3 }), 0, 7, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.comboMovesLeft).toBe(3);

    const second = place(first.state, 1, 0, 5);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.combo).toBe(2);
    expect(second.state.comboMovesLeft).toBe(2);
    expect(second.points).toBe(1);

    const third = place(second.state, 2, 1, 5);
    expect(third.ok).toBe(true);
    if (!third.ok) return;
    expect(third.combo).toBe(2);
    expect(third.state.comboMovesLeft).toBe(1);

    const refilledDef = getPieceDef(third.state.tray[0]!.defId);
    const pos = anyPlacement(third.state.board, refilledDef)!;
    const fourth = place(third.state, 0, pos.x, pos.y);
    expect(fourth.ok).toBe(true);
    if (!fourth.ok) return;
    expect(fourth.combo).toBe(0);
    expect(fourth.state.combo).toBe(0);
    expect(fourth.state.comboMovesLeft).toBe(0);
  });

  it('caps the combo multiplier', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
    const result = place(makeState(board, trayOf(p, p, p), { combo: 10, comboMovesLeft: 3 }), 0, 7, 0);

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

describe('reviveGame', () => {
  it('clears the center of a full board, preserves score, and fits 5-cell bars', () => {
    const blocked = makeState(fullBoard(), trayOf(piece(H5), piece(V5)), {
      score: 1234,
      combo: 3,
      gameOver: true,
    });
    const revived = reviveGame(blocked);

    expect(revived.state.gameOver).toBe(false);
    expect(revived.state.score).toBe(1234);
    expect(revived.state.combo).toBe(0);
    expect(revived.clearedCells.length).toBeGreaterThanOrEqual(16);
    expect(anyPlacement(revived.state.board, H5)).not.toBeNull();
    expect(anyPlacement(revived.state.board, V5)).not.toBeNull();
  });
});

describe('solvable tray refill', () => {
  it('detects solvability when a line clear frees space for the remaining pieces', () => {
    // Only row 0 can be completed (col 7 is empty); all other rows have one staggered gap so they never auto-clear.
    const board = boardFrom([
      '1111111.',
      '.1111111',
      '1.111111',
      '11.11111',
      '111.1111',
      '1111.111',
      '11111.11',
      '111111.1',
    ]);
    // Clearing row 0 frees 1x8 -> H4 fits, but BOX3 (3x3) still cannot fit anywhere.
    expect(isTraySolvable(board, trayOf(piece(SINGLE), piece(H4), piece(BOX3)))).toBe(false);

    // Here rows 0 and 1 can be cleared together by V2 at (7,0), merging with empty row 2 into a 3x8 space for BOX3.
    const openerBoard = boardFrom([
      '1111111.',
      '1111111.',
      '........',
      '1.111111',
      '11.11111',
      '111.1111',
      '1111.111',
      '11111.11',
    ]);
    expect(isTraySolvable(openerBoard, trayOf(piece(BOX3), piece(V2), piece(SINGLE)))).toBe(true);
  });

  it('returns false when one piece fits but leaves no room for the others', () => {
    // Only one 2x2 pocket exists at (0,0); extra staggered gaps prevent any row/column clear.
    const pocketBoard = boardFrom([
      '..11111.',
      '..1111.1',
      '11.11111',
      '.1111111',
      '111.1111',
      '1111.111',
      '11111.1.',
      '1.1111.1',
    ]);
    expect(isTraySolvable(pocketBoard, trayOf(piece(H2), piece(V2), piece(BOX2)))).toBe(false);
  });

  it('draws a solvable 3-piece tray deterministically on a crowded board refill', () => {
    // Crowded board with a 3x4 open pocket in the top-left corner and scattered empty cells.
    const crowded = boardFrom([
      '....1111',
      '....1111',
      '....1111',
      '111111.1',
      '11.11111',
      '11111.11',
      '1.111111',
      '11111111',
    ]);
    const stateA = makeState(crowded, trayOf(null, null, piece(SINGLE)), { seed: 4242, rngState: 4242 });
    const stateB = makeState(crowded, trayOf(null, null, piece(SINGLE)), { seed: 4242, rngState: 4242 });

    const resA = place(stateA, 2, 6, 3);
    const resB = place(stateB, 2, 6, 3);
    expect(resA.ok && resB.ok).toBe(true);
    if (!resA.ok || !resB.ok) return;

    expect(resA.refilled).toBe(true);
    expect(resA.state.tray).toEqual(resB.state.tray);
    expect(isTraySolvable(resA.state.board, resA.state.tray)).toBe(true);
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

describe('1v1 duel effects', () => {
  it('adds and clears stone blocks deterministically and clears them with full rows', () => {
    const base = makeState(emptyBoard(), trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE)));
    const a = addStoneBlocks(base, 3, 42);
    const b = addStoneBlocks(base, 3, 42);
    expect(a.added).toHaveLength(3);
    expect(a.added).toEqual(b.added);
    for (const [x, y] of a.added) {
      expect(a.state.board[y]![x]).toBe(STONE_CELL);
    }

    const cleaned = clearStoneBlocks(a.state, 1);
    expect(cleaned.removed).toHaveLength(1);
    const [rx, ry] = cleaned.removed[0]!;
    expect(cleaned.state.board[ry]![rx]).toBeNull();

    // Stone blocks also clear when a full row is completed.
    const rowWithStone = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    rowWithStone[0]![0] = STONE_CELL;
    const cleared = place(makeState(rowWithStone, trayOf(piece(SINGLE))), 0, 7, 0);
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.state.board[0]!.every((cell) => cell === null)).toBe(true);
    }
  });

  it('doubles points in fever mode and resets combo cleanly', () => {
    const p = piece(SINGLE, 2);
    const board = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
    const normal = place(makeState(board, trayOf(p, p, p)), 0, 7, 0);
    const fever = place(makeState(board, trayOf(p, p, p)), 0, 7, 0, { scoreMultiplier: 2 });
    expect(normal.ok && fever.ok).toBe(true);
    if (normal.ok && fever.ok) {
      expect(fever.points).toBe(normal.points * 2);
      expect(resetCombo(fever.state).combo).toBe(0);
    }
  });
});

describe('advanced scoring', () => {
  it('awards exponential base points for 1, 2, 3 and 4 lines in one move', () => {
    const oneRow = boardFrom(['1111111.', ...Array(6).fill(EMPTY_ROW), '1.......']);
    const twoRows = boardFrom(['1111111.', '1111111.', ...Array(5).fill(EMPTY_ROW), '1.......']);
    const threeRows = boardFrom([
      '1111111.',
      '1111111.',
      '1111111.',
      ...Array(4).fill(EMPTY_ROW),
      '1.......',
    ]);
    const fourRows = boardFrom([
      '1111111.',
      '1111111.',
      '1111111.',
      '1111111.',
      ...Array(3).fill(EMPTY_ROW),
      '1.......',
    ]);

    const r1 = place(makeState(oneRow, trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE))), 0, 7, 0);
    const r2 = place(makeState(twoRows, trayOf(piece(V2), piece(SINGLE), piece(SINGLE))), 0, 7, 0);
    const V3 = defWhere((def) => def.size === 3 && def.w === 1 && def.h === 3);
    const V4 = defWhere((def) => def.size === 4 && def.w === 1 && def.h === 4);
    const r3 = place(makeState(threeRows, trayOf(piece(V3), piece(SINGLE), piece(SINGLE))), 0, 7, 0);
    const r4 = place(makeState(fourRows, trayOf(piece(V4), piece(SINGLE), piece(SINGLE))), 0, 7, 0);

    expect(r1.ok && r2.ok && r3.ok && r4.ok).toBe(true);
    if (!r1.ok || !r2.ok || !r3.ok || !r4.ok) return;

    expect(r1.points).toBe(1 + 100);
    expect(r2.points).toBe(2 + 300);
    expect(r3.points).toBe(3 + 600);
    expect(r4.points).toBe(4 + 1000);
  });

  it('applies clutch (x1.5) when board is >= 75% filled before the move', () => {
    // 55 filled cells (>= 48 threshold) with staggered gaps so only row 0 clears
    const clutchBoard = boardFrom([
      '1111111.',
      '111111.1',
      '11111.11',
      '1111.111',
      '111.1111',
      '11.11111',
      '1.111111',
      '.111111.',
    ]);
    const res = place(makeState(clutchBoard, trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE))), 0, 7, 0);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.bonuses.clutch).toBe(true);
    expect(res.bonuses.multiplier).toBe(1.5);
    expect(res.points).toBe(1 + 150);
  });

  it('awards +200 tray sweep bonus when all 3 pieces in a tray clear lines', () => {
    const board = boardFrom([
      '1111111.',
      '1111111.',
      '1111111.',
      '1.111111',
      ...Array(4).fill(EMPTY_ROW),
    ]);
    const s0 = makeState(board, trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE)));
    const m1 = place(s0, 0, 7, 0);
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(m1.bonuses.traySweep).toBe(false);

    const m2 = place(m1.state, 1, 7, 1);
    expect(m2.ok).toBe(true);
    if (!m2.ok) return;
    expect(m2.bonuses.traySweep).toBe(false);

    const m3 = place(m2.state, 2, 7, 2);
    expect(m3.ok).toBe(true);
    if (!m3.ok) return;
    expect(m3.bonuses.traySweep).toBe(true);
    // 3rd consecutive clear -> combo 3 (x2 multiplier on 100 pts) + 1 (piece) + 200 (tray sweep)
    expect(m3.points).toBe(1 + 200 + 200);
  });

  it('grants +500 and x5 boost for the next 2 clears on a perfect clear', () => {
    const clearAll = boardFrom(['1111111.', ...Array(7).fill(EMPTY_ROW)]);
    const s0 = makeState(clearAll, trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE)));
    const p1 = place(s0, 0, 7, 0);
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.bonuses.perfectClear).toBe(true);
    expect(p1.points).toBe(1 + 100 + 500);
    expect(p1.state.perfectClearBoost).toBe(2);

    // Next clear uses boost (combo=2 -> 1.5, x5 boost -> 7.5 total)
    const nextBoard = boardFrom(['1111111.', '1.111111', ...Array(6).fill(EMPTY_ROW)]);
    const boostedState = { ...p1.state, board: nextBoard };
    const p2 = place(boostedState, 1, 7, 0);
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(p2.bonuses.perfectBoostApplied).toBe(true);
    expect(p2.bonuses.multiplier).toBe(7.5);
    expect(p2.points).toBe(1 + 750);
    expect(p2.state.perfectClearBoost).toBe(1);
  });

  it('applies level progression (+10% per 20 lines) and caps multiplier at x10', () => {
    const board = boardFrom(['1111111.', '1.111111', ...Array(6).fill(EMPTY_ROW)]);
    // 40 lines -> level 3 (x1.2), combo 10 (x5.5), x5 boost -> capped at x10
    const s = makeState(board, trayOf(piece(SINGLE), piece(SINGLE), piece(SINGLE)), {
      lines: 40,
      combo: 9,
      comboMovesLeft: 3,
      perfectClearBoost: 1,
    });
    const res = place(s, 0, 7, 0);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.bonuses.level).toBe(3);
    expect(res.bonuses.multiplier).toBe(10);
    expect(res.points).toBe(1 + 1000);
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
