import { describe, expect, it } from 'vitest';
import type { Cell } from '../src/core';
import {
  LESSONS,
  TutorialController,
  createLessonState,
  sameCell,
  type Lesson,
  type TutorialDeps,
  type TutorialResult,
} from '../src/game/tutorial';

/** Все пустые клетки в прямоугольнике вокруг позиции урока (с запасом в 3 клетки). */
function neighbourhood(lesson: Lesson): Cell[] {
  const cells = [...lesson.setup, ...lesson.allowed];
  const xs = cells.map((p) => p.x);
  const ys = cells.map((p) => p.y);
  const game = createLessonState(lesson);
  const out: Cell[] = [];
  for (let x = Math.min(0, ...xs) - 3; x <= Math.max(0, ...xs) + 3; x++) {
    for (let y = Math.min(0, ...ys) - 3; y <= Math.max(0, ...ys) + 3; y++) {
      if (game.board.isEmpty(x, y)) out.push({ x, y });
    }
  }
  return out;
}

/** Клетки, ход X в которые сразу выигрывает партию. */
function winningMoves(lesson: Lesson): Cell[] {
  return neighbourhood(lesson).filter((cell) => {
    const res = createLessonState(lesson).play(cell.x, cell.y);
    return res.ok && res.won;
  });
}

