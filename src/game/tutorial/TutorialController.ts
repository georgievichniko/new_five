import type { Cell } from '../../core';
import { GameState } from '../../core';
import { applyLessonSetup, sameCell, type Lesson, type LessonHint } from './lessons';

/** Почему изменилась позиция: загружен урок, ход человека или ответ соперника. */
export type TutorialChange = 'load' | 'move' | 'reply';

export interface TutorialResult {
  /** true — обучение пропущено досрочно. */
  readonly skipped: boolean;
}

export interface TutorialDeps {
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Пауза перед ответом соперника, мс. Только поведение интерфейса. */
  replyDelayMs(): number;
  /** Позиция изменилась — перерисовать поле. */
  onChange(reason: TutorialChange): void;
  /** Урок начат (или перезапущен): сменить подсказку, подсветку и камеру. */
  onLesson(index: number, lesson: Lesson): void;
  /** Человек нажал не на ту клетку. */
  onWrongMove(cell: Cell): void;
  /** Урок пройден; переход к следующему — по вызову next(). */
  onSolved(index: number, lesson: Lesson): void;
  /** Обучение завершено: все уроки пройдены или пропущено. */
  onFinish(result: TutorialResult): void;
}

export type TutorialPhase = 'idle' | 'playing' | 'replying' | 'solved' | 'finished';

/**
 * Ведёт игрока по урокам. Не знает ни про экран, ни про платформу.
 * Используется одна партия (`game`) на всё обучение: перед каждым уроком она сбрасывается
 * и приводится к стартовой позиции.
 */
export class TutorialController {
  readonly game = new GameState();
  private _index = 0;
  private _phase: TutorialPhase = 'idle';
  private timer: unknown = null;

  constructor(
    private readonly lessons: readonly Lesson[],
    private readonly deps: TutorialDeps,
  ) {
    if (lessons.length === 0) throw new Error('Обучение без уроков');
  }

  get index(): number {
    return this._index;
  }
  get count(): number {
    return this.lessons.length;
  }
  get phase(): TutorialPhase {
    return this._phase;
  }
  get lesson(): Lesson {
    return this.lessons[this._index] as Lesson;
  }

  /** Подсветка для текущего шага; после хода и после прохождения урока подсветки нет. */
  get hints(): readonly LessonHint[] {
    return this._phase === 'playing' ? this.lesson.hints : [];
  }

  /** Начать с первого урока. */
  start(): void {
    this._index = 0;
    this.load();
  }

  /** Ход человека (X). false — ход проигнорирован. */
  humanMove(x: number, y: number): boolean {
    if (this._phase !== 'playing') return false;
    const lesson = this.lesson;
    const cell = { x, y };
    if (!lesson.allowed.some((a) => sameCell(a, cell))) {
      this.deps.onWrongMove(cell);
      return false;
    }
    const res = this.game.play(x, y);
    if (!res.ok) return false;

    if (lesson.goal === 'win' && !res.won) {
      // Некорректный сценарий (допустимый ход не выигрывает): откатываем, чтобы не застрять.
      this.game.undo();
      return false;
    }
    this.deps.onChange('move');
    if (lesson.goal === 'win' || !lesson.reply) {
      this.solve();
      return true;
    }
    this.reply(lesson.reply);
    return true;
  }

  /** Перейти к следующему уроку (после прохождения текущего). */
  next(): void {
    if (this._phase !== 'solved') return;
    if (this._index + 1 >= this.lessons.length) {
      this.finish(false);
      return;
    }
    this._index += 1;
    this.load();
  }

  /** Начать текущий урок заново. */
  retry(): void {
    if (this._phase === 'idle' || this._phase === 'finished') return;
    this.load();
  }

  /** Пропустить обучение. */
  skip(): void {
    if (this._phase === 'finished') return;
    this.finish(true);
  }

  destroy(): void {
    this.cancelTimer();
    this._phase = 'finished';
  }

  private load(): void {
    this.cancelTimer();
    applyLessonSetup(this.game, this.lesson);
    this._phase = 'playing';
    this.deps.onChange('load');
    this.deps.onLesson(this._index, this.lesson);
  }

  private reply(cell: Cell): void {
    this._phase = 'replying';
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      if (this._phase !== 'replying') return;
      this.game.play(cell.x, cell.y);
      this.deps.onChange('reply');
      this.solve();
    }, this.deps.replyDelayMs());
  }

  private solve(): void {
    this._phase = 'solved';
    this.deps.onSolved(this._index, this.lesson);
  }

  private finish(skipped: boolean): void {
    this.cancelTimer();
    this._phase = 'finished';
    this.deps.onFinish({ skipped });
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }
}
