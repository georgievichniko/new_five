import type { Cell, Move, Player } from './types';

/** Бесконечное поле: хранятся только занятые клетки. */
export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isValidCell(x: number, y: number): boolean {
  return Number.isSafeInteger(x) && Number.isSafeInteger(y);
}

export class Board {
  private readonly cells = new Map<string, Player>();
  private readonly history: Move[] = [];

  get(x: number, y: number): Player | null {
    return this.cells.get(cellKey(x, y)) ?? null;
  }

  isEmpty(x: number, y: number): boolean {
    return this.cells.get(cellKey(x, y)) === undefined;
  }

  /** Ставит символ. Возвращает false, если клетка некорректна или занята. */
  place(x: number, y: number, player: Player): boolean {
    if (!isValidCell(x, y) || !this.isEmpty(x, y)) return false;
    this.cells.set(cellKey(x, y), player);
    this.history.push({ x, y, player });
    return true;
  }

  /** Снимает последний поставленный символ (нужно для перебора ИИ). */
  undo(): Move | null {
    const last = this.history.pop();
    if (!last) return null;
    this.cells.delete(cellKey(last.x, last.y));
    return last;
  }

  moves(): readonly Move[] {
    return this.history;
  }

  get size(): number {
    return this.history.length;
  }

  clear(): void {
    this.cells.clear();
    this.history.length = 0;
  }

  /** Все пустые клетки в пределах `radius` (по Чебышёву) от занятых. Без дублей. */
  candidates(radius: number): Cell[] {
    const seen = new Set<string>();
    const out: Cell[] = [];
    for (const m of this.history) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          const x = m.x + dx;
          const y = m.y + dy;
          const k = cellKey(x, y);
          if (seen.has(k) || this.cells.has(k)) continue;
          seen.add(k);
          out.push({ x, y });
        }
      }
    }
    return out;
  }
}
