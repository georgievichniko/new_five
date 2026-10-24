// src/platform/yandex.ts
// Адаптер Яндекс Игр. SDK (/sdk.js) подключается только в сборке `--mode yandex`.
// Факты и правила — docs/PLATFORM_YANDEX.md.
import { createLifecycle, detectLang } from './default';
import { MemoryStorage } from './storage';
import type { Ads, KeyValueStorage, Lang, Lifecycle, Platform } from './types';

/** Минимальное описание SDK — только то, чем пользуемся. */
export interface YandexAdCallbacks {
  onOpen?: () => void;
  onClose?: (wasShown: boolean) => void;
  onError?: (error: unknown) => void;
  onRewarded?: () => void;
}
export interface YandexSdk {
  environment?: { i18n?: { lang?: string } };
  features?: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  adv: {
    showFullscreenAdv(o: { callbacks: YandexAdCallbacks }): void;
    showRewardedVideo(o: { callbacks: YandexAdCallbacks }): void;
  };
  getPlayer(o?: { scopes?: boolean }): Promise<YandexPlayer>;
  on?(event: string, cb: () => void): unknown;
}
export interface YandexPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown>>;
  setData(data: Record<string, unknown>, flush?: boolean): Promise<unknown>;
}
export interface YaGamesGlobal {
  init(): Promise<YandexSdk>;
}

const FLUSH_DELAY_MS = 800;
const DATA_KEY = 'five';
const INIT_TIMEOUT_MS = 8000;

/** Хранилище: данные в памяти, запись в player.setData с задержкой (лимит 200 КБ). */
export class YandexStorage implements KeyValueStorage {
  private readonly cache = new MemoryStorage();
  private player: YandexPlayer | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  load(player: YandexPlayer | null, raw: unknown): void {
    this.player = player;
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof v === 'string') this.cache.set(k, v);
      }
    }
  }

  get(key: string): string | null { return this.cache.get(key); }

  set(key: string, value: string): void {
    this.cache.set(key, value);
    this.scheduleFlush();
  }

  remove(key: string): void {
    this.cache.remove(key);
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (!this.player || this.timer !== null) return;
    this.timer = setTimeout(() => this.flush(), FLUSH_DELAY_MS);
  }

  flush(): void {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    const player = this.player;
    if (!player) return;
    player.setData({ [DATA_KEY]: this.cache.snapshot() }, false).catch(() => undefined);
  }
}

export class YandexPlatform implements Platform {
  readonly id = 'yandex' as const;
  readonly storage = new YandexStorage();
  readonly ads: Ads;
  readonly lifecycle: Lifecycle;
  private sdk: YandexSdk | null = null;
  private lang: Lang = 'ru';
  private readonly pauseHub = createLifecycle();
  private playing = false;
  private adOpen = false;

  constructor(private readonly getGlobal: () => YaGamesGlobal | undefined = () => (globalThis as { YaGames?: YaGamesGlobal }).YaGames) {
    this.lifecycle = {
      ready: () => { this.sdk?.features?.LoadingAPI?.ready(); },
      gameplayStart: () => {
        if (this.playing || this.adOpen) return;
        this.playing = true;
        this.sdk?.features?.GameplayAPI?.start();
      },
      gameplayStop: () => {
        if (!this.playing) return;
        this.playing = false;
        this.sdk?.features?.GameplayAPI?.stop();
      },
      onPause: (cb) => this.pauseHub.onPause(cb),
    };
    this.ads = {
      rewardedAvailable: () => this.sdk !== null,
      showInterstitial: () => this.showAd('interstitial'),
      showRewarded: () => this.showAd('rewarded'),
    };
  }

  async init(): Promise<void> {
    const ya = this.getGlobal();
    if (!ya) throw new Error('YaGames недоступен');
    const sdk = await withTimeout(ya.init(), INIT_TIMEOUT_MS);
    this.sdk = sdk;
    this.lang = detectLang(sdk.environment?.i18n?.lang);
    sdk.on?.('game_api_pause', () => this.pauseHub.emitPause(true));
    sdk.on?.('game_api_resume', () => this.pauseHub.emitPause(false));
    let player: YandexPlayer | null = null;
    let data: unknown = null;
    try {
      player = await withTimeout(sdk.getPlayer({ scopes: false }), INIT_TIMEOUT_MS);
      data = (await withTimeout(player.getData([DATA_KEY]), INIT_TIMEOUT_MS))[DATA_KEY];
    } catch {
      // Без игрока играем, но сохранения живут только до закрытия страницы.
    }
    this.storage.load(player, data);
    // Сохраняем, пока вкладку не закрыли.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.storage.flush(); });
    }
  }

  language(): Lang { return this.lang; }

  requiresAgreement(): boolean { return false; }

  agreementDocs(): never[] { return []; }

  acceptAgreement(): void { /* не требуется */ }

  private showAd(kind: 'interstitial' | 'rewarded'): Promise<boolean> {
    const sdk = this.sdk;
    if (!sdk || this.adOpen) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      let rewarded = false;
      let done = false;
      const finish = (result: boolean): void => {
        if (done) return;
        done = true;
        this.adOpen = false;
        this.pauseHub.emitPause(false);
        resolve(result);
      };
      const callbacks: YandexAdCallbacks = {
        onOpen: () => { this.adOpen = true; this.pauseHub.emitPause(true); },
        onRewarded: () => { rewarded = true; },
        onClose: (wasShown) => finish(kind === 'rewarded' ? rewarded : wasShown !== false),
        onError: () => finish(false),
      };
      try {
        if (kind === 'rewarded') sdk.adv.showRewardedVideo({ callbacks });
        else sdk.adv.showFullscreenAdv({ callbacks });
      } catch {
        finish(false);
      }
    });
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
