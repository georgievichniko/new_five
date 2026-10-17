import type { Board } from './Board';
import type { Cell, Player } from './types';

export const WIN_LENGTH = 5;

/** Четыре направления: →, ↓, ↘, ↗. */
export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/**
 * Проверяет, образует ли символ в (x, y) линию из 5+ подряд.
 * Возвращает всю непрерывную линию (5 и более клеток) или null.
 * Вызывать после постановки символа.
 */
export function findWinLine(board: Board, x: number, y: number): Cell[] | null {
  const player = board.get(x, y);
  if (player === null) return null;

  let best: Cell[] | null = null;
  for (const [dx, dy] of DIRECTIONS) {
    const line = runThrough(board, x, y, dx, dy, player);
    if (line.length >= WIN_LENGTH && (best === null || line.length > best.length)) {
      best = line;
    }
  }
  return best;
}

function runThrough(
  board: Board,
  x: number,
  y: number,
  dx: number,
  dy: number,
  player: Player,
): Cell[] {
  const back: Cell[] = [];
  let bx = x - dx;
  let by = y - dy;
  while (board.get(bx, by) === player) {
    back.push({ x: bx, y: by });
    bx -= dx;
    by -= dy;
  }
  const forward: Cell[] = [];
  let fx = x + dx;
  let fy = y + dy;
  while (board.get(fx, fy) === player) {
    forward.push({ x: fx, y: fy });
    fx += dx;
    fy += dy;
  }
  return [...back.reverse(), { x, y }, ...forward];
}
