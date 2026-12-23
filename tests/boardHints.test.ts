// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS, createLessonState } from '../src/game/tutorial';
import { BoardView } from '../src/ui/BoardView';

const W = 360;
const H = 640;

interface Call {
  fn: string;
  args: unknown[];
}

/** Поддельный 2D-контекст: ничего не рисует, только записывает вызовы. */
function fakeContext(calls: Call[]): CanvasRenderingContext2D {
  return new Proxy({} as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        calls.push({ fn: prop, args });
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

let calls: Call[];
let canvas: HTMLCanvasElement;

beforeEach(() => {
  calls = [];
  canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  canvas.getContext = (() => fakeContext(calls)) as unknown as HTMLCanvasElement['getContext'];
  canvas.getBoundingClientRect = () => ({ width: W, height: H, top: 0, left: 0, right: W, bottom: H, x: 0, y: 0, toJSON: () => ({}) });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function make(options: { effects?: boolean } = {}): BoardView {
  return new BoardView(canvas, { onCellConfirm: () => undefined }, { effects: options.effects ?? true });
}

const arcs = (): { x: number; y: number }[] =>
  calls.filter((c) => c.fn === 'arc').map((c) => ({ x: c.args[0] as number, y: c.args[1] as number }));

describe('BoardView: подсветка для обучения', () => {
  it('setCamera ставит выбранную клетку в центр поля', () => {
    const board = make({ effects: false });
    board.setCamera({ x: 3, y: 2 }, 48);
    calls.length = 0;
    board.setHints([{ kind: 'target', cells: [{ x: 3, y: 2 }] }]);
    const center = arcs();
    expect(center.length).toBeGreaterThan(0);
    for (const p of center) {
      expect(p.x).toBeCloseTo(W / 2);
      expect(p.y).toBeCloseTo(H / 2);
    }
  });

  it('подсвеченные клетки рисуются со смещением в размер клетки', () => {
    const board = make({ effects: false });
    board.setCamera({ x: 0, y: 0 }, 60);
    calls.length = 0;
    board.setHints([{ kind: 'target', cells: [{ x: 0, y: 0 }, { x: 2, y: 0 }] }]);
    const xs = new Set(arcs().map((p) => Math.round(p.x)));
    expect(xs).toEqual(new Set([W / 2, W / 2 + 120]));
  });

  it('цель на экране — стрелки нет; цель за краем — рисуется стрелка (заливка треугольника)', () => {
    const board = make({ effects: false });
    board.setCamera({ x: 0, y: 0 }, 64);
    calls.length = 0;
    board.setHints([{ kind: 'target', cells: [{ x: 1, y: 0 }] }]);
    expect(calls.filter((c) => c.fn === 'closePath')).toHaveLength(0);

    calls.length = 0;
    board.setHints([{ kind: 'target', cells: [{ x: 12, y: 0 }, { x: 17, y: 0 }] }]);
    expect(calls.filter((c) => c.fn === 'closePath')).toHaveLength(1);
    // Клетки далеко за экраном, кольца для них не рисуются.
    expect(arcs()).toHaveLength(0);
  });

  it('урок «Поле бесконечное»: на старте цели не видно и стрелка показана, а после сдвига камеры цель на экране', () => {
    const lesson = LESSONS.find((l) => l.id === 'pan')!;
    const board = make({ effects: false });
    board.setGame(createLessonState(lesson), { animate: false });
    board.setCamera(lesson.camera.center, lesson.camera.cellSize);
    calls.length = 0;
    board.setHints(lesson.hints);
    expect(calls.filter((c) => c.fn === 'closePath')).toHaveLength(1);

    const target = lesson.allowed[0]!;
    board.setCamera(target, lesson.camera.cellSize);
    calls.length = 0;
    board.setHints(lesson.hints);
    expect(calls.filter((c) => c.fn === 'closePath')).toHaveLength(0);
    expect(arcs().length).toBeGreaterThan(0);
  });

  it('угроза рисуется красной полосой и кольцами; убрать подсветку можно пустым списком', () => {
    const lesson = LESSONS.find((l) => l.id === 'block')!;
    const board = make({ effects: false });
    board.setCamera(lesson.camera.center, lesson.camera.cellSize);
    calls.length = 0;
    board.setHints(lesson.hints);
    expect(calls.some((c) => c.fn === 'lineTo')).toBe(true);
    expect(arcs().length).toBeGreaterThanOrEqual(lesson.hints.flatMap((h) => h.cells).length);

    calls.length = 0;
    board.setHints([]);
    expect(arcs()).toHaveLength(0);
  });

  it('с анимациями подсветка пульсирует (запрашивается кадр), без анимаций — нет', () => {
    const raf = globalThis.requestAnimationFrame as unknown as ReturnType<typeof vi.fn>;
    const animated = make({ effects: true });
    animated.setHints([{ kind: 'target', cells: [{ x: 0, y: 0 }] }]);
    expect(raf).toHaveBeenCalled();
    animated.destroy();

    raf.mockClear();
    const still = make({ effects: false });
    still.setHints([{ kind: 'target', cells: [{ x: 0, y: 0 }] }]);
    expect(raf).not.toHaveBeenCalled();
  });

  it('setGame с animate:false не запускает анимацию появления символов, без него — запускает', () => {
    const empty = createLessonState(LESSONS.find((l) => l.id === 'place')!);
    const prepared = createLessonState(LESSONS.find((l) => l.id === 'five')!);
    const raf = globalThis.requestAnimationFrame as unknown as ReturnType<typeof vi.fn>;

    // Сначала уже показана какая-то позиция (иначе первая синхронизация и так без анимации).
    const instant = make({ effects: true });
    instant.setGame(empty);
    raf.mockClear();
    instant.setGame(prepared, { animate: false });
    expect(raf).not.toHaveBeenCalled();
    instant.destroy();

    const animated = make({ effects: true });
    animated.setGame(empty);
    raf.mockClear();
    animated.setGame(prepared);
    expect(raf).toHaveBeenCalled();
  });
});
