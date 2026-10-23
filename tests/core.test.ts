import { describe, expect, it } from 'vitest';
import { Board, GameState, cellKey, chooseMove, findWinLine } from '../src/core';
import type { Player } from '../src/core';

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function boardWith(stones: [number, number, Player][]): Board {
  const b = new Board();
  for (const [x, y, p] of stones) expect(b.place(x, y, p)).toBe(true);
  return b;
}
const line = (n: number, dx: number, dy: number, ox = 0, oy = 0): [number, number, Player][] =>
  Array.from({ length: n }, (_, i) => [ox + i * dx, oy + i * dy, 'X']);

describe('Board', () => {
  it('ключи клеток не пересекаются', () => {
    expect(cellKey(1, 23)).not.toBe(cellKey(12, 3));
    expect(cellKey(-1, 2)).not.toBe(cellKey(1, -2));
  });
  it('нельзя ставить на занятую клетку и в нецелые/небезопасные координаты', () => {
    const b = new Board();
    expect(b.place(0, 0, 'X')).toBe(true);
    expect(b.place(0, 0, 'O')).toBe(false);
    expect(b.get(0, 0)).toBe('X');
    expect(b.place(0.5, 1, 'X')).toBe(false);
    expect(b.place(NaN, 1, 'X')).toBe(false);
    expect(b.place(Infinity, 1, 'X')).toBe(false);
    expect(b.size).toBe(1);
  });
  it('большие и отрицательные координаты работают', () => {
    const b = new Board();
    expect(b.place(-1_000_000, 2_000_000, 'O')).toBe(true);
    expect(b.get(-1_000_000, 2_000_000)).toBe('O');
    expect(b.get(1_000_000, -2_000_000)).toBeNull();
  });
  it('candidates: без дублей, без занятых, в радиусе', () => {
    const b = boardWith([[0, 0, 'X'], [1, 0, 'O']]);
    const c = b.candidates(2);
    expect(new Set(c.map((p) => cellKey(p.x, p.y))).size).toBe(c.length);
    expect(c.some((p) => (p.x === 0 && p.y === 0) || (p.x === 1 && p.y === 0))).toBe(false);
    expect(c.every((p) => p.x >= -2 && p.x <= 3 && p.y >= -2 && p.y <= 2)).toBe(true);
  });
  it('undo снимает последний ход', () => {
    const b = boardWith([[0, 0, 'X'], [1, 0, 'O']]);
    expect(b.undo()).toEqual({ x: 1, y: 0, player: 'O' });
    expect(b.get(1, 0)).toBeNull();
    expect(b.size).toBe(1);
  });
});

describe('WinChecker', () => {
  const dirs: [string, number, number][] = [['горизонталь', 1, 0], ['вертикаль', 0, 1], ['диагональ ↘', 1, 1], ['диагональ ↗', 1, -1]];
  for (const [name, dx, dy] of dirs) {
    it(`5 подряд: ${name}, победа на любой позиции хода (конец и середина)`, () => {
      for (const last of [0, 2, 4]) {
        const stones = line(5, dx, dy, -3, 7);
        const b = new Board();
        stones.forEach(([x, y, p], i) => { if (i !== last) b.place(x, y, p); });
        const [lx, ly] = stones[last] as [number, number, Player];
        expect(findWinLine(b, lx, ly)).toBeNull(); // 4 из 5 — ещё нет победы
        b.place(lx, ly, 'X');
        const w = findWinLine(b, lx, ly);
        expect(w).not.toBeNull();
        expect(w).toHaveLength(5);
      }
    });
    it(`4 подряд не победа, дырка не победа: ${name}`, () => {
      const four = boardWith(line(4, dx, dy));
      expect(findWinLine(four, 0, 0)).toBeNull();
      const gap = boardWith([...line(2, dx, dy), ...line(3, dx, dy, 3 * dx, 3 * dy)]);
      expect(findWinLine(gap, 0, 0)).toBeNull();
      expect(findWinLine(gap, 4 * dx, 4 * dy)).toBeNull();
    });
    it(`6 и 7 подряд — победа, линия целиком: ${name}`, () => {
      for (const n of [6, 7]) {
        const b = boardWith(line(n, dx, dy));
        expect(findWinLine(b, 0, 0)).toHaveLength(n);
      }
    });
  }
  it('чужой символ внутри линии обрывает её', () => {
    const b = boardWith([...line(2, 1, 0), [2, 0, 'O'], ...line(3, 1, 0, 3, 0)]);
    expect(findWinLine(b, 0, 0)).toBeNull();
    expect(findWinLine(b, 4, 0)).toBeNull();
  });
  it('пересекающиеся линии: берётся длиннейшая', () => {
    const b = boardWith([...line(5, 1, 0, -2, 0), ...line(4, 0, 1, 0, 1)]);
    expect(findWinLine(b, 0, 0)).toHaveLength(5);
  });
  it('пустая клетка — null', () => {
    expect(findWinLine(new Board(), 0, 0)).toBeNull();
  });
});

