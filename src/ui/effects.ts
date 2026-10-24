// src/ui/effects.ts
// Чистые функции для анимаций поля (без DOM) — их можно тестировать.

export const APPEAR_MS = 380;
export const RIPPLE_MS = 460;
export const WIN_LINE_MS = 480;
export const WIN_BOUNCE_START_MS = 160;
export const WIN_BOUNCE_STEP_MS = 70;
export const WIN_BOUNCE_MS = 340;
export const CONFETTI_MS = 1500;
export const DENT_IN_MS = 110;

export function clamp01(value: number): number {
  if (!(value > 0)) return 0;
  return value > 1 ? 1 : value;
}

/** Пружинное появление: 0 → 1 с небольшим перелётом. */
export function easeOutBack(t: number): number {
  const c1 = 1.9;
  const c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

export function easeOutCubic(t: number): number {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

/** Масштаб символа во время появления (старт 0.35, перелёт ~1.12, конец 1). */
export function appearScale(elapsedMs: number): number {
  const t = clamp01(elapsedMs / APPEAR_MS);
  return 0.35 + 0.65 * easeOutBack(t);
}

/** Прозрачность символа во время появления. */
export function appearAlpha(elapsedMs: number): number {
  return clamp01(elapsedMs / (APPEAR_MS * 0.35));
}

/** Глубина «вмятины» 0..1 при нажатии (поле прогибается под пальцем). */
export function dentDepth(elapsedMs: number): number {
  return easeOutCubic(elapsedMs / DENT_IN_MS);
}

/** Подпрыгивание символа выигрышной линии: 1 → 1.28 → 1. */
export function winBounceScale(elapsedMs: number, index: number): number {
  const local = elapsedMs - WIN_BOUNCE_START_MS - index * WIN_BOUNCE_STEP_MS;
  if (local <= 0 || local >= WIN_BOUNCE_MS) return 1;
  return 1 + 0.28 * Math.sin((local / WIN_BOUNCE_MS) * Math.PI);
}

/** Сколько миллисекунд длится вся анимация победы для линии из n клеток. */
export function winDurationMs(n: number): number {
  return Math.max(
    CONFETTI_MS,
    WIN_BOUNCE_START_MS + n * WIN_BOUNCE_STEP_MS + WIN_BOUNCE_MS,
  );
}

export interface Particle {
  /** Позиция в клетках (мировые координаты). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  angle: number;
  color: number;
}

/**
 * Конфетти из центра выигрышной линии. Координаты и скорости — в клетках
 * (и клетках в секунду), поэтому масштаб поля не важен.
 */
export function createConfetti(
  centerX: number,
  centerY: number,
  count: number,
  colors: number,
  rng: () => number,
): Particle[] {
  const particles: Particle[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = rng() * Math.PI * 2;
    const speed = 2.5 + rng() * 5.5;
    particles.push({
      x: centerX,
      y: centerY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3,
      size: 0.1 + rng() * 0.1,
      spin: (rng() - 0.5) * 14,
      angle: rng() * Math.PI * 2,
      color: Math.floor(rng() * Math.max(1, colors)),
    });
  }
  return particles;
}

const GRAVITY = 12;

/** Позиция частицы через elapsedMs (без накопления ошибки, по формуле). */
export function particleAt(
  p: Particle,
  elapsedMs: number,
): { x: number; y: number; angle: number; alpha: number } {
  const t = Math.max(0, elapsedMs) / 1000;
  const drag = Math.exp(-1.6 * t);
  return {
    x: p.x + p.vx * ((1 - drag) / 1.6),
    y: p.y + p.vy * ((1 - drag) / 1.6) + 0.5 * GRAVITY * t * t,
    angle: p.angle + p.spin * t,
    alpha: 1 - clamp01((elapsedMs - CONFETTI_MS * 0.55) / (CONFETTI_MS * 0.45)),
  };
}

/** Следующая скорость инерции за dt мс: экспоненциальное затухание. */
export function decayVelocity(velocity: number, dtMs: number): number {
  const next = velocity * Math.exp(-dtMs / 320);
  return Math.abs(next) < 0.01 ? 0 : next;
}

export const PULSE_MS = 900;

/** Детерминированный «шум» в диапазоне [-1, 1] по целому зерну и номеру (для рукописной неровности). */
export function jitter(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h / 0xffffffff) * 2 - 1;
}

/** Зерно по координатам клетки. */
export function cellSeed(x: number, y: number): number {
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) | 0;
}

/** Импульс подсветки последнего хода: радиус растёт от 0 до 1 за PULSE_MS, прозрачность падает от 1 до 0. */
export function pulseAt(elapsedMs: number): { grow: number; alpha: number } | null {
  if (elapsedMs < 0 || elapsedMs >= PULSE_MS) return null;
  const t = elapsedMs / PULSE_MS;
  return { grow: easeOutCubic(t), alpha: 1 - t };
}
