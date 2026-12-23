// @vitest-environment jsdom
// Сквозной тест: настоящий startApp с поддельной платформой, клики по кнопкам и «нажатия» по полю.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startApp } from '../src/app';
import { GameState } from '../src/core';
import { SAVE_KEY, serializeGame } from '../src/game/save';
import { LESSONS, TUTORIAL_DONE_KEY, type Lesson } from '../src/game/tutorial';
import ru from '../src/i18n/ru.json';
import { MemoryStorage } from '../src/platform/storage';
import type { Platform } from '../src/platform/types';

const strings = ru as Record<string, string>;
const W = 360;
const H = 640;

const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};

function fakeContext(): CanvasRenderingContext2D {
  return new Proxy({} as Record<string, unknown>, {
    get: (target, prop: string) => {
      if (prop in target) return target[prop];
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
      return () => undefined;
    },
    set: (target, prop: string, value) => {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const key of ['getContext', 'getBoundingClientRect', 'setPointerCapture', 'hasPointerCapture', 'releasePointerCapture']) {
    saved[key] = proto[key];
  }
  proto.getContext = () => fakeContext();
  proto.getBoundingClientRect = () => ({ width: W, height: H, top: 0, left: 0, right: W, bottom: H, x: 0, y: 0, toJSON: () => ({}) });
  proto.setPointerCapture = () => undefined;
  proto.hasPointerCapture = () => false;
  proto.releasePointerCapture = () => undefined;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  document.body.innerHTML = '<div id="app"></div>';
});

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) proto[key] = value;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function launch(initial?: Record<string, string>) {
  const events: string[] = [];
  const storage = new MemoryStorage(initial);
  const platform: Platform = {
    id: 'web',
    init: async () => undefined,
    language: () => 'ru',
    requiresAgreement: () => false,
    agreementDocs: () => [],
    acceptAgreement: () => undefined,
    storage,
    ads: { rewardedAvailable: () => false, showInterstitial: async () => false, showRewarded: async () => false },
    lifecycle: {
      ready: () => undefined,
      gameplayStart: () => events.push('start'),
      gameplayStop: () => events.push('stop'),
      onPause: () => () => undefined,
    },
  };
  startApp(platform);

  const root = document.querySelector<HTMLElement>('.app-ui') as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel) as T;
  const canvas = q<HTMLCanvasElement>('canvas');
  const click = (action: string): void => q(`[data-action="${action}"]`).click();

  const pointer = (type: string, x: number, y: number): void => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    canvas.dispatchEvent(e);
  };
  /** Нажатие на клетку при камере, заданной уроком (по умолчанию — старт обычной партии). */
  const tap = (cell: { x: number; y: number }, camera: Lesson['camera'] = { center: { x: 0, y: 0 }, cellSize: 48 }): void => {
    const x = W / 2 + (cell.x - camera.center.x) * camera.cellSize;
    const y = H / 2 + (cell.y - camera.center.y) * camera.cellSize;
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const panelText = (): string => q('[data-tutorial-text]').textContent ?? '';
  const inTutorial = (): boolean => !q('[data-tutorial-panel]').hidden && root.classList.contains('is-tutorial');
  return { events, storage, root, q, click, tap, panelText, inTutorial };
}

