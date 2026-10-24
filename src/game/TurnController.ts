import type { Cell, Player } from '../core';
import { GameState } from '../core';

export type GameMode = 'computer' | 'local';

export interface TurnDeps {
  /** Выбор хода компьютера. */
  choose(game: GameState, player: Player): Cell | Promise<Cell>;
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
  /** computer — человек (X) против компьютера; local — двое на одном устройстве. */
  mode: GameMode = 'computer';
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
    if (this.mode === 'local') return this.localMove(x, y);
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

  private localMove(x: number, y: number): boolean {
    if (this.game.status !== 'playing') return false;
    const mover = this.game.currentPlayer;
    const res = this.game.play(x, y);
    if (!res.ok) return false;
    this.deps.onChange();
    if (res.won) this.deps.onEnd(mover);
    return true;
  }

  /**
   * Отмена хода. Local: снимает последний ход. Computer: возвращает очередь человеку
   * (снимает ход компьютера и свой; если компьютер ещё «думает» — только свой).
   */
  undo(): boolean {
    if (this.game.moves().length === 0) return false;
    if (this.mode === 'local') {
      this.game.undo();
      this.deps.onChange();
      return true;
    }
    this.epoch++;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    this.game.undo();
    if (this.game.moves().length > 0 && this.game.currentPlayer !== this.human) {
      this.game.undo();
    }
    this.setThinking(false);
    this.deps.onChange();
    return true;
  }

  /** Продолжить восстановленную партию: если сейчас очередь компьютера — он ходит. */
  resume(): void {
    if (
      this.mode === 'computer' &&
      this.game.status === 'playing' &&
      this.game.currentPlayer === this.computer &&
      !this.thinking
    ) {
      this.scheduleComputer();
    }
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
    const chosen = this.deps.choose(this.game, this.computer);
    const apply = (move: Cell): void => {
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
    };
    if (chosen instanceof Promise) {
      void chosen.then((move) => {
        // Пока считали, партию могли отменить/начать заново.
        if (epoch !== this.epoch || this.game.status !== 'playing') return;
        apply(move);
      });
    } else {
      apply(chosen);
    }
  }

  private setThinking(on: boolean): void {
    if (this.thinking === on) return;
    this.thinking = on;
    this.deps.onThinking(on);
  }
}
