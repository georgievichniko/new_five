import { GameState } from './core';
import { AiRunner, createBrowserWorker } from './game/aiRunner';
import { TurnController, type GameMode } from './game/TurnController';
import { SAVE_KEY, parseSave, restoreInto, serializeGame } from './game/save';
import {
  LESSONS,
  TutorialController,
  isTutorialDone,
  markTutorialDone,
  shouldAutoStartTutorial,
} from './game/tutorial';
import ru from './i18n/ru.json';
import en from './i18n/en.json';
import type { Platform } from './platform';
import { SoundManager } from './audio/SoundManager';
import { AppUI, type Difficulty, type Theme as AppTheme } from './ui/AppUI';
import { BoardView } from './ui/BoardView';
import type { Theme as BoardTheme } from './ui/Theme';
import appHtml from './ui/app.html?raw';
import './ui/app.css';
import './ui/themes.css';


/** Запуск игры. Платформа к этому моменту уже прошла init(). */
export function startApp(platform: Platform): void {
const store = platform.storage;
const root = document.getElementById('app') as HTMLElement;
root.innerHTML = appHtml;
const appRoot = root.querySelector<HTMLElement>('.app-ui') as HTMLElement;
appRoot.lang = platform.language();

const game = new GameState();
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
let difficulty: Difficulty = 'medium'; // по умолчанию — средняя (решение в DECISIONS)
try {
  const saved = store.get('five.difficulty') as Difficulty | null;
  if (saved && DIFFICULTIES.includes(saved)) difficulty = saved;
} catch { /* хранилище может быть недоступно */ }
const sound = new SoundManager();
try {
  if (store.get('five.sound') === 'off') sound.setEnabled(false);
} catch { /* хранилище может быть недоступно */ }
// Браузеры разрешают звук только после жеста пользователя.
window.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
window.addEventListener('keydown', () => sound.unlock(), { capture: true });
// Яндекс 1.3 / VK 2.2.5: при потере фокуса звук останавливается.
platform.lifecycle.onPause((paused) => sound.setPaused(paused));

let mode: GameMode = 'computer';
try {
  if (store.get('five.mode') === 'local') mode = 'local';
} catch { /* хранилище может быть недоступно */ }
let board: BoardView | null = null;
/** Идёт обучение: у него своя партия, обычная партия на доску не выводится. */
let tutorial: TutorialController | null = null;
/** Куда вернуться после обучения: в меню или сразу начать игру. */
let tutorialAfter: 'menu' | 'game' = 'menu';
// Присваивается один раз ниже, после создания зависимостей; функции выше обращаются к нему позже.
// eslint-disable-next-line prefer-const
let ui: AppUI;

function readSave(): string | null {
  try { return store.get(SAVE_KEY); } catch { return null; }
}

function writeSave(): void {
  try {
    if (game.status === 'playing' && game.moves().length > 0) {
      store.set(SAVE_KEY, serializeGame(game, turns.mode, difficulty));
      ui?.setContinueVisible(true);
    } else {
      store.remove(SAVE_KEY);
      ui?.setContinueVisible(false);
    }
  } catch { /* ignore */ }
}

/** Статус над полем зависит от режима и очереди. */
function refreshStatus(): void {
  if (game.status !== 'playing') return;
  if (turns.mode === 'local') ui.setStatus(game.currentPlayer === 'X' ? 'turn_x' : 'turn_o');
  else ui.setStatus(turns.isThinking ? 'computer_thinking' : 'your_turn');
}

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
    accent: v('--accent'),
    style: ((t) => (t === 'neon' || t === 'zen' || t === 'notebook' ? t : 'plain'))(appRoot.dataset.theme),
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

/** Расчёт хода — в Web Worker, а если его нет (file://, старый браузер) — в основном потоке. */
const aiRunner = new AiRunner(typeof Worker === 'undefined' ? null : createBrowserWorker);

const turns = new TurnController(game, {
  choose: (g, player) => aiRunner.choose(g, player, difficulty),
  delayMs: () => 1000 + Math.random() * 2000,
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (h) => window.clearTimeout(h as number),
  now: () => performance.now(),
  onChange: () => {
    const count = game.moves().length;
    if (tutorial) {
      // Во время обучения обычную партию только сохраняем, на экран не выводим.
      knownMoveCount = count;
      writeSave();
      return;
    }
    if (count > knownMoveCount) {
      buzz(count % 2 === 1 ? 12 : 8);
      sound.play('place');
    }
    knownMoveCount = count;
    board?.setGame(game);
    ui?.setUndoEnabled(count > 0);
    writeSave();
    refreshStatus();
  },
  onThinking: (on) => {
    if (tutorial) return;
    board?.setInputEnabled(!on && game.status === 'playing');
    refreshStatus();
  },
  onEnd: (winner) => {
    if (tutorial) return;
    platform.lifecycle.gameplayStop();
    board?.setInputEnabled(false);
    const local = turns.mode === 'local';
    const humanWon = local || winner === turns.human;
    buzz(humanWon ? [20, 40, 20, 40, 60] : [40, 60, 40]);
    sound.play(humanWon ? 'win' : 'lose');
    if (local) ui.setStatus(winner === 'X' ? 'player_x_won' : 'player_o_won');
    else ui.setStatus(humanWon ? 'you_won' : 'computer_won');
    // Даём доиграть анимацию победы, прежде чем показать окно результата.
    const endMoves = game.moves().length;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      if (game.status !== 'playing' && game.moves().length === endMoves) {
        ui.showResult(winner, turns.human, turns.mode);
      }
    }, reduced ? 0 : 1500);
  },
});