describe('GameState', () => {
  it('X ходит первым, ходы чередуются', () => {
    const g = new GameState();
    expect(g.currentPlayer).toBe('X');
    g.play(0, 0); expect(g.currentPlayer).toBe('O');
    g.play(1, 0); expect(g.currentPlayer).toBe('X');
    expect(g.lastMove).toEqual({ x: 1, y: 0, player: 'O' });
  });
  it('недопустимый ход не меняет состояние', () => {
    const g = new GameState();
    g.play(0, 0);
    expect(g.play(0, 0)).toEqual({ ok: false, reason: 'occupied' });
    expect(g.play(0.5, 0)).toEqual({ ok: false, reason: 'invalid_cell' });
    expect(g.currentPlayer).toBe('O');
    expect(g.moves()).toHaveLength(1);
  });
  function playToWin(g: GameState) {
    for (let i = 0; i < 4; i++) { g.play(i, 0); g.play(i, 5); }
    return g.play(4, 0);
  }
  it('победа: статус, победитель, линия; дальше ходы запрещены', () => {
    const g = new GameState();
    expect(playToWin(g)).toEqual({ ok: true, won: true });
    expect(g.status).toBe('won');
    expect(g.winner).toBe('X');
    expect(g.winLine).toHaveLength(5);
    const before = g.moves().length;
    expect(g.play(10, 10)).toEqual({ ok: false, reason: 'game_over' });
    expect(g.moves()).toHaveLength(before);
    expect(g.currentPlayer).toBe('X');
  });
  it('reset полностью очищает партию', () => {
    const g = new GameState();
    playToWin(g);
    g.reset();
    expect(g.status).toBe('playing');
    expect(g.winner).toBeNull();
    expect(g.winLine).toBeNull();
    expect(g.lastMove).toBeNull();
    expect(g.moves()).toHaveLength(0);
    expect(g.currentPlayer).toBe('X');
    expect(g.getCell(0, 0)).toBeNull();
    expect(g.play(0, 0)).toEqual({ ok: true, won: false });
  });
});

