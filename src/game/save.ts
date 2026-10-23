// src/game/save.ts
// Сохранение незавершённой партии (требование Яндекс Игр 1.9: прогресс не теряется
// при обновлении страницы и смене ориентации). Чистые функции — хранилище подставляется снаружи.
import { GameState, isValidCell } from '../core';
import type { GameView } from '../core';
import type { Level } from '../core';
import type { GameMode } from './TurnController';

export const SAVE_KEY = 'five.save';
const MAX_MOVES = 5000;

export interface SaveData {
  v: 1;
  mode: GameMode;
  level: Level;
  moves: [number, number][];
}

export function serializeGame(game: GameView, mode: GameMode, level: Level): string {
  const data: SaveData = {
    v: 1,
    mode,
    level,
    moves: game.moves().map((m) => [m.x, m.y] as [number, number]),
  };
  return JSON.stringify(data);
}

/** Разбор сохранения. Любая некорректность → null (сохранение игнорируется). */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1) return null;
  if (v.mode !== 'computer' && v.mode !== 'local') return null;
  if (v.level !== 'easy' && v.level !== 'medium' && v.level !== 'hard') return null;
  if (!Array.isArray(v.moves) || v.moves.length > MAX_MOVES) return null;
  const moves: [number, number][] = [];
  for (const item of v.moves) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const [x, y] = item as unknown[];
    if (typeof x !== 'number' || typeof y !== 'number' || !isValidCell(x, y)) return null;
    moves.push([x, y]);
  }
  return { v: 1, mode: v.mode, level: v.level, moves };
}

/**
 * Воспроизводит ходы в пустой партии. true — партия восстановлена и не закончена;
 * false — сохранение негодно (игра сброшена в пустую).
 */
export function restoreInto(game: GameState, data: SaveData): boolean {
  game.reset();
  if (data.moves.length === 0) return false;
  for (const [x, y] of data.moves) {
    const res = game.play(x, y);
    if (!res.ok) {
      game.reset();
      return false;
    }
  }
  if (game.status !== 'playing') {
    game.reset();
    return false;
  }
  if (data.mode === 'computer' && game.moves()[0]?.player !== 'X') {
    game.reset();
    return false;
  }
  return true;
}