describe('сквозной поток обучения', () => {
  it('первый запуск: «Играть» → обучение, четыре урока, затем обычная партия', async () => {
    const app = launch();
    app.click('play');
    expect(app.inTutorial()).toBe(true);
    expect(app.q('[data-tutorial-step]').textContent).toBe('Шаг 1 из 4');
    expect(app.panelText()).toBe(strings.tut_place_text);

    // Неверная клетка: подсказка, позиция не меняется.
    app.tap({ x: 3, y: 3 }, LESSONS[0]!.camera);
    expect(app.panelText()).toBe(strings.tut_place_wrong);

    for (const [i, lesson] of LESSONS.entries()) {
      expect(app.q('[data-tutorial-step]').textContent).toBe(`Шаг ${i + 1} из 4`);
      app.tap(lesson.allowed[0]!, lesson.camera);
      await vi.advanceTimersByTimeAsync(1000); // ответ соперника
      expect(app.panelText()).toBe(strings[lesson.doneKey]);
      const next = app.q('[data-tutorial-next]');
      expect(next.hidden).toBe(false);
      expect(next.textContent).toBe(i === LESSONS.length - 1 ? 'Играть!' : 'Дальше');
      app.click('tutorial-next');
    }

    // Обучение закончено: панель убрана, флаг записан, началась обычная партия.
    expect(app.inTutorial()).toBe(false);
    expect(app.root.classList.contains('is-tutorial')).toBe(false);
    expect(app.storage.get(TUTORIAL_DONE_KEY)).toBe('1');
    expect(app.q<HTMLElement>('[data-screen="game"]').hidden).toBe(false);
    expect(app.q('[data-status]').textContent).not.toBe('Обучение');
    expect(app.events).toEqual(['start', 'stop', 'start']);
  });

  it('«Пропустить» заканчивает обучение, запоминает это и начинает игру', () => {
    const app = launch();
    app.click('play');
    app.click('tutorial-skip');
    expect(app.inTutorial()).toBe(false);
    expect(app.storage.get(TUTORIAL_DONE_KEY)).toBe('1');
    expect(app.q<HTMLElement>('[data-screen="game"]').hidden).toBe(false);
  });

  it('если обучение уже пройдено, «Играть» сразу начинает партию', () => {
    const app = launch({ [TUTORIAL_DONE_KEY]: '1' });
    app.click('play');
    expect(app.inTutorial()).toBe(false);
    expect(app.events).toEqual(['start']);
  });

  it('если есть сохранённая партия, обучение не навязывают', () => {
    const old = new GameState();
    old.play(0, 0);
    old.play(1, 1);
    const app = launch({ [SAVE_KEY]: serializeGame(old, 'computer', 'medium') });
    app.click('play');
    expect(app.inTutorial()).toBe(false);
    expect(app.storage.get(TUTORIAL_DONE_KEY)).toBeNull();
  });

  it('кнопка «Обучение» в меню: после «Пропустить» возвращает в меню, а не в игру', () => {
    const app = launch({ [TUTORIAL_DONE_KEY]: '1' });
    app.click('open-tutorial');
    expect(app.inTutorial()).toBe(true);
    app.click('tutorial-skip');
    expect(app.inTutorial()).toBe(false);
    expect(app.q<HTMLElement>('[data-screen="menu"]').hidden).toBe(false);
    expect(app.q<HTMLElement>('[data-screen="game"]').hidden).toBe(true);
  });

  it('«Заново» возвращает урок к началу', async () => {
    const app = launch();
    app.click('play');
    const lesson = LESSONS[0]!;
    app.tap(lesson.allowed[0]!, lesson.camera);
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.q('[data-tutorial-next]').hidden).toBe(false);
    app.click('tutorial-retry');
    expect(app.q('[data-tutorial-next]').hidden).toBe(true);
    expect(app.panelText()).toBe(strings.tut_place_text);
    expect(app.q('[data-tutorial-step]').textContent).toBe('Шаг 1 из 4');
  });

  it('уход в меню посреди обучения не считается прохождением: в следующий раз обучение снова предложат', () => {
    const app = launch();
    app.click('play');
    app.click('back-to-menu');
    expect(app.inTutorial()).toBe(false);
    expect(app.storage.get(TUTORIAL_DONE_KEY)).toBeNull();
    expect(app.q<HTMLElement>('[data-screen="menu"]').hidden).toBe(false);
    app.click('play');
    expect(app.inTutorial()).toBe(true);
  });

  it('ход компьютера в обычной партии не вмешивается в обучение, партия при этом сохраняется', async () => {
    const app = launch({ [TUTORIAL_DONE_KEY]: '1' });
    app.click('play');
    app.tap({ x: 0, y: 0 }); // ход человека, компьютер начинает думать
    app.click('back-to-menu');
    app.click('open-tutorial');
    expect(app.inTutorial()).toBe(true);
    await vi.advanceTimersByTimeAsync(10000); // компьютер сделал ход, пока идёт обучение
    expect(app.q('[data-status]').textContent).toBe('Обучение');
    expect(app.inTutorial()).toBe(true);
    expect(app.storage.get(SAVE_KEY)).not.toBeNull();
    // Обучение при этом работает как обычно.
    app.tap(LESSONS[0]!.allowed[0]!, LESSONS[0]!.camera);
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.q('[data-tutorial-next]').hidden).toBe(false);
  });
});
