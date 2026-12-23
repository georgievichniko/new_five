import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import ru from '../src/i18n/ru.json';
import { LESSONS } from '../src/game/tutorial';
import html from '../src/ui/app.html?raw';

const ruStrings = ru as Record<string, string>;
const enStrings = en as Record<string, string>;

function htmlKeys(attr: string): string[] {
  return [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g'))].map((m) => m[1] as string);
}

describe('строки интерфейса', () => {
  it('в RU и EN одинаковые ключи', () => {
    expect(Object.keys(enStrings).sort()).toEqual(Object.keys(ruStrings).sort());
  });

  it('нет пустых строк', () => {
    for (const [lang, dict] of [['ru', ruStrings], ['en', enStrings]] as const) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), `${lang}:${key}`).not.toBe('');
      }
    }
  });

  it('все ключи из разметки app.html есть в обоих языках', () => {
    const keys = [...htmlKeys('data-i18n'), ...htmlKeys('data-i18n-aria')];
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(ruStrings[key], `ru:${key}`).toBeDefined();
      expect(enStrings[key], `en:${key}`).toBeDefined();
    }
  });

  it('тексты уроков обучения есть в обоих языках', () => {
    const keys = [
      ...LESSONS.flatMap((l) => [l.textKey, l.wrongKey, l.doneKey]),
      'tutorial_title', 'tutorial_step', 'tutorial_next', 'tutorial_finish', 'tutorial_finish_play',
      'tutorial_skip', 'tutorial_retry', 'tutorial_button',
    ];
    for (const key of keys) {
      expect(ruStrings[key], `ru:${key}`).toBeDefined();
      expect(enStrings[key], `en:${key}`).toBeDefined();
    }
  });

  it('«Шаг n из m» содержит оба плейсхолдера', () => {
    for (const dict of [ruStrings, enStrings]) {
      expect(dict.tutorial_step).toContain('{n}');
      expect(dict.tutorial_step).toContain('{m}');
    }
  });
});
