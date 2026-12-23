import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../src/platform/storage';
import {
  TUTORIAL_DONE_KEY,
  isTutorialDone,
  markTutorialDone,
  shouldAutoStartTutorial,
} from '../src/game/tutorial';
import type { KeyValueStorage } from '../src/platform/types';

describe('обучение: когда показывать', () => {
  it('новичку без сохранённой партии — запускать само', () => {
    expect(shouldAutoStartTutorial(false, false)).toBe(true);
  });
  it('если обучение пройдено или пропущено — не запускать', () => {
    expect(shouldAutoStartTutorial(true, false)).toBe(false);
  });
  it('если есть сохранённая партия — не навязывать', () => {
    expect(shouldAutoStartTutorial(false, true)).toBe(false);
    expect(shouldAutoStartTutorial(true, true)).toBe(false);
  });
});

describe('обучение: признак «пройдено» в хранилище', () => {
  it('по умолчанию не пройдено; после отметки пройдено', () => {
    const store = new MemoryStorage();
    expect(isTutorialDone(store)).toBe(false);
    markTutorialDone(store);
    expect(isTutorialDone(store)).toBe(true);
    expect(store.get(TUTORIAL_DONE_KEY)).toBe('1');
  });

  it('недоступное хранилище не ломает игру', () => {
    const broken: KeyValueStorage = {
      get: () => { throw new Error('нет доступа'); },
      set: () => { throw new Error('нет доступа'); },
      remove: () => { throw new Error('нет доступа'); },
    };
    expect(isTutorialDone(broken)).toBe(false);
    expect(() => markTutorialDone(broken)).not.toThrow();
  });
});
