import { describe, expect, it } from 'vitest';
import { GameState } from '../src/core';
import { AiRunner, type AiRequest, type WorkerLike } from '../src/game/aiRunner';
import { TurnController, type TurnDeps } from '../src/game/TurnController';

function fakeWorker(mode: 'ok' | 'error-reply' | 'throw-on-post' | 'manual') {
  const sent: AiRequest[] = [];
  const w: WorkerLike & { terminated: boolean } = {
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(m) {
      sent.push(m);
      if (mode === 'throw-on-post') throw new Error('x');
      if (mode === 'ok') queueMicrotask(() => w.onmessage?.({ data: { id: m.id, cell: { x: 7, y: 7 } } }));
      if (mode === 'error-reply') queueMicrotask(() => w.onmessage?.({ data: { id: m.id, error: 'boom' } }));
    },
    terminate() { w.terminated = true; },
  };
  return { w, sent };
}

function gameWith(...moves: [number, number][]) {
  const g = new GameState();
  for (const [x, y] of moves) g.play(x, y);
  return g;
}

describe('AiRunner', () => {
  it('без воркера считает сам и возвращает свободную клетку', async () => {
    const r = new AiRunner(null);
    expect(r.usesWorker).toBe(false);
    const g = gameWith([0, 0]);
    const c = await r.choose(g, 'O', 'easy');
    expect(g.getCell(c.x, c.y)).toBeNull();
  });
  it('создание воркера упало → запасной режим', () => {
    const r = new AiRunner(() => { throw new Error('file://'); });
    expect(r.usesWorker).toBe(false);
  });
  it('воркер отвечает: передаются ходы, игрок и уровень', async () => {
    const { w, sent } = fakeWorker('ok');
    const r = new AiRunner(() => w);
    const c = await r.choose(gameWith([0, 0], [1, 0], [0, 1]), 'O', 'hard');
    expect(c).toEqual({ x: 7, y: 7 });
    expect(sent[0]).toMatchObject({ moves: [[0, 0], [1, 0], [0, 1]], me: 'O', level: 'hard' });
  });
  it('ответ с ошибкой → считаем в основном потоке', async () => {
    const { w } = fakeWorker('error-reply');
    const r = new AiRunner(() => w);
    const g = gameWith([0, 0]);
    const c = await r.choose(g, 'O', 'medium');
    expect(g.getCell(c.x, c.y)).toBeNull();
  });
  it('postMessage бросил → воркер отключён, ответ есть', async () => {
    const { w } = fakeWorker('throw-on-post');
    const r = new AiRunner(() => w);
    const g = gameWith([0, 0]);
    const c = await r.choose(g, 'O', 'easy');
    expect(g.getCell(c.x, c.y)).toBeNull();
    expect(r.usesWorker).toBe(false);
    expect(w.terminated).toBe(true);
  });
  it('onerror воркера досчитывает ожидающий запрос', async () => {
    const { w } = fakeWorker('manual');
    const r = new AiRunner(() => w);
    const g = gameWith([0, 0]);
    const p = r.choose(g, 'O', 'easy');
    w.onerror?.(new Error('crash'));
    const c = await p;
    expect(g.getCell(c.x, c.y)).toBeNull();
    expect(r.usesWorker).toBe(false);
  });
});

describe('TurnController с асинхронным выбором хода', () => {
  function setup() {
    let t = 0;
    const timers: { fn: () => void; at: number; live: boolean }[] = [];
    let resolveMove: ((c: { x: number; y: number }) => void) | null = null;
    const deps: TurnDeps = {
      choose: () => new Promise((res) => { resolveMove = res; }),
      delayMs: () => 1000,
      setTimer: (fn, ms) => { const o = { fn, at: t + ms, live: true }; timers.push(o); return o; },
      clearTimer: (h) => { (h as { live: boolean }).live = false; },
      now: () => t,
      onChange: () => undefined,
      onThinking: () => undefined,
      onEnd: () => undefined,
    };
    const game = new GameState();
    const tc = new TurnController(game, deps);
    const advance = (ms: number) => { t += ms; for (const o of timers.filter((x) => x.live && x.at <= t)) { o.live = false; o.fn(); } };
    return { tc, game, advance, resolve: (c: { x: number; y: number }) => resolveMove?.(c) };
  }

  it('ход компьютера появляется после ответа и задержки', async () => {
    const { tc, game, advance, resolve } = setup();
    tc.humanMove(0, 0);
    expect(tc.isThinking).toBe(true);
    resolve({ x: 1, y: 1 });
    await Promise.resolve();
    advance(1000);
    expect(game.moves()).toHaveLength(2);
    expect(tc.isThinking).toBe(false);
  });
  it('если во время расчёта начали новую партию, поздний ответ игнорируется', async () => {
    const { tc, game, advance, resolve } = setup();
    tc.humanMove(0, 0);
    tc.newGame();
    resolve({ x: 1, y: 1 });
    await Promise.resolve();
    advance(5000);
    expect(game.moves()).toHaveLength(0);
  });
  it('отмена во время расчёта: ответ не применяется', async () => {
    const { tc, game, advance, resolve } = setup();
    tc.humanMove(0, 0);
    tc.undo();
    resolve({ x: 1, y: 1 });
    await Promise.resolve();
    advance(5000);
    expect(game.moves()).toHaveLength(0);
  });
});
