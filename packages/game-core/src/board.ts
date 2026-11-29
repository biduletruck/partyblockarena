import { BOARD_SIZE, type Board, type PieceDef } from './types';

export function createBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () => Array<number | null>(BOARD_SIZE).fill(null));
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE;
}

export function canPlace(board: Board, def: PieceDef, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + def.w > BOARD_SIZE || y + def.h > BOARD_SIZE) return false;
  for (const [cx, cy] of def.cells) {
    if (board[y + cy]![x + cx] !== null) return false;
  }
  return true;
}

export function placePiece(
  board: Board,
  def: PieceDef,
  x: number,
  y: number,
  color: number,
): Board {
  const next = cloneBoard(board);
  for (const [cx, cy] of def.cells) {
    next[y + cy]![x + cx] = color;
  }
  return next;
}

export function fullRows(board: Board): number[] {
  const rows: number[] = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    if (board[y]!.every((cell) => cell !== null)) rows.push(y);
  }
  return rows;
}

export function fullCols(board: Board): number[] {
  const cols: number[] = [];
  for (let x = 0; x < BOARD_SIZE; x++) {
    let full = true;
    for (let y = 0; y < BOARD_SIZE; y++) {
      if (board[y]![x] === null) {
        full = false;
        break;
      }
    }
    if (full) cols.push(x);
  }
  return cols;
}

export function clearedCells(rows: ReadonlyArray<number>, cols: ReadonlyArray<number>): Array<[number, number]> {
  const seen = new Set<string>();
  const cells: Array<[number, number]> = [];
  for (const y of rows) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const key = `${x},${y}`;
      if (!seen.has(key)) {
        seen.add(key);
        cells.push([x, y]);
      }
    }
  }
  for (const x of cols) {
    for (let y = 0; y < BOARD_SIZE; y++) {
      const key = `${x},${y}`;
      if (!seen.has(key)) {
        seen.add(key);
        cells.push([x, y]);
      }
    }
  }
  return cells;
}

export function clearLines(
  board: Board,
  rows: ReadonlyArray<number>,
  cols: ReadonlyArray<number>,
): Board {
  const next = cloneBoard(board);
  for (const y of rows) {
    for (let x = 0; x < BOARD_SIZE; x++) next[y]![x] = null;
  }
  for (const x of cols) {
    for (let y = 0; y < BOARD_SIZE; y++) next[y]![x] = null;
  }
  return next;
}

export function anyPlacement(board: Board, def: PieceDef): { x: number; y: number } | null {
  for (let y = 0; y <= BOARD_SIZE - def.h; y++) {
    for (let x = 0; x <= BOARD_SIZE - def.w; x++) {
      if (canPlace(board, def, x, y)) return { x, y };
    }
  }
  return null;
}

export function countFilled(board: Board): number {
  let count = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell !== null) count++;
    }
  }
  return count;
}