describe('AI (средний)', () => {
  const rng = () => 0;
  it('пустая доска — центр', () => {
    expect(chooseMove(new Board(), 'O', { rng })).toEqual({ x: 0, y: 0 });
  });
  it('выигрывает сразу, если может (в каждом из 4 направлений)', () => {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
      const stones: [number, number, Player][] = [];
      for (let i = 0; i < 4; i++) stones.push([i * dx, i * dy, 'O']);
      // чужие символы не мешают, но стоят рядом
      stones.push([0, 9, 'X'], [1, 9, 'X'], [2, 9, 'X']);
      const b = boardWith(stones);
      const m = chooseMove(b, 'O', { rng });
      b.place(m.x, m.y, 'O');
      expect(findWinLine(b, m.x, m.y)).not.toBeNull();
    }
  });
  it('победа важнее блокировки', () => {
    const b = boardWith([
      ...[0, 1, 2, 3].map((i): [number, number, Player] => [i, 0, 'O']),
      ...[0, 1, 2, 3].map((i): [number, number, Player] => [i, 3, 'X']),
    ]);
    const m = chooseMove(b, 'O', { rng });
    b.place(m.x, m.y, 'O');
    expect(findWinLine(b, m.x, m.y)).not.toBeNull();
  });
  it('блокирует четвёрку: после хода ИИ у X нет выигрышной клетки (закрытая и с дыркой)', () => {
    const cases: [number, number, Player][][] = [
      [[0, 0, 'X'], [1, 0, 'X'], [2, 0, 'X'], [3, 0, 'X'], [-1, 0, 'O']], // закрытая слева
      [[0, 0, 'X'], [1, 0, 'X'], [3, 0, 'X'], [4, 0, 'X']], // X X _ X X
      [[0, 0, 'X'], [0, 1, 'X'], [0, 2, 'X'], [0, 3, 'X'], [0, -1, 'O']], // закрытая сверху
    ];
    for (const stones of cases) {
      const b = boardWith(stones);
      const m = chooseMove(b, 'O', { rng });
      expect(b.place(m.x, m.y, 'O')).toBe(true);
      for (const c of b.candidates(2)) {
        b.place(c.x, c.y, 'X');
        expect(findWinLine(b, c.x, c.y)).toBeNull();
        b.undo();
      }
    }
  });
  it('открытая четвёрка: ИИ занимает один из концов (проиграть всё равно неизбежно)', () => {
    const b = boardWith([[0, 0, 'X'], [1, 0, 'X'], [2, 0, 'X'], [3, 0, 'X']]);
    const m = chooseMove(b, 'O', { rng });
    expect([-1, 4]).toContain(m.x);
    expect(m.y).toBe(0);
  });
  it('блокирует тройку, не бросая её ради бессмысленного хода вдали', () => {
    const b = boardWith([[0, 0, 'X'], [1, 0, 'X'], [2, 0, 'X'], [0, 5, 'O']]);
    const m = chooseMove(b, 'O', { rng });
    expect(Math.abs(m.y)).toBeLessThanOrEqual(1);
    expect([-1, 3]).toContain(m.x);
  });
  it('не ходит на занятые клетки и далеко от камней', () => {
    const b = boardWith([[0, 0, 'X'], [1, 1, 'O'], [2, 2, 'X']]);
    for (let s = 1; s <= 20; s++) {
      const m = chooseMove(b, 'O', { rng: mulberry32(s) });
      expect(b.get(m.x, m.y)).toBeNull();
      expect(m.x).toBeGreaterThanOrEqual(-2); expect(m.x).toBeLessThanOrEqual(4);
      expect(m.y).toBeGreaterThanOrEqual(-2); expect(m.y).toBeLessThanOrEqual(4);
    }
  });
  it('доска не изменяется ходом ИИ', () => {
    const b = boardWith([[0, 0, 'X'], [1, 0, 'O']]);
    chooseMove(b, 'X', { rng });
    expect(b.size).toBe(2);
  });
  it('детерминирован при одинаковом rng', () => {
    const b = boardWith([[0, 0, 'X']]);
    expect(chooseMove(b, 'O', { rng: mulberry32(7) })).toEqual(chooseMove(b, 'O', { rng: mulberry32(7) }));
  });
});

