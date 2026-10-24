import { describe, expect, it } from 'vitest';
import { GameState } from '../src/core';
import { TurnController, type TurnDeps } from '../src/game/TurnController';

function setup(over: Partial<TurnDeps> = {}) {
  let t = 0;
  const timers: { fn: () => void; at: number; id: number; live: boolean }[] = [];
  const log: string[] = [];
  const deps: TurnDeps = {
    choose: (g) => { const m = g.moves(); const last = m[m.length - 1]!; return { x: last.x, y: last.y + 1 }; },
    delayMs: () => 2000,
    setTimer: (fn, ms) => { const o = { fn, at: t + ms, id: timers.length, live: true }; timers.push(o); return o; },
    clearTimer: (h) => { (h as { live: boolean }).live = false; },
    now: () => t,
    onChange: () => log.push('change'),
    onThinking: (b) => log.push(b ? 'think' : 'idle'),
    onEnd: (w) => log.push('end:' + w),
    ...over,
  };
  const game = new GameState();
  const tc = new TurnController(game, deps);
  const advance = (ms: number) => {
    t += ms;
    for (const o of timers.filter((x) => x.live && x.at <= t)) { o.live = false; o.fn(); }
  };
  return { tc, game, log, advance, timers, setNow: (v: number) => { t = v; } };
}

describe('TurnController', () => {
  it('ответ компьютера приходит только после задержки; ввод блокируется', () => {
    const { tc, game, advance } = setup();
    expect(tc.humanMove(0, 0)).toBe(true);
    expect(tc.isThinking).toBe(true);
    expect(game.moves()).toHaveLength(1);
    expect(tc.humanMove(5, 5)).toBe(false); // во время расчёта нельзя
    advance(1999); expect(game.moves()).toHaveLength(1);
    advance(1); expect(game.moves()).toHaveLength(2);
    expect(tc.isThinking).toBe(false);
    expect(game.currentPlayer).toBe('X');
    expect(tc.humanMove(5, 5)).toBe(true);
  });
  it('время вычисления входит в задержку, а не добавляется сверху', () => {
    let clock = 0;
    const waits: number[] = [];
    const deps: TurnDeps = {
      choose: () => { clock += 1500; return { x: 0, y: 1 }; }, // расчёт «занял» 1500 мс
      delayMs: () => 2000,
      setTimer: (fn, ms) => { waits.push(ms); fn(); return 1; },
      clearTimer: () => {}, now: () => clock, onChange: () => {}, onThinking: () => {}, onEnd: () => {},
    };
    const game = new GameState();
    new TurnController(game, deps).humanMove(0, 0);
    expect(waits).toEqual([500]);
    expect(game.moves()).toHaveLength(2);
  });
  it('занятая клетка и не-свой ход игнорируются', () => {
    const { tc, game, advance } = setup();
    tc.humanMove(0, 0); advance(2000);
    expect(tc.humanMove(0, 0)).toBe(false);
    expect(tc.humanMove(0, 1)).toBe(false); // занята компьютером
    expect(game.moves()).toHaveLength(2);
  });
  it('новая игра отменяет ожидающий ход компьютера', () => {
    const { tc, game, advance, log } = setup();
    tc.humanMove(0, 0);
    tc.newGame();
    advance(5000);
    expect(game.moves()).toHaveLength(0);
    expect(tc.isThinking).toBe(false);
    expect(log.filter((l) => l === 'end:O')).toHaveLength(0);
    expect(tc.humanMove(3, 3)).toBe(true);
  });
  it('победа человека: onEnd, компьютер не отвечает, ходы запрещены', () => {
    const { tc, game, log, advance } = setup({ choose: (g) => { const n = g.moves().length; return { x: n, y: 100 }; } });
    for (let i = 0; i < 4; i++) { tc.humanMove(i, 0); advance(2000); }
    expect(tc.humanMove(4, 0)).toBe(true);
    expect(log).toContain('end:X');
    expect(game.status).toBe('won');
    advance(5000);
    expect(game.moves()).toHaveLength(9);
    expect(tc.humanMove(9, 9)).toBe(false);
  });
  it('победа компьютера: onEnd(O), потом ввод не принимается', () => {
    const seq = [0, 1, 2, 3, 4];
    let k = 0;
    const { tc, game, log, advance } = setup({ choose: () => ({ x: seq[k++]!, y: 50 }) });
    for (let i = 0; i < 5; i++) { tc.humanMove(i * 3, i * 7); advance(2000); }
    expect(log).toContain('end:O');
    expect(game.winner).toBe('O');
    expect(tc.humanMove(99, 99)).toBe(false);
  });
});
