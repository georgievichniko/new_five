// Запуск расчёта хода компьютера: в Web Worker, а при любой проблеме — в основном потоке.
import { chooseMove } from '../core';
import type { Cell, GameState, Level, Player } from '../core';

export interface AiRequest { id: number; moves: [number, number][]; me: Player; level: Level }
export interface AiResponse { id: number; cell?: Cell; error?: string }

/** Минимум от Worker, который нам нужен (для подмены в тестах). */
export interface WorkerLike {
  onmessage: ((e: { data: AiResponse }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage(m: AiRequest): void;
  terminate(): void;
}

const WORKER_TIMEOUT_MS = 10_000;

export class AiRunner {
  private worker: WorkerLike | null;
  private nextId = 1;
  private readonly pending = new Map<number, { game: GameState; me: Player; level: Level; resolve: (c: Cell) => void; timer: ReturnType<typeof setTimeout> }>();

  constructor(createWorker: (() => WorkerLike) | null) {
    this.worker = null;
    if (createWorker) {
      try {
        const w = createWorker();
        w.onmessage = (e) => this.onMessage(e.data);
        w.onerror = () => this.failWorker();
        this.worker = w;
      } catch {
        this.worker = null; // например file://, старый браузер, сборка без воркера
      }
    }
  }

  get usesWorker(): boolean {
    return this.worker !== null;
  }

  /** Ход для `me`. Никогда не отклоняется: при сбое воркера считает в основном потоке. */
  choose(game: GameState, me: Player, level: Level): Promise<Cell> {
    if (!this.worker) return Promise.resolve(this.local(game, me, level));
    const id = this.nextId++;
    const moves = game.moves().map((m) => [m.x, m.y] as [number, number]);
    return new Promise<Cell>((resolve) => {
      const timer = setTimeout(() => this.failWorker(), WORKER_TIMEOUT_MS);
      this.pending.set(id, { game, me, level, resolve, timer });
      try {
        this.worker?.postMessage({ id, moves, me, level });
      } catch {
        this.failWorker();
      }
    });
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
  }

  private onMessage(res: AiResponse): void {
    const p = this.pending.get(res.id);
    if (!p) return;
    this.pending.delete(res.id);
    clearTimeout(p.timer);
    if (res.cell) p.resolve(res.cell);
    else p.resolve(this.local(p.game, p.me, p.level));
  }

  /** Воркер сломался: отключаем его и досчитываем ожидающие запросы в основном потоке. */
  private failWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    const items = [...this.pending.values()];
    this.pending.clear();
    for (const p of items) {
      clearTimeout(p.timer);
      p.resolve(this.local(p.game, p.me, p.level));
    }
  }

  private local(game: GameState, me: Player, level: Level): Cell {
    return chooseMove(game.board, me, { level });
  }
}

/** Фабрика настоящего воркера. Бросает исключение там, где воркер недоступен. */
export function createBrowserWorker(): WorkerLike {
  const w = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
  return w as unknown as WorkerLike;
}