function ensureBoard(): void {
  if (board) return;
  const canvas = appRoot.querySelector<HTMLCanvasElement>('[data-board]') as HTMLCanvasElement;
  board = new BoardView(
    canvas,
    { onCellConfirm: (c) => (tutorial ? tutorial.humanMove(c.x, c.y) : turns.humanMove(c.x, c.y)) },
    { confirmTap: false, theme: boardTheme() },
  );
}

function beginGame(): void {
  turns.mode = mode;
  turns.newGame();
  knownMoveCount = 0;
  ui.showResult(null, turns.human);
  refreshStatus();
  board?.setInputEnabled(true);
  board?.resetCamera();
  ui.setUndoEnabled(false);
  refreshUndoLabel();
  writeSave();
  platform.lifecycle.gameplayStart();
}

/** Продолжить сохранённую партию. false — сохранения нет или оно негодно. */
function continueGame(): boolean {
  const data = parseSave(readSave());
  if (!data) return false;
  turns.mode = data.mode;
  mode = data.mode;
  difficulty = data.level;
  if (!restoreInto(game, data)) return false;
  ui.setMode(mode);
  ui.setDifficulty(difficulty);
  knownMoveCount = game.moves().length;
  ui.showResult(null, turns.human);
  board?.setGame(game);
  board?.setInputEnabled(true);
  board?.resetCamera();
  ui.setUndoEnabled(true);
  refreshUndoLabel();
  refreshStatus();
  turns.resume();
  platform.lifecycle.gameplayStart();
  return true;
}

function refreshUndoLabel(): void {
  ui.setUndoRewarded(turns.mode === 'computer' && platform.ads.rewardedAvailable());
}

/** Новая партия. Если предыдущая была сыграна — между партиями показываем рекламу платформы. */
const NEW_GAME_AD_TIMEOUT_MS = 5000;
let starting = false;
function startGame(): void {
  if (starting) return;
  const played = game.moves().length > 0;
  if (!played) { beginGame(); return; }
  starting = true;
  platform.lifecycle.gameplayStop();
  board?.setInputEnabled(false);
  ui.showResult(null, turns.human);
  // Реклама не должна блокировать новую партию: если показ завис или упал,
  // начинаем игру по таймауту (худший случай — реклама поверх уже начатой партии).
  let settled = false;
  const proceed = (): void => {
    if (settled) return;
    settled = true;
    starting = false;
    beginGame();
  };
  const timer = window.setTimeout(proceed, NEW_GAME_AD_TIMEOUT_MS);
  void platform.ads.showInterstitial().then(
    () => { window.clearTimeout(timer); proceed(); },
    () => { window.clearTimeout(timer); proceed(); },
  );
}

/** Отмена хода против компьютера — за просмотр рекламы с наградой (если платформа её даёт). */
let undoing = false;
function undoMove(): void {
  if (undoing) return;
  const paid = turns.mode === 'computer' && platform.ads.rewardedAvailable();
  const apply = (): void => {
    if (turns.undo()) {
      board?.setInputEnabled(true);
      ui.showResult(null, turns.human);
      platform.lifecycle.gameplayStart();
    }
  };
  if (!paid) { apply(); return; }
  undoing = true;
  platform.lifecycle.gameplayStop();
  void platform.ads.showRewarded().then((ok) => {
    undoing = false;
    if (ok) apply();
    else if (game.status === 'playing') platform.lifecycle.gameplayStart();
  });
}

/** Пауза перед ответом соперника в обучении, мс. */
const TUTORIAL_REPLY_DELAY_MS = 700;

