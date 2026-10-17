import type { Cell, Player } from '../core';
import { GameState } from '../core';

export interface TurnDeps {
  /** Выбор хода компьютера. */
  choose(game: GameState, player: Player): Cell;
  /** Желаемая общая задержка ответа компьютера, мс (1000–3000). Только поведение UI. */
  delayMs(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  now(): number;
  /** Состояние партии изменилось — перерисовать. */
  onChange(): void;
  /** Компьютер начал/закончил «думать» (блокировка ввода человека). */
  onThinking(thinking: boolean): void;
  /** Партия закончилась победой. */
  onEnd(winner: Player): void;
}

/**
 * Управляет очерёдностью: человек — X (ходит первым), компьютер — O.
 * Задержка хода компьютера включает время вычисления (не прибавляется сверху).
 */
export class TurnController {
  readonly human: Player = 'X';
  readonly computer: Player = 'O';
  private timer: unknown = null;
  private thinking = false;
  private epoch = 0;

  constructor(
    readonly game: GameState,
    private readonly deps: TurnDeps,
  ) {}

  get isThinking(): boolean {
    return this.thinking;
  }

  /** Ход человека. false — ход проигнорирован (не его очередь, идёт расчёт, клетка занята, партия окончена). */
  humanMove(x: number, y: number): boolean {
    if (this.thinking || this.game.status !== 'playing' || this.game.currentPlayer !== this.human) {
      return false;
    }
    const res = this.game.play(x, y);
    if (!res.ok) return false;
    this.deps.onChange();
    if (res.won) {
      this.deps.onEnd(this.human);
      return true;
    }
    this.scheduleComputer();
    return true;
  }

  newGame(): void {
    this.epoch++;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    this.setThinking(false);
    this.game.reset();
    this.deps.onChange();
  }

  destroy(): void {
    this.epoch++;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    this.thinking = false;
  }

  private scheduleComputer(): void {
    const epoch = this.epoch;
    this.setThinking(true);
    const started = this.deps.now();
    const move = this.deps.choose(this.game, this.computer);
    const wait = Math.max(0, this.deps.delayMs() - (this.deps.now() - started));
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      if (epoch !== this.epoch || this.game.status !== 'playing') return;
      const res = this.game.play(move.x, move.y);
      this.setThinking(false);
      if (!res.ok) return;
      this.deps.onChange();
      if (res.won) this.deps.onEnd(this.computer);
    }, wait);
  }

  private setThinking(on: boolean): void {
    if (this.thinking === on) return;
    this.thinking = on;
    this.deps.onThinking(on);
  }
}
