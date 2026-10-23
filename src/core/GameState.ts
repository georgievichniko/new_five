import { Board, isValidCell } from './Board';
import type { Cell, GameView, Move, Player, Status } from './types';
import { findWinLine } from './WinChecker';

export type PlayResult =
  | { ok: true; won: boolean }
  | { ok: false; reason: 'invalid_cell' | 'occupied' | 'game_over' };

/** Состояние партии. X ходит первым. Реализует read-only контракт GameView. */
export class GameState implements GameView {
  readonly board = new Board();
  private _current: Player = 'X';
  private _status: Status = 'playing';
  private _winner: Player | null = null;
  private _winLine: Cell[] | null = null;

  get currentPlayer(): Player {
    return this._current;
  }
  get status(): Status {
    return this._status;
  }
  get winner(): Player | null {
    return this._winner;
  }
  get winLine(): readonly Cell[] | null {
    return this._winLine;
  }
  get lastMove(): Move | null {
    const m = this.board.moves();
    return m.length > 0 ? (m[m.length - 1] ?? null) : null;
  }

  getCell(x: number, y: number): Player | null {
    return this.board.get(x, y);
  }

  moves(): readonly Move[] {
    return this.board.moves();
  }

  /** Ход текущего игрока. Состояние не меняется, если ход недопустим. */
  play(x: number, y: number): PlayResult {
    if (this._status !== 'playing') return { ok: false, reason: 'game_over' };
    if (!isValidCell(x, y)) return { ok: false, reason: 'invalid_cell' };
    if (!this.board.place(x, y, this._current)) return { ok: false, reason: 'occupied' };

    const line = findWinLine(this.board, x, y);
    if (line) {
      this._status = 'won';
      this._winner = this._current;
      this._winLine = line;
      return { ok: true, won: true };
    }
    this._current = this._current === 'X' ? 'O' : 'X';
    return { ok: true, won: false };
  }

  /** Отмена последнего хода (в том числе выигрышного). Возвращает снятый ход или null. */
  undo(): Move | null {
    const last = this.board.undo();
    if (!last) return null;
    this._current = last.player;
    this._status = 'playing';
    this._winner = null;
    this._winLine = null;
    return last;
  }

  /** Полный сброс: поле очищено, снова ходит X. */
  reset(): void {
    this.board.clear();
    this._current = 'X';
    this._status = 'playing';
    this._winner = null;
    this._winLine = null;
  }
}