describe('Уровни ИИ', () => {
  const blockPos = (): Board => boardWith([[0, 0, 'X'], [1, 0, 'X'], [2, 0, 'X'], [3, 0, 'X'], [-1, 0, 'O']]);
  const winPos = (): Board => boardWith([[0, 0, 'O'], [1, 0, 'O'], [2, 0, 'O'], [3, 0, 'O'], [0, 5, 'X'], [1, 5, 'X']]);
  const rate = (level: 'easy' | 'medium' | 'hard', mk: () => Board, ok: (x: number, y: number) => boolean, n = 200) => {
    let hits = 0;
    for (let s = 1; s <= n; s++) {
      const m = chooseMove(mk(), 'O', { level, rng: mulberry32(s) });
      if (ok(m.x, m.y)) hits++;
    }
    return hits / n;
  };
  it('medium и hard всегда блокируют четвёрку и всегда выигрывают сразу', () => {
    for (const level of ['medium', 'hard'] as const) {
      expect(rate(level, blockPos, (x, y) => x === 4 && y === 0, 30)).toBe(1);
      expect(rate(level, winPos, (x, y) => y === 0 && (x === -1 || x === 4), 30)).toBe(1);
    }
  });
  it('easy ошибается: блокирует четвёрку не всегда, но и не никогда', () => {
    const r = rate('easy', blockPos, (x, y) => x === 4 && y === 0);
    expect(r).toBeGreaterThan(0.1);
    expect(r).toBeLessThan(0.7);
  });
  it('easy иногда упускает победу в один ход, но чаще берёт', () => {
    const r = rate('easy', winPos, (x, y) => y === 0 && (x === -1 || x === 4));
    expect(r).toBeGreaterThan(0.5);
    expect(r).toBeLessThan(1);
  });
  it('все уровни ходят только на пустые клетки рядом с камнями', () => {
    const b = boardWith([[0, 0, 'X'], [1, 1, 'O'], [2, 2, 'X'], [0, 2, 'O']]);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (let s = 1; s <= 15; s++) {
        const m = chooseMove(b, 'X', { level, rng: mulberry32(s) });
        expect(b.get(m.x, m.y)).toBeNull();
        expect(Math.abs(m.x - 1)).toBeLessThanOrEqual(4);
        expect(Math.abs(m.y - 1)).toBeLessThanOrEqual(4);
      }
      expect(b.size).toBe(4);
    }
  });
  it('hard ставит открытую вилку, когда она есть: 3 в ряд с двумя открытыми концами создаёт «открытую четвёрку» и выигрывает', () => {
    // X: ряд из трёх с обеих сторон свободно, O не мешает. hard должен вести к победе быстрее, чем за 6 своих ходов.
    const g = new GameState();
    g.play(0, 0); g.play(0, 5); g.play(1, 0); g.play(1, 5); g.play(2, 0); g.play(7, 9);
    const t0 = performance.now();
    const m = chooseMove(g.board, 'X', { level: 'hard', rng: mulberry32(1) });
    expect(performance.now() - t0).toBeLessThan(1500);
    expect([-1, 3]).toContain(m.x);
    expect(m.y).toBe(0);
  });
});

describe('Партии целиком (дымовые)', () => {
  function playGame(lx: 'easy' | 'medium' | 'hard', lo: 'easy' | 'medium' | 'hard', seed: number, cap = 300) {
    const g = new GameState();
    const rng = mulberry32(seed);
    let n = 0;
    while (g.status === 'playing' && n < cap) {
      const m = chooseMove(g.board, g.currentPlayer, { rng, level: g.currentPlayer === 'X' ? lx : lo });
      expect(g.play(m.x, m.y).ok).toBe(true);
      n++;
    }
    return g;
  }
  it('любые пары уровней: ходы допустимы, победитель всегда с линией 5+ (если партия закончилась)', () => {
    const lv = ['easy', 'medium', 'hard'] as const;
    for (const a of lv) for (const b of lv) {
      if (a === 'hard' && b === 'hard') continue; // дорого по времени, покрыто ниже
      const g = playGame(a, b, 11);
      if (g.status === 'won') expect(g.winLine!.length).toBeGreaterThanOrEqual(5);
    }
  });
  it('порядок силы: medium побеждает easy, hard побеждает medium (по партиям с обеих сторон)', () => {
    const score = (a: 'medium' | 'hard', b: 'easy' | 'medium', games: number) => {
      let wins = 0;
      for (let s = 1; s <= games; s++) {
        const g1 = playGame(a, b, s); if (g1.winner === 'X') wins++;
        const g2 = playGame(b, a, 700 + s); if (g2.winner === 'O') wins++;
      }
      return wins / (2 * games);
    };
    expect(score('medium', 'easy', 8)).toBeGreaterThanOrEqual(0.8);
    expect(score('hard', 'medium', 4)).toBeGreaterThanOrEqual(0.75);
  }, 120_000);
  it('ИИ (O, medium) почти всегда побеждает случайного соперника рядом с камнями', () => {
    let aiWins = 0;
    const games = 40;
    for (let seed = 1; seed <= games; seed++) {
      const g = new GameState();
      const rng = mulberry32(1000 + seed);
      let n = 0;
      while (g.status === 'playing' && n < 300) {
        if (g.currentPlayer === 'X') {
          const c = g.board.size === 0 ? [{ x: 0, y: 0 }] : g.board.candidates(2);
          const pick = c[Math.floor(rng() * c.length)]!;
          g.play(pick.x, pick.y);
        } else {
          const m = chooseMove(g.board, 'O', { rng, level: 'medium' });
          g.play(m.x, m.y);
        }
        n++;
      }
      if (g.winner === 'O') aiWins++;
    }
    expect(aiWins / games).toBeGreaterThanOrEqual(0.9);
  });
});

