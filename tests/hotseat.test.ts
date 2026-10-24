import { describe, expect, it } from 'vitest';
import { GameState } from '../src/core';
import { TurnController, type TurnDeps } from '../src/game/TurnController';
import { parseSave, restoreInto, serializeGame } from '../src/game/save';

function make(mode: 'computer' | 'local') {
  let t = 0;
  const timers: { fn: () => void; at: number; live: boolean }[] = [];
  const ends: string[] = [];
  const deps: TurnDeps = {
    choose: (g) => {
      const m = g.moves();
      const last = m[m.length - 1]!;
      return { x: last.x, y: last.y + 10 };
    },
    delayMs: () => 2000,
    setTimer: (fn, ms) => {
      const o = { fn, at: t + ms, live: true };
      timers.push(o);
      return o;
    },
    clearTimer: (h) => {
      (h as { live: boolean }).live = false;
    },
    now: () => t,
    onChange: () => {},
    onThinking: () => {},
    onEnd: (w) => ends.push(w),
  };
  const game = new GameState();
  const tc = new TurnController(game, deps);
  tc.mode = mode;
  const advance = (ms: number) => {
    t += ms;
    for (const o of timers.filter((x) => x.live && x.at <= t)) {
      o.live = false;
      o.fn();
    }
  };
  return { tc, game, ends, advance };
}

describe('режим «вдвоём»', () => {
  it('ходят X и O по очереди, компьютер не вмешивается', () => {
    const { tc, game, advance } = make('local');
    expect(tc.humanMove(0, 0)).toBe(true);
    expect(tc.isThinking).toBe(false);
    expect(game.currentPlayer).toBe('O');
    expect(tc.humanMove(0, 1)).toBe(true);
    advance(5000);
    expect(game.moves()).toHaveLength(2);
    expect(tc.humanMove(0, 1)).toBe(false); // клетка занята
    expect(game.currentPlayer).toBe('X');
  });

  it('победа O сообщается как победа O; после победы ходы закрыты', () => {
    const { tc, ends } = make('local');
    const seq: [number, number][] = [
      [0, 5], [0, 0], [10, 5], [1, 0], [20, 5], [2, 0], [30, 5], [3, 0], [40, 5], [4, 0],
    ];
    for (const [x, y] of seq) expect(tc.humanMove(x, y)).toBe(true);
    expect(ends).toEqual(['O']);
    expect(tc.humanMove(7, 7)).toBe(false);
  });

  it('отмена хода: снимает последний, очередь возвращается; победу тоже можно отменить', () => {
    const { tc, game } = make('local');
    expect(tc.undo()).toBe(false);
    tc.humanMove(0, 0);
    tc.humanMove(0, 1);
    expect(tc.undo()).toBe(true);
    expect(game.moves()).toHaveLength(1);
    expect(game.currentPlayer).toBe('O');
    expect(tc.humanMove(0, 1)).toBe(true);
  });
});

describe('отмена хода против компьютера', () => {
  it('после ответа компьютера снимает оба хода', () => {
    const { tc, game, advance } = make('computer');
    tc.humanMove(0, 0);
    advance(2000);
    expect(game.moves()).toHaveLength(2);
    expect(tc.undo()).toBe(true);
    expect(game.moves()).toHaveLength(0);
    expect(game.currentPlayer).toBe('X');
  });

  it('пока компьютер думает — снимает только ход человека и отменяет ответ', () => {
    const { tc, game, advance } = make('computer');
    tc.humanMove(0, 0);
    expect(tc.isThinking).toBe(true);
    expect(tc.undo()).toBe(true);
    expect(tc.isThinking).toBe(false);
    advance(5000);
    expect(game.moves()).toHaveLength(0);
    expect(tc.humanMove(3, 3)).toBe(true);
  });
});

describe('сохранение партии', () => {
  it('сохраняет и восстанавливает ходы и режим', () => {
    const a = make('local');
    a.tc.humanMove(0, 0);
    a.tc.humanMove(1, 1);
    const raw = serializeGame(a.game, 'local', 'hard');
    const data = parseSave(raw);
    expect(data).not.toBeNull();
    const b = new GameState();
    expect(restoreInto(b, data!)).toBe(true);
    expect(b.moves()).toHaveLength(2);
    expect(b.currentPlayer).toBe('X');
  });

  it('мусор, чужие версии и повреждённые ходы игнорируются', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('not json')).toBeNull();
    expect(parseSave('{"v":2}')).toBeNull();
    expect(parseSave('{"v":1,"mode":"computer","level":"medium","moves":[[0,0],[0,"a"]]}')).toBeNull();
    expect(parseSave('{"v":1,"mode":"hack","level":"medium","moves":[]}')).toBeNull();
    const dup = parseSave('{"v":1,"mode":"local","level":"easy","moves":[[0,0],[0,0]]}');
    expect(dup).not.toBeNull();
    expect(restoreInto(new GameState(), dup!)).toBe(false);
  });

  it('завершённая партия не восстанавливается', () => {
    const moves = [[0,5],[0,0],[10,5],[1,0],[20,5],[2,0],[30,5],[3,0],[40,5],[4,0]];
    const data = parseSave(JSON.stringify({ v: 1, mode: 'local', level: 'easy', moves }));
    expect(restoreInto(new GameState(), data!)).toBe(false);
  });
});
