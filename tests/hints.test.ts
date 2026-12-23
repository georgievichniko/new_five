import { describe, expect, it } from 'vitest';
import { HINT_PULSE_MS, edgeArrow, hintPulse } from '../src/ui/hints';

describe('edgeArrow', () => {
  const W = 400;
  const H = 600;

  it('цель на экране — стрелка не нужна', () => {
    expect(edgeArrow({ x: 200, y: 300 }, W, H, 30)).toBeNull();
    expect(edgeArrow({ x: 0, y: 0 }, W, H, 30)).toBeNull();
    expect(edgeArrow({ x: W, y: H }, W, H, 30)).toBeNull();
  });

  it('цель чуть за краем, но в пределах reach — стрелка не нужна', () => {
    expect(edgeArrow({ x: W + 20, y: 300 }, W, H, 30, 24)).toBeNull();
    expect(edgeArrow({ x: W + 25, y: 300 }, W, H, 30, 24)).not.toBeNull();
  });

  it('цель справа: стрелка у правого края, смотрит вправо', () => {
    const a = edgeArrow({ x: 1000, y: 300 }, W, H, 30);
    expect(a).not.toBeNull();
    expect(a!.x).toBeCloseTo(W - 30);
    expect(a!.y).toBeCloseTo(300);
    expect(a!.angle).toBeCloseTo(0);
  });

  it('цель внизу: стрелка у нижнего края, смотрит вниз', () => {
    const a = edgeArrow({ x: 200, y: 2000 }, W, H, 30);
    expect(a!.x).toBeCloseTo(200);
    expect(a!.y).toBeCloseTo(H - 30);
    expect(a!.angle).toBeCloseTo(Math.PI / 2);
  });

  it('цель по диагонали: стрелка на границе внутреннего прямоугольника и на луче к цели', () => {
    const target = { x: 1400, y: -800 };
    const a = edgeArrow(target, W, H, 30)!;
    const onVerticalEdge = Math.abs(a.x - (W - 30)) < 1e-6 || Math.abs(a.x - 30) < 1e-6;
    const onHorizontalEdge = Math.abs(a.y - 30) < 1e-6 || Math.abs(a.y - (H - 30)) < 1e-6;
    expect(onVerticalEdge || onHorizontalEdge).toBe(true);
    // Лежит на луче от центра к цели: векторы сонаправлены.
    const cross = (a.x - W / 2) * (target.y - H / 2) - (a.y - H / 2) * (target.x - W / 2);
    expect(Math.abs(cross)).toBeLessThan(1e-6);
    expect(a.angle).toBeCloseTo(Math.atan2(target.y - H / 2, target.x - W / 2));
  });

  it('очень маленький экран не ломает расчёт', () => {
    const a = edgeArrow({ x: 500, y: 500 }, 40, 40, 30);
    expect(a).not.toBeNull();
    expect(Number.isFinite(a!.x) && Number.isFinite(a!.y)).toBe(true);
  });
});

describe('hintPulse', () => {
  it('значения от 0 до 1 и период HINT_PULSE_MS', () => {
    for (let t = 0; t < 3 * HINT_PULSE_MS; t += 37) {
      const v = hintPulse(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(hintPulse(t + HINT_PULSE_MS)).toBeCloseTo(v, 9);
    }
    expect(hintPulse(0)).toBeCloseTo(0.5);
    expect(hintPulse(HINT_PULSE_MS / 4)).toBeCloseTo(1);
  });
});