/** Запуск обучения. `after` — что делать по окончании: вернуться в меню или начать игру. */
function startTutorial(after: 'menu' | 'game'): void {
  ensureBoard();
  endTutorial();
  tutorialAfter = after;
  const tc: TutorialController = new TutorialController(LESSONS, {
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
    replyDelayMs: () => TUTORIAL_REPLY_DELAY_MS,
    onChange: (reason) => {
      // Подготовленную позицию показываем сразу, ходы — с анимацией.
      board?.setGame(tc.game, { animate: reason !== 'load' });
      if (reason !== 'load') {
        buzz(reason === 'move' ? 12 : 8);
        sound.play('place');
      }
    },
    onLesson: (index, lesson) => {
      board?.setCamera(lesson.camera.center, lesson.camera.cellSize);
      board?.setHints(tc.hints);
      board?.setInputEnabled(true);
      ui.setTutorialStep(index, tc.count, lesson.textKey);
    },
    onWrongMove: () => {
      ui.showTutorialWrong(tc.lesson.wrongKey);
      buzz(10);
    },
    onSolved: (index, lesson) => {
      board?.setHints([]);
      if (lesson.goal === 'win') {
        sound.play('win');
        buzz([20, 40, 20, 40, 60]);
      }
      const last = index === tc.count - 1;
      const nextKey = !last ? 'tutorial_next' : tutorialAfter === 'game' ? 'tutorial_finish_play' : 'tutorial_finish';
      ui.setTutorialSolved(lesson.doneKey, nextKey);
    },
    onFinish: ({ skipped }) => finishTutorial(skipped ? 'skip' : 'done'),
  });
  tutorial = tc;
  ui.setTutorialMode(true);
  platform.lifecycle.gameplayStart();
  tc.start();
}

/** Гасит обучение без перехода куда-либо. */
function endTutorial(): void {
  if (!tutorial) return;
  const tc = tutorial;
  tutorial = null;
  tc.destroy();
  board?.setHints([]);
  ui.setTutorialMode(false);
  platform.lifecycle.gameplayStop();
}

/** done — все уроки пройдены, skip — «Пропустить», abandon — ушли в меню, не закончив. */
function finishTutorial(how: 'done' | 'skip' | 'abandon'): void {
  if (!tutorial) return;
  endTutorial();
  if (how !== 'abandon') markTutorialDone(store);
  board?.setGame(game, { animate: false });
  board?.resetCamera();
  if (how === 'abandon') return; // экран меню покажет сам интерфейс
  if (tutorialAfter === 'game') startGame();
  else ui.showScreen('menu');
}

ui = new AppUI(
  appRoot,
  {
    onPlay: () => {
      ensureBoard();
      // Новичкам первым делом показываем обучение (если нет сохранённой партии).
      if (shouldAutoStartTutorial(isTutorialDone(store), parseSave(readSave()) !== null)) {
        startTutorial('game');
        return;
      }
      startGame();
    },
    onTutorial: () => startTutorial('menu'),
    onTutorialSkip: () => tutorial?.skip(),
    onTutorialRetry: () => tutorial?.retry(),
    onTutorialNext: () => tutorial?.next(),
    onBackToMenu: () => finishTutorial('abandon'),
    onContinue: () => {
      ensureBoard();
      if (!continueGame()) startGame();
    },
    onAgreementAccept: () => platform.acceptAgreement(),
    onModeChange: (m) => {
      mode = m;
      try { store.set('five.mode', m); } catch { /* ignore */ }
    },
    onUndo: undoMove,
    onNewGame: startGame,
    onDifficultyChange: (level: Difficulty) => {
      difficulty = level;
      try { store.set('five.difficulty', level); } catch { /* ignore */ }
    },
    onSoundChange: (on: boolean) => {
      sound.setEnabled(on);
      if (on) { sound.unlock(); sound.play('ui'); }
      try { store.set('five.sound', on ? 'on' : 'off'); } catch { /* ignore */ }
    },
    onThemeChange: (t: AppTheme) => {
      try { store.set('five.theme', t); } catch { /* ignore */ }
      requestAnimationFrame(() => board?.setTheme(boardTheme()));
    },
  },
  (platform.language() === 'ru' ? ru : en) as Record<string, string>,
);

// Подсказка управления: на устройствах с мышью — про клик, на сенсорных — про двойной тап.
const fine = window.matchMedia('(pointer: fine)').matches;
appRoot.querySelector<HTMLElement>('.controls-hint:not(.controls-hint--mouse)')?.toggleAttribute('hidden', fine);
appRoot.querySelector<HTMLElement>('.controls-hint--mouse')?.toggleAttribute('hidden', !fine);

const savedTheme = store.get('five.theme');
ui.setTheme(savedTheme === 'neon' || savedTheme === 'notebook' ? savedTheme : 'zen');
ui.setDifficulty(difficulty);
ui.setMode(mode);
ui.setSound(sound.isEnabled());
refreshUndoLabel();
ui.setContinueVisible(parseSave(readSave()) !== null);
ui.showScreen('menu');
if (platform.requiresAgreement()) ui.showAgreement(platform.agreementDocs());
(window as unknown as { __game: unknown }).__game = { game, turns };
}