// ── Тесты по результатам независимого ревью (ChatGPT, задание C), проверены запуском ──
describe('Ревью: устойчивость', () => {
  it('победа у границы безопасных целых не зависает (предупреждение GPT не подтвердилось)', () => {
    const b = new Board();
    for (let x = Number.MAX_SAFE_INTEGER - 4; x <= Number.MAX_SAFE_INTEGER; x++) expect(b.place(x, 0, 'X')).toBe(true);
    expect(findWinLine(b, Number.MAX_SAFE_INTEGER, 0)).toHaveLength(5);
    expect(b.place(Number.MAX_SAFE_INTEGER + 1, 0, 'X')).toBe(false);
  });
  it('некорректный radius (0.5, 0, -1, NaN, 99) не портит доску и не даёт занятую клетку', () => {
    for (const radius of [0.5, 0, -1, NaN, 99]) {
      for (const level of ['easy', 'medium', 'hard'] as const) {
        const b = boardWith([[0, 0, 'X'], [1, 0, 'O']]);
        const before = JSON.stringify(b.moves());
        const m = chooseMove(b, 'X', { level, radius, rng: () => 0 });
        expect(JSON.stringify(b.moves())).toBe(before);
        expect(b.get(m.x, m.y)).toBeNull();
      }
    }
  });
  it('все уровни сохраняют полную историю ходов и содержимое клеток', () => {
    const b = boardWith([[-2, 1, 'X'], [0, 1, 'O'], [3, -1, 'X']]);
    const before = [...b.moves()];
    for (const level of ['easy', 'medium', 'hard'] as const) {
      chooseMove(b, 'O', { level, rng: () => 0 });
      expect([...b.moves()]).toEqual(before);
      for (const m of before) expect(b.get(m.x, m.y)).toBe(m.player);
    }
  });
  it('hard на малых позициях выбирает свободную клетку', () => {
    for (const stones of [[], [[0, 0, 'X']], [[0, 0, 'X'], [1, 0, 'O']]] as [number, number, Player][][]) {
      const b = boardWith(stones);
      const m = chooseMove(b, 'X', { level: 'hard', rng: () => 0 });
      expect(Number.isSafeInteger(m.x) && Number.isSafeInteger(m.y)).toBe(true);
      expect(b.get(m.x, m.y)).toBeNull();
      expect(b.size).toBe(stones.length);
    }
  });
  it('Board: несколько undo подряд, затем place; candidates на пустой доске', () => {
    const b = boardWith([[-1, 0, 'X'], [0, 0, 'O'], [1, 0, 'X']]);
    expect(b.undo()).toEqual({ x: 1, y: 0, player: 'X' });
    expect(b.undo()).toEqual({ x: 0, y: 0, player: 'O' });
    expect(b.undo()).toEqual({ x: -1, y: 0, player: 'X' });
    expect(b.undo()).toBeNull();
    expect(b.size).toBe(0);
    expect(b.candidates(2)).toEqual([]);
    expect(b.place(5, 5, 'O')).toBe(true);
    expect(b.moves()).toEqual([{ x: 5, y: 5, player: 'O' }]);
  });
  it('GameState: запрещённый ход после победы не меняет ни одного поля', () => {
    const g = new GameState();
    for (let x = 0; x < 4; x++) { g.play(x, 0); g.play(x, 5); }
    g.play(4, 0);
    const snap = JSON.stringify({ c: g.currentPlayer, s: g.status, w: g.winner, l: g.winLine, m: g.moves() });
    expect(g.play(100, 100)).toEqual({ ok: false, reason: 'game_over' });
    expect(JSON.stringify({ c: g.currentPlayer, s: g.status, w: g.winner, l: g.winLine, m: g.moves() })).toBe(snap);
  });
});
