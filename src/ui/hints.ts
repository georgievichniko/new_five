// Геометрия подсказок обучения: стрелка к цели за краем экрана и пульсация колец.
// Чистые функции без DOM — чтобы их можно было проверять тестами.

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface EdgeArrow {
  /** Где рисовать стрелку (у края экрана). */
  readonly x: number;
  readonly y: number;
  /** Куда она смотрит, радианы (0 — вправо, π/2 — вниз). */
  readonly angle: number;
}

/**
 * Стрелка у края экрана в сторону цели. null — цель на экране (или рядом с ним,
 * в пределах `reach`), стрелка не нужна.
 * `margin` — отступ стрелки от края экрана.
 */
export function edgeArrow(
  target: Point,
  width: number,
  height: number,
  margin: number,
  reach = 0,
): EdgeArrow | null {
  if (target.x >= -reach && target.x <= width + reach && target.y >= -reach && target.y <= height + reach) {
    return null;
  }
  const cx = width / 2;
  const cy = height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  const halfW = Math.max(0, cx - margin);
  const halfH = Math.max(0, cy - margin);
  const tx = dx === 0 ? Infinity : halfW / Math.abs(dx);
  const ty = dy === 0 ? Infinity : halfH / Math.abs(dy);
  const t = Math.min(tx, ty, 1);
  return { x: cx + dx * t, y: cy + dy * t, angle: Math.atan2(dy, dx) };
}

export const HINT_PULSE_MS = 1400;

/** Плавная пульсация 0…1 (0.5 в момент времени 0), период HINT_PULSE_MS. */
export function hintPulse(now: number): number {
  return 0.5 + 0.5 * Math.sin((2 * Math.PI * now) / HINT_PULSE_MS);
}
