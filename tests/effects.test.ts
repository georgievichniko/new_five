import { describe, expect, it } from 'vitest';
import {
  APPEAR_MS,
  CONFETTI_MS,
  appearAlpha,
  appearScale,
  createConfetti,
  decayVelocity,
  dentDepth,
  easeOutBack,
  particleAt,
  winBounceScale,
  winDurationMs,
} from '../src/ui/effects';

describe('effects', () => {
  it('easeOutBack: 0 → 1 с перелётом', () => {
    expect(easeOutBack(0)).toBeCloseTo(0, 5);
    expect(easeOutBack(1)).toBeCloseTo(1, 5);
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => easeOutBack(i / 49)));
    expect(peak).toBeGreaterThan(1.05);
  });

  it('появление: стартует мелким и заканчивается ровно в 1', () => {
    expect(appearScale(0)).toBeCloseTo(0.35, 5);
    expect(appearScale(APPEAR_MS)).toBeCloseTo(1, 5);
    expect(appearScale(APPEAR_MS * 10)).toBeCloseTo(1, 5);
    expect(appearAlpha(0)).toBe(0);
    expect(appearAlpha(APPEAR_MS)).toBe(1);
  });

  it('вмятина нарастает и ограничена 0..1', () => {
    expect(dentDepth(-5)).toBe(0);
    expect(dentDepth(1000)).toBe(1);
    expect(dentDepth(50)).toBeGreaterThan(0);
  });

  it('подпрыгивание выигрышных символов идёт по очереди и возвращается к 1', () => {
    expect(winBounceScale(0, 0)).toBe(1);
    expect(winBounceScale(160 + 170, 0)).toBeGreaterThan(1.2);
    expect(winBounceScale(160 + 70 * 3 + 170, 3)).toBeGreaterThan(1.2);
    expect(winBounceScale(160 + 170, 3)).toBe(1);
    expect(winBounceScale(5000, 2)).toBe(1);
    expect(winDurationMs(5)).toBeGreaterThanOrEqual(CONFETTI_MS);
  });

  it('конфетти: детерминированно при заданном rng, частицы затухают и падают', () => {
    let seed = 7;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const ps = createConfetti(2, 1, 48, 4, rng);
    expect(ps).toHaveLength(48);
    for (const p of ps) {
      expect(p.color).toBeGreaterThanOrEqual(0);
      expect(p.color).toBeLessThan(4);
      const start = particleAt(p, 0);
      const late = particleAt(p, CONFETTI_MS);
      expect(start.x).toBeCloseTo(2, 5);
      expect(start.alpha).toBe(1);
      expect(late.alpha).toBeCloseTo(0, 6);
      expect(late.y).toBeGreaterThan(start.y);
    }
  });

  it('инерция затухает до нуля', () => {
    let v = 1.5;
    for (let i = 0; i < 400 && v !== 0; i += 1) v = decayVelocity(v, 16);
    expect(v).toBe(0);
    expect(decayVelocity(-0.005, 16)).toBe(0);
  });
});

import { PULSE_MS, cellSeed, jitter, pulseAt } from '../src/ui/effects';

describe('рукописная неровность и импульс', () => {
  it('jitter детерминирован и лежит в [-1, 1]', () => {
    for (let i = 0; i < 50; i += 1) {
      const a = jitter(cellSeed(3, -7), i);
      expect(a).toBe(jitter(cellSeed(3, -7), i));
      expect(a).toBeGreaterThanOrEqual(-1);
      expect(a).toBeLessThanOrEqual(1);
    }
  });
  it('разные клетки дают разные зёрна и значения', () => {
    expect(cellSeed(1, 2)).not.toBe(cellSeed(2, 1));
    expect(jitter(cellSeed(1, 2), 0)).not.toBe(jitter(cellSeed(2, 1), 0));
  });
  it('pulseAt: растёт и гаснет, после PULSE_MS — null', () => {
    expect(pulseAt(-1)).toBeNull();
    expect(pulseAt(PULSE_MS)).toBeNull();
    const a = pulseAt(100)!;
    const b = pulseAt(600)!;
    expect(b.grow).toBeGreaterThan(a.grow);
    expect(b.alpha).toBeLessThan(a.alpha);
  });
});
