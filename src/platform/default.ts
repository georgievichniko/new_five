// src/platform/default.ts
// Платформа по умолчанию — обычный запуск в браузере (и локальная разработка).
// Реклама отсутствует, сохранения — в localStorage.
import { LocalStorageAdapter } from './storage';
import type { Ads, KeyValueStorage, Lang, Lifecycle, Platform } from './types';

export function detectLang(navLang: string | undefined | null): Lang {
  const l = (navLang ?? '').toLowerCase();
  // Русский и близкие языки СНГ, где игра выходит на русском.
  return /^(ru|be|kk|uk|uz|ky|hy|az|tg|tk)/.test(l) ? 'ru' : 'en';
}

export const noAds: Ads = {
  rewardedAvailable: () => false,
  showInterstitial: () => Promise.resolve(false),
  showRewarded: () => Promise.resolve(false),
};

/** Жизненный цикл с ручной рассылкой паузы — общий для всех адаптеров. */
export function createLifecycle(): Lifecycle & { emitPause(paused: boolean): void } {
  const listeners = new Set<(paused: boolean) => void>();
  return {
    ready() { /* нечего сообщать */ },
    gameplayStart() { /* нечего сообщать */ },
    gameplayStop() { /* нечего сообщать */ },
    onPause(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    emitPause(paused) {
      for (const cb of [...listeners]) cb(paused);
    },
  };
}

export class DefaultPlatform implements Platform {
  readonly id = 'web' as const;
  readonly ads: Ads = noAds;
  readonly lifecycle: Lifecycle;
  readonly storage: KeyValueStorage;
  private readonly lang: Lang;

  constructor(opts: { storage?: KeyValueStorage; navLang?: string } = {}) {
    this.storage = opts.storage ?? new LocalStorageAdapter();
    this.lang = detectLang(opts.navLang ?? (typeof navigator === 'undefined' ? '' : navigator.language));
    const lifecycle = createLifecycle();
    this.lifecycle = lifecycle;
    // В браузере пауза = вкладка скрыта или окно потеряло фокус (Яндекс 1.3 / VK 2.2.5).
    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', () => lifecycle.emitPause(document.hidden));
      window.addEventListener('blur', () => lifecycle.emitPause(true));
      window.addEventListener('focus', () => lifecycle.emitPause(document.hidden));
    }
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  language(): Lang {
    return this.lang;
  }

  requiresAgreement(): boolean {
    return false;
  }

  agreementDocs(): never[] { return []; }

  acceptAgreement(): void { /* не требуется */ }
}
