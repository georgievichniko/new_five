import type { Board } from './Board';
import { DIRECTIONS, WIN_LENGTH, findWinLine } from './WinChecker';
import type { Cell, Player } from './types';

/** Источник случайности [0, 1). Для тестов подставляется детерминированный. */
export type Rng = () => number;

export type Level = 'easy' | 'medium' | 'hard';

export interface AiOptions {
  rng?: Rng;
  /** Уровень сложности (по умолчанию medium). */
  level?: Level;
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
 * Ход ИИ. Три уровня:
 *  - easy:   часто не замечает угрозы, выбирает среди многих похожих ходов, иногда ходит почти случайно;
 *  - medium: всегда выигрывает/блокирует немедленную победу, дальше — оценка «атака + защита»
 *            с небольшим разбросом среди лучших ходов (не видит заранее двойные угрозы);
 *  - hard:   то же + поиск на 3 хода вперёд (альфа-бета по лучшим кандидатам), видит и строит вилки.
 * Кандидаты — только клетки рядом с занятыми. Доска после вызова остаётся без изменений.
 */
export function chooseMove(board: Board, me: Player, options: AiOptions = {}): Cell {
  const rng = options.rng ?? Math.random;
  const radius = sanitizeRadius(options.radius);
  const level = options.level ?? 'medium';
  if (board.size === 0) return { x: 0, y: 0 };

  const opp: Player = me === 'X' ? 'O' : 'X';
  const scored: { c: Cell; score: number; win: boolean; block: boolean }[] = [];
  for (const c of board.candidates(radius)) {
    const attack = evaluate(board, c.x, c.y, me);
    const defence = evaluate(board, c.x, c.y, opp);
    const score = attack.five
      ? WIN_SCORE
      : defence.five
        ? BLOCK_SCORE
        : attack.score + defence.score * DEFENCE_FACTOR;
    scored.push({ c, score, win: attack.five, block: defence.five });
  }
  if (scored.length === 0) return freeCellNearOrigin(board);
  scored.sort((a, b) => b.score - a.score);
  const pick = <T,>(arr: T[]): T => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))] as T;

  const win = scored.find((m) => m.win);
  const block = scored.find((m) => m.block);

  if (level === 'easy') {
    if (win && rng() < 0.7) return win.c;
    if (block && rng() < 0.45) return block.c;
    if (rng() < 0.2) return pick(scored.slice(0, Math.max(8, Math.ceil(scored.length / 2)))).c;
    // не блокируем/не выигрываем «по правилам»: выбираем среди нескольких лучших по обычной оценке
    const rest = scored.filter((m) => !m.win && !m.block);
    const pool = (rest.length > 0 ? rest : scored).slice(0, 6);
    return pick(pool).c;
  }

  if (win) return win.c;
  if (block) return block.c;

  if (level === 'medium') {
    // «невнимательность»: иногда выбирает среди пяти лучших, а не трёх — человеку есть шанс на вилку
    if (rng() < 0.15) return pick(scored.slice(0, 5)).c;
    const best = scored[0]?.score ?? 0;
    const pool = scored.filter((m) => m.score >= best * 0.8).slice(0, 3);
    return pick(pool.length > 0 ? pool : scored.slice(0, 1)).c;
  }

  return searchBest(board, me, scored.slice(0, SEARCH_BREADTH).map((m) => m.c), rng);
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

// ───────────── hard: поиск вперёд ─────────────
const SEARCH_BREADTH = 10;
const SEARCH_DEPTH = 3; // мой ход, ответ соперника, мой ход
const TERMINAL = 1_000_000_000;
const SEARCH_WEIGHT = [0, 1, 10, 100, 2000] as const;

function searchBest(board: Board, me: Player, roots: Cell[], rng: Rng): Cell {
  const opp: Player = me === 'X' ? 'O' : 'X';
  let bestScore = -Infinity;
  let best: Cell[] = [];
  for (const c of roots) {
    if (!board.place(c.x, c.y, me)) continue; // клетка недопустима — ничего не откатываем
    const won = findWinLine(board, c.x, c.y) !== null;
    const score = won ? TERMINAL : -negamax(board, opp, me, SEARCH_DEPTH - 1, -Infinity, Infinity, rng);
    board.undo();
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = [c];
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      best.push(c);
    }
  }
  if (best.length === 0) return roots.find((c) => board.get(c.x, c.y) === null) ?? freeCellNearOrigin(board);
  return best[Math.min(best.length - 1, Math.floor(rng() * best.length))] as Cell;
}

/** Значение позиции для игрока `toMove`, который сейчас ходит. */
function negamax(board: Board, toMove: Player, me: Player, depth: number, alpha: number, beta: number, rng: Rng): number {
  if (depth === 0) return staticEval(board, toMove);
  const other: Player = toMove === 'X' ? 'O' : 'X';
  const cands = board.candidates(2);
  const ranked = cands
    .map((c) => {
      const a = evaluate(board, c.x, c.y, toMove);
      const d = evaluate(board, c.x, c.y, other);
      return { c, s: a.five ? WIN_SCORE : d.five ? BLOCK_SCORE : a.score + d.score * DEFENCE_FACTOR };
    })
    .sort((p, q) => q.s - p.s)
    .slice(0, SEARCH_BREADTH - depth);
  let best = -Infinity;
  for (const { c } of ranked) {
    if (!board.place(c.x, c.y, toMove)) continue; // клетка недопустима — ничего не откатываем
    const won = findWinLine(board, c.x, c.y) !== null;
    const v = won ? TERMINAL + depth : -negamax(board, other, me, depth - 1, -beta, -alpha, rng);
    board.undo();
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best === -Infinity ? 0 : best;
}

/** Статическая оценка позиции для игрока `toMove`: свои окна минус чужие. */
function staticEval(board: Board, toMove: Player): number {
  let total = 0;
  for (const m of board.moves()) {
    for (const [dx, dy] of DIRECTIONS) {
      // окно считаем один раз — от первого занятого его поля в направлении (dx,dy)
      for (let k = 0; k < WIN_LENGTH; k++) {
        const sx = m.x - k * dx;
        const sy = m.y - k * dy;
        let first = true;
        for (let i = 0; i < k; i++) {
          if (board.get(sx + i * dx, sy + i * dy) !== null) { first = false; break; }
        }
        if (!first) continue;
        let own = 0;
        let their = 0;
        for (let i = 0; i < WIN_LENGTH; i++) {
          const v = board.get(sx + i * dx, sy + i * dy);
          if (v === null) continue;
          if (v === toMove) own++; else their++;
        }
        if (own > 0 && their === 0) total += SEARCH_WEIGHT[Math.min(own, 4)] ?? 0;
        else if (their > 0 && own === 0) total -= (SEARCH_WEIGHT[Math.min(their, 4)] ?? 0) * 1.1;
      }
    }
  }
  return total;
}

/** Радиус поиска кандидатов: целое 1..6, иначе по умолчанию 2 (защита от некорректных опций). */
function sanitizeRadius(r: number | undefined): number {
  return typeof r === 'number' && Number.isInteger(r) && r >= 1 && r <= 6 ? r : 2;
}

/** Запасной вариант: ближайшая к (0,0) свободная клетка. Гарантированно свободна. */
function freeCellNearOrigin(board: Board): Cell {
  for (let r = 0; ; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && board.get(dx, dy) === null) return { x: dx, y: dy };
      }
    }
  }
}
