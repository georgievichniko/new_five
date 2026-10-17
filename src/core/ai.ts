import type { Board } from './Board';
import { DIRECTIONS, WIN_LENGTH } from './WinChecker';
import type { Cell, Player } from './types';

/** Источник случайности [0, 1). Для тестов подставляется детерминированный. */
export type Rng = () => number;

export interface AiOptions {
  rng?: Rng;
  /** Радиус поиска кандидатов вокруг занятых клеток. */
  radius?: number;
}

const WIN_SCORE = 10_000_000;
const BLOCK_SCORE = 1_000_000;
/** Вес окна из 5 клеток по числу своих символов (без чужих внутри окна). */
const WINDOW_WEIGHT = [0, 1, 8, 60, 600] as const;
/** Защита чуть менее приоритетна, чем атака с равным весом. */
const DEFENCE_FACTOR = 0.95;

/**
 * Ход ИИ средней сложности (одноходовая оценка):
 *  1) выигрывает, если может выиграть сейчас;
 *  2) блокирует немедленную победу соперника;
 *  3) иначе — максимум суммы «атака + защита» по окнам из 5 клеток;
 *  4) из равных лучших ходов выбирает случайный.
 * Кандидаты — только клетки рядом с занятыми. Доска не изменяется.
 */
export function chooseMove(board: Board, me: Player, options: AiOptions = {}): Cell {
  const rng = options.rng ?? Math.random;
  const radius = options.radius ?? 2;
  if (board.size === 0) return { x: 0, y: 0 };

  const opp: Player = me === 'X' ? 'O' : 'X';
  let bestScore = -Infinity;
  let best: Cell[] = [];

  for (const c of board.candidates(radius)) {
    const score = scoreCell(board, c.x, c.y, me, opp);
    if (score > bestScore) {
      bestScore = score;
      best = [c];
    } else if (score === bestScore) {
      best.push(c);
    }
  }
  if (best.length === 0) return { x: 0, y: 0 };
  const idx = Math.min(best.length - 1, Math.floor(rng() * best.length));
  return best[idx] as Cell;
}

function scoreCell(board: Board, x: number, y: number, me: Player, opp: Player): number {
  const attack = evaluate(board, x, y, me);
  if (attack.five) return WIN_SCORE;
  const defence = evaluate(board, x, y, opp);
  if (defence.five) return BLOCK_SCORE;
  return attack.score + defence.score * DEFENCE_FACTOR;
}

/** Оценка клетки так, будто в неё поставил символ `player`. */
function evaluate(board: Board, x: number, y: number, player: Player) {
  let score = 0;
  let five = false;
  for (const [dx, dy] of DIRECTIONS) {
    for (let start = -(WIN_LENGTH - 1); start <= 0; start++) {
      let own = 0;
      let blocked = false;
      for (let i = 0; i < WIN_LENGTH; i++) {
        const cx = x + (start + i) * dx;
        const cy = y + (start + i) * dy;
        if (cx === x && cy === y) {
          own++;
          continue;
        }
        const v = board.get(cx, cy);
        if (v === player) own++;
        else if (v !== null) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (own >= WIN_LENGTH) five = true;
      else score += WINDOW_WEIGHT[own] ?? 0;
    }
  }
  return { score, five };
}