describe('сценарии обучения: структура', () => {
  it('у уроков уникальные id и ключи текстов', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = LESSONS.flatMap((l) => [l.textKey, l.wrongKey, l.doneKey]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  for (const lesson of LESSONS) {
    describe(`урок «${lesson.id}»`, () => {
      it('стартовая позиция корректна: нет победителя, ходит X', () => {
        const game = createLessonState(lesson);
        expect(game.status).toBe('playing');
        expect(game.currentPlayer).toBe('X');
        expect(game.moves()).toHaveLength(lesson.setup.length);
        expect(lesson.setup.length % 2).toBe(0);
      });

      it('допустимые клетки различны и свободны, подсветка согласована с данными', () => {
        const game = createLessonState(lesson);
        expect(lesson.allowed.length).toBeGreaterThan(0);
        for (const [i, cell] of lesson.allowed.entries()) {
          expect(game.board.isEmpty(cell.x, cell.y)).toBe(true);
          expect(lesson.allowed.findIndex((o) => sameCell(o, cell))).toBe(i);
        }
        for (const hint of lesson.hints) {
          for (const cell of hint.cells) {
            if (hint.kind === 'target') expect(game.board.isEmpty(cell.x, cell.y)).toBe(true);
            else expect(game.board.get(cell.x, cell.y)).toBe('O');
          }
        }
        const targets = lesson.hints.filter((h) => h.kind === 'target').flatMap((h) => h.cells);
        for (const cell of lesson.allowed) expect(targets.some((t) => sameCell(t, cell))).toBe(true);
      });

      it('цель урока совпадает с тем, что делает допустимый ход', () => {
        const winning = winningMoves(lesson);
        if (lesson.goal === 'win') {
          expect(winning).toHaveLength(lesson.allowed.length);
          for (const cell of lesson.allowed) expect(winning.some((w) => sameCell(w, cell))).toBe(true);
          expect(lesson.reply).toBeUndefined();
        } else {
          // В уроках «просто ходи» ни один ход не должен выигрывать случайно.
          expect(winning).toHaveLength(0);
        }
      });

      it('ответ соперника допустим и не выигрывает', () => {
        if (!lesson.reply) return;
        const game = createLessonState(lesson);
        const first = lesson.allowed[0] as Cell;
        expect(game.play(first.x, first.y).ok).toBe(true);
        const res = game.play(lesson.reply.x, lesson.reply.y);
        expect(res.ok).toBe(true);
        expect(res.ok && res.won).toBe(false);
      });
    });
  }
});

describe('сценарии обучения: смысл уроков', () => {
  it('«Закрой угрозу»: любой другой ход проигрывает, блок — нет', () => {
    const lesson = LESSONS.find((l) => l.id === 'block') as Lesson;
    const block = lesson.allowed[0] as Cell;
    for (const cell of neighbourhood(lesson)) {
      if (sameCell(cell, block)) continue;
      const game = createLessonState(lesson);
      expect(game.play(cell.x, cell.y).ok).toBe(true);
      const res = game.play(block.x, block.y); // O ставит в незакрытый конец
      expect(res.ok && res.won).toBe(true);
    }
    // После блока ни одним ходом O не выигрывает.
    for (const cell of neighbourhood(lesson)) {
      const game = createLessonState(lesson);
      game.play(block.x, block.y);
      if (!game.board.isEmpty(cell.x, cell.y)) continue;
      const res = game.play(cell.x, cell.y);
      expect(res.ok && res.won).toBe(false);
    }
  });

  it('«Поле бесконечное»: цель далеко от центра камеры', () => {
    const lesson = LESSONS.find((l) => l.id === 'pan') as Lesson;
    const dist = Math.min(
      ...lesson.allowed.map((a) => Math.max(Math.abs(a.x - lesson.camera.center.x), Math.abs(a.y - lesson.camera.center.y))),
    );
    // На телефоне (экран ~360 px) при клетке 64 px видно меньше 3 клеток от центра.
    expect(dist).toBeGreaterThanOrEqual(12);
  });
});

// ---------- контроллер ----------

function makeController(lessons: readonly Lesson[] = LESSONS) {
  let t = 0;
  const timers: { fn: () => void; at: number; live: boolean }[] = [];
  const log: string[] = [];
  const results: TutorialResult[] = [];
  const wrong: Cell[] = [];
  const deps: TutorialDeps = {
    setTimer: (fn, ms) => {
      const o = { fn, at: t + ms, live: true };
      timers.push(o);
      return o;
    },
    clearTimer: (h) => {
      (h as { live: boolean }).live = false;
    },
    replyDelayMs: () => 500,
    onChange: (reason) => log.push(`change:${reason}`),
    onLesson: (i) => log.push(`lesson:${i}`),
    onWrongMove: (cell) => wrong.push(cell),
    onSolved: (i) => log.push(`solved:${i}`),
    onFinish: (r) => {
      results.push(r);
      log.push(r.skipped ? 'finish:skipped' : 'finish:done');
    },
  };
  const tc = new TutorialController(lessons, deps);
  const advance = (ms: number) => {
    t += ms;
    for (const o of timers.filter((x) => x.live && x.at <= t)) {
      o.live = false;
      o.fn();
    }
  };
  return { tc, log, results, wrong, advance, timers };
}

describe('TutorialController', () => {
  it('без уроков не создаётся', () => {
    expect(() => makeController([])).toThrow();
  });

  it('start показывает первый урок со стартовой позицией и подсветкой', () => {
    const { tc, log } = makeController();
    expect(tc.phase).toBe('idle');
    tc.start();
    expect(tc.phase).toBe('playing');
    expect(tc.index).toBe(0);
    expect(tc.count).toBe(LESSONS.length);
    expect(tc.hints).toEqual(LESSONS[0]!.hints);
    expect(log).toContain('lesson:0');
  });

  it('неверная клетка игнорируется и сообщается наружу', () => {
    const { tc, wrong } = makeController();
    tc.start();
    expect(tc.humanMove(5, 5)).toBe(false);
    expect(wrong).toEqual([{ x: 5, y: 5 }]);
    expect(tc.game.moves()).toHaveLength(0);
    expect(tc.phase).toBe('playing');
  });

  it('причина изменения позиции: load, move, reply', () => {
    const { tc, advance, log } = makeController();
    tc.start();
    tc.humanMove(0, 0);
    advance(500);
    expect(log.filter((e) => e.startsWith('change:'))).toEqual(['change:load', 'change:move', 'change:reply']);
  });

  it('урок «ходи»: ответ соперника приходит после паузы, ввод в это время закрыт', () => {
    const { tc, advance, log } = makeController();
    tc.start();
    expect(tc.humanMove(0, 0)).toBe(true);
    expect(tc.phase).toBe('replying');
    expect(tc.hints).toEqual([]);
    expect(tc.humanMove(0, 0)).toBe(false);
    advance(499);
    expect(tc.game.moves()).toHaveLength(1);
    advance(1);
    expect(tc.game.moves()).toHaveLength(2);
    expect(tc.phase).toBe('solved');
    expect(log).toContain('solved:0');
    expect(tc.humanMove(3, 3)).toBe(false); // после прохождения ход закрыт до next()
  });

  it('next работает только после прохождения урока', () => {
    const { tc } = makeController();
    tc.start();
    tc.next();
    expect(tc.index).toBe(0);
  });

  it('все уроки проходятся правильными ходами и обучение завершается', () => {
    const { tc, advance, results } = makeController();
    tc.start();
    for (const lesson of LESSONS) {
      expect(tc.lesson.id).toBe(lesson.id);
      const cell = lesson.allowed[lesson.allowed.length - 1] as Cell;
      expect(tc.humanMove(cell.x, cell.y)).toBe(true);
      advance(1000);
      expect(tc.phase).toBe('solved');
      if (lesson.goal === 'win') expect(tc.game.status).toBe('won');
      tc.next();
    }
    expect(tc.phase).toBe('finished');
    expect(results).toEqual([{ skipped: false }]);
  });

  it('в уроках на победу подходит любая из допустимых клеток', () => {
    const { tc, advance } = makeController();
    tc.start();
    tc.humanMove(0, 0);
    advance(500);
    tc.next();
    expect(tc.lesson.id).toBe('five');
    for (const cell of tc.lesson.allowed) {
      tc.retry();
      expect(tc.humanMove(cell.x, cell.y)).toBe(true);
      expect(tc.game.status).toBe('won');
    }
  });

  it('retry возвращает позицию и отменяет ожидаемый ответ соперника', () => {
    const { tc, advance } = makeController();
    tc.start();
    tc.humanMove(0, 0);
    tc.retry();
    expect(tc.phase).toBe('playing');
    expect(tc.game.moves()).toHaveLength(0);
    advance(5000);
    expect(tc.game.moves()).toHaveLength(0); // старый таймер не сработал
    expect(tc.humanMove(0, 0)).toBe(true);
  });

  it('skip завершает обучение с признаком пропуска и закрывает ввод', () => {
    const { tc, results, advance } = makeController();
    tc.start();
    tc.humanMove(0, 0);
    tc.skip();
    advance(5000);
    expect(results).toEqual([{ skipped: true }]);
    expect(tc.phase).toBe('finished');
    expect(tc.humanMove(0, 0)).toBe(false);
    tc.skip();
    expect(results).toHaveLength(1);
  });

  it('destroy гасит таймер', () => {
    const { tc, advance } = makeController();
    tc.start();
    tc.humanMove(0, 0);
    tc.destroy();
    advance(5000);
    expect(tc.game.moves()).toHaveLength(1);
  });

  it('ошибка в сценарии (допустимый ход не выигрывает в уроке «на победу») откатывается', () => {
    const bad: Lesson = {
      id: 'bad',
      setup: [],
      camera: { center: { x: 0, y: 0 }, cellSize: 48 },
      hints: [],
      allowed: [{ x: 5, y: 5 }],
      goal: 'win',
      textKey: 'a',
      wrongKey: 'b',
      doneKey: 'c',
    };
    const { tc } = makeController([bad]);
    tc.start();
    expect(tc.humanMove(5, 5)).toBe(false);
    expect(tc.game.moves()).toHaveLength(0);
    expect(tc.phase).toBe('playing');
  });
});
