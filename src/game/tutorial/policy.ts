import type { KeyValueStorage } from '../../platform/types';

/** Ключ в хранилище платформы: обучение пройдено или пропущено. */
export const TUTORIAL_DONE_KEY = 'five.tutorialDone';

export function isTutorialDone(store: KeyValueStorage): boolean {
  try {
    return store.get(TUTORIAL_DONE_KEY) === '1';
  } catch {
    return false; // хранилище может быть недоступно
  }
}

export function markTutorialDone(store: KeyValueStorage): void {
  try {
    store.set(TUTORIAL_DONE_KEY, '1');
  } catch {
    // Не страшно: обучение предложат ещё раз.
  }
}

/**
 * Запускать ли обучение само при нажатии «Играть».
 * Только новичкам, и не тем, у кого уже есть сохранённая партия (они играли до обучения).
 */
export function shouldAutoStartTutorial(done: boolean, hasSavedGame: boolean): boolean {
  return !done && !hasSavedGame;
}
