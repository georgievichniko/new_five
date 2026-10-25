// Прогон партий компьютер против компьютера: сила уровней и время хода.
// Запуск: npx esbuild tools/sim.ts --bundle --platform=node --format=esm --outfile=/tmp/sim.mjs && node /tmp/sim.mjs 40
import { GameState, chooseMove, type Level, type Player } from '../src/core';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

interface Result { winner: Player | null; moves: number; maxMs: number; totalMs: number; n: number }

function play(xLevel: Level, oLevel: Level, seed: number): Result {
  const game = new GameState();
  const rng = seeded(seed);
  let maxMs = 0, totalMs = 0, n = 0;
  // Небольшое случайное начало, чтобы партии различались.
  const first = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]][Math.floor(rng() * 5)] as [number, number];
  game.play(first[0], first[1]);
  while (game.status === 'playing' && game.moves().length < 160) {
    const level = game.currentPlayer === 'X' ? xLevel : oLevel;
    const t = performance.now();
    const c = chooseMove(game.board, game.currentPlayer, { level, rng });
    const dt = performance.now() - t;
    if (level === 'hard') { maxMs = Math.max(maxMs, dt); totalMs += dt; n += 1; }
    game.play(c.x, c.y);
  }
  return { winner: game.status === 'playing' ? null : game.winner, moves: game.moves().length, maxMs, totalMs, n };
}

function match(a: Level, b: Level, games: number) {
  let aw = 0, bw = 0, d = 0, moves = 0, maxMs = 0, tot = 0, n = 0;
  for (let i = 0; i < games; i += 1) {
    const aIsX = i % 2 === 0;
    const r = play(aIsX ? a : b, aIsX ? b : a, 1000 + i);
    const aPlayer: Player = aIsX ? 'X' : 'O';
    if (r.winner === null) d += 1; else if (r.winner === aPlayer) aw += 1; else bw += 1;
    moves += r.moves; maxMs = Math.max(maxMs, r.maxMs); tot += r.totalMs; n += r.n;
  }
  console.log(`${a} vs ${b}: ${a} ${aw} / ${b} ${bw} / ничьих ${d}; средняя длина ${(moves / games).toFixed(0)} ходов` +
    (n ? `; hard: средний ход ${(tot / n).toFixed(1)} мс, максимум ${maxMs.toFixed(0)} мс` : ''));
}

const games = Number(process.argv[2] ?? 40);
match('medium', 'easy', games);
match('hard', 'medium', games);
match('hard', 'easy', games);
