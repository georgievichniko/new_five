// Web Worker: расчёт хода компьютера вне основного потока (UI не подвисает на слабых телефонах).
import { GameState, chooseMove } from '../core';
import type { Level, Player } from '../core';
import type { AiRequest, AiResponse } from './aiRunner';

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<AiRequest>) => void) | null;
  postMessage(m: AiResponse): void;
};

ctx.onmessage = (e) => {
  const { id, moves, me, level } = e.data;
  try {
    const game = new GameState();
    for (const [x, y] of moves) game.play(x, y);
    const cell = chooseMove(game.board, me as Player, { level: level as Level });
    ctx.postMessage({ id, cell });
  } catch (error) {
    ctx.postMessage({ id, error: String(error) });
  }
};
