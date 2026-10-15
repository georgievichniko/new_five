// Контракт ядра для UI (см. docs/GPT_PROMPTS.md). Реализация ядра — отдельная ветка.
export type Player = 'X' | 'O';
export interface Cell { x: number; y: number }
export interface Move extends Cell { player: Player }
export type Status = 'playing' | 'won';
export interface GameView {
  readonly currentPlayer: Player;
  readonly status: Status;
  readonly winner: Player | null;
  readonly winLine: readonly Cell[] | null;
  readonly lastMove: Move | null;
  getCell(x: number, y: number): Player | null;
  moves(): readonly Move[];
}
