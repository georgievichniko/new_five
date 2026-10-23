import { chooseMove, GameState } from './core';
import { TurnController } from './game/TurnController';
import ru from './i18n/ru.json';
import en from './i18n/en.json';
import { AppUI, type Difficulty, type Theme as AppTheme } from './ui/AppUI';
import { BoardView } from './ui/BoardView';
import type { Theme as BoardTheme } from './ui/Theme';
import appHtml from './ui/app.html?raw';
import './ui/app.css';

const lang = (navigator.language || 'en').toLowerCase().startsWith('ru') ? ru : en;

const root = document.getElementById('app') as HTMLElement;
root.innerHTML = appHtml;
const appRoot = root.querySelector<HTMLElement>('.app-ui') as HTMLElement;

const game = new GameState();
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
let difficulty: Difficulty = 'medium'; // по умолчанию — средняя (решение в DECISIONS)
try {
  const saved = localStorage.getItem('five.difficulty') as Difficulty | null;
  if (saved && DIFFICULTIES.includes(saved)) difficulty = saved;
} catch { /* хранилище может быть недоступно */ }
let board: BoardView | null = null;
let ui: AppUI;

/** Цвета поля берём из CSS-переменных текущей темы — единый источник правды. */
function boardTheme(): BoardTheme {
  const cs = getComputedStyle(appRoot);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const withAlpha = (hex: string, a: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + a : hex);
  return {
    background: v('--bg'),
    grid: v('--grid'),
    x: v('--x'),
    o: v('--o'),
    last: withAlpha(v('--accent'), '33'),
    win: v('--accent'),
    hover: withAlpha(v('--text'), '99'),
  };
}

let knownMoveCount = 0;

/** Короткая вибрация на телефонах; уважает prefers-reduced-motion. */
function buzz(pattern: number | number[]): void {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    navigator.vibrate?.(pattern);
  } catch {
    // Вибрация недоступна — это нормально.
  }
}

const turns = new TurnController(game, {
  choose: (g, player) => chooseMove(g.board, player, { level: difficulty }),
  delayMs: () => 1000 + Math.random() * 2000,
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (h) => window.clearTimeout(h as number),
  now: () => performance.now(),
  onChange: () => {
    const count = game.moves().length;
    if (count > knownMoveCount) buzz(count % 2 === 1 ? 12 : 8);
    knownMoveCount = count;
    board?.setGame(game);
  },
  onThinking: (on) => {
    board?.setInputEnabled(!on);
    if (game.status === 'playing') ui.setStatus(on ? 'computer_thinking' : 'your_turn');
  },
  onEnd: (winner) => {
    board?.setInputEnabled(false);
    const humanWon = winner === turns.human;
    buzz(humanWon ? [20, 40, 20, 40, 60] : [40, 60, 40]);
    ui.setStatus(humanWon ? 'you_won' : 'computer_won');
    // Даём доиграть анимацию победы, прежде чем показать окно результата.
    const endMoves = game.moves().length;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      if (game.status !== 'playing' && game.moves().length === endMoves) {
        ui.showResult(winner, turns.human);
      }
    }, reduced ? 0 : 1500);
  },
});

function startGame(): void {
  turns.newGame();
  ui.showResult(null, turns.human);
  ui.setStatus('your_turn');
  board?.setInputEnabled(true);
  board?.resetCamera();
}

ui = new AppUI(
  appRoot,
  {
    onPlay: () => {
      if (!board) {
        const canvas = appRoot.querySelector<HTMLCanvasElement>('[data-board]') as HTMLCanvasElement;
        board = new BoardView(canvas, { onCellConfirm: (c) => turns.humanMove(c.x, c.y) }, { confirmTap: true, theme: boardTheme() });
      }
      startGame();
    },
    onNewGame: startGame,
    onDifficultyChange: (level: Difficulty) => {
      difficulty = level;
      try { localStorage.setItem('five.difficulty', level); } catch { /* ignore */ }
    },
    onSoundChange: () => {}, // звуков пока нет (задание E)
    onThemeChange: (t: AppTheme) => {
      void t;
      requestAnimationFrame(() => board?.setTheme(boardTheme()));
    },
  },
  lang as Record<string, string>,
);

// Подсказка управления: на устройствах с мышью — про клик, на сенсорных — про двойной тап.
const fine = window.matchMedia('(pointer: fine)').matches;
appRoot.querySelector<HTMLElement>('.controls-hint:not(.controls-hint--mouse)')?.toggleAttribute('hidden', fine);
appRoot.querySelector<HTMLElement>('.controls-hint--mouse')?.toggleAttribute('hidden', !fine);

ui.setTheme('neon');
ui.setDifficulty(difficulty);
ui.showScreen('menu');
(window as unknown as { __game: unknown }).__game = { game, turns };
