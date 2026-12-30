// Сценарии интерактивного обучения. Только данные и чистые функции: без DOM и без платформы.
// Тексты подсказок — ключи i18n (строки добавляются вместе с интерфейсом обучения).
import { GameState } from '../../core';
import type { Cell } from '../../core';

/** Тип подсветки: target — куда ходить, threat — опасная линия соперника. */
export type HintKind = 'target' | 'threat';

export interface LessonHint {
  readonly kind: HintKind;
  readonly cells: readonly Cell[];
}

export interface LessonCamera {
  /** Клетка в центре экрана. */
  readonly center: Cell;
  /** Размер клетки в CSS-пикселях. */
  readonly cellSize: number;
}

export interface Lesson {
  readonly id: string;
  /**
   * Готовая позиция: ходы по очереди X, O, X, O… (X ходит первым). Число ходов чётное,
   * поэтому после подготовки ход человека (X). Ни у кого не должно быть пяти подряд.
   */
  readonly setup: readonly Cell[];
  readonly camera: LessonCamera;
  readonly hints: readonly LessonHint[];
  /** Единственные допустимые ходы человека; остальные клетки игнорируются. */
  readonly allowed: readonly Cell[];
  /** win — допустимый ход обязан выиграть партию; move — достаточно допустимого хода. */
  readonly goal: 'win' | 'move';
  /** Ответ соперника (O) после допустимого хода; только при goal = 'move'. */
  readonly reply?: Cell;
  /** Ключи i18n: подсказка шага, сообщение о неверной клетке, сообщение об успехе. */
  readonly textKey: string;
  readonly wrongKey: string;
  readonly doneKey: string;
}

const c = (x: number, y: number): Cell => ({ x, y });

export const LESSONS: readonly Lesson[] = [
  {
    // 1. Поставь символ: пустое поле, одна подсвеченная клетка.
    id: 'place',
    setup: [],
    camera: { center: c(0, 0), cellSize: 48 },
    hints: [{ kind: 'target', cells: [c(0, 0)] }],
    allowed: [c(0, 0)],
    goal: 'move',
    reply: c(1, 1),
    textKey: 'tut_place_text',
    wrongKey: 'tut_place_wrong',
    doneKey: 'tut_place_done',
  },
  {
    // 2. Собери пять: позиция из настоящей партии. Диагональ X спрятана среди фигур,
    // другой конец закрыт ноликом, поэтому выигрывающий ход один.
    id: 'five',
    setup: [
      c(0, 0), c(0, 2), c(1, 1), c(0, 3), c(2, 2), c(3, 4), c(3, 3),
      c(4, 4), c(1, 3), c(-1, 5), c(0, 4), c(5, 5), c(2, 4), c(0, 6),
    ],
    camera: { center: c(2, 2), cellSize: 40 },
    hints: [{ kind: 'target', cells: [c(-1, -1)] }],
    allowed: [c(-1, -1)],
    goal: 'win',
    textKey: 'tut_five_text',
    wrongKey: 'tut_five_wrong',
    doneKey: 'tut_five_done',
  },
  {
    // 3. Закрой угрозу: у O четыре по диагонали посреди партии, один конец уже закрыт.
    id: 'block',
    setup: [
      c(-1, 1), c(0, 0), c(1, 0), c(1, -1), c(2, 0), c(2, -2),
      c(0, -1), c(3, -3), c(3, -1), c(2, 1), c(0, 1), c(-1, -1),
    ],
    camera: { center: c(1, -1), cellSize: 44 },
    hints: [
      { kind: 'threat', cells: [c(0, 0), c(1, -1), c(2, -2), c(3, -3)] },
      { kind: 'target', cells: [c(4, -4)] },
    ],
    allowed: [c(4, -4)],
    goal: 'move',
    reply: c(-1, 0),
    textKey: 'tut_block_text',
    wrongKey: 'tut_block_wrong',
    doneKey: 'tut_block_done',
  },
  {
    // 4. Поле бесконечное: выигрышные клетки далеко за краем экрана, поле нужно подвинуть.
    id: 'pan',
    setup: [c(13, 2), c(-3, -3), c(14, 2), c(-5, 4), c(15, 2), c(2, -6), c(16, 2), c(6, 5)],
    camera: { center: c(0, 0), cellSize: 64 },
    hints: [{ kind: 'target', cells: [c(12, 2), c(17, 2)] }],
    allowed: [c(12, 2), c(17, 2)],
    goal: 'win',
    textKey: 'tut_pan_text',
    wrongKey: 'tut_pan_wrong',
    doneKey: 'tut_pan_done',
  },
];

/**
 * Приводит партию к стартовой позиции урока (очищает поле и ставит подготовленные ходы).
 * Бросает ошибку, если сценарий некорректен: так опечатка в данных не доживёт до игрока.
 */
export function applyLessonSetup(game: GameState, lesson: Lesson): void {
  game.reset();
  for (const cell of lesson.setup) {
    const res = game.play(cell.x, cell.y);
    if (!res.ok) throw new Error(`Урок «${lesson.id}»: недопустимый ход ${cell.x},${cell.y} (${res.reason})`);
    if (res.won) throw new Error(`Урок «${lesson.id}»: в стартовой позиции уже есть победитель`);
  }
  if (game.currentPlayer !== 'X') throw new Error(`Урок «${lesson.id}»: после подготовки должен ходить X`);
}

/** Новая партия, приведённая к стартовой позиции урока. */
export function createLessonState(lesson: Lesson): GameState {
  const game = new GameState();
  applyLessonSetup(game, lesson);
  return game;
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}
