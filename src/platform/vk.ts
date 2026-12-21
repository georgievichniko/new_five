// src/platform/vk.ts
// Адаптер VK Mini Apps (VK Bridge). Правила — docs/PLATFORM_VK.md.
// Сверено с документацией VK Bridge 03.12.2026: VKWebAppInit, VKWebAppShowNativeAds
// (ad_format: interstitial | reward), VKWebAppStorageGet/Set (лимит значения 4096 символов,
// лимит 1000 переменных на пользователя и 1000 вызовов в час), VKWebAppCheckNativeAds
// (предзагрузка рекламы), use_waterfall:false для reward (иначе при нехватке reward
// может показаться interstitial без награды — запрещено правилом «награда только за просмотр»).
import { agreementDocs } from '../legal';
import type { AgreementDoc } from '../ui/AppUI';
import { createLifecycle } from './default';
import { MemoryStorage } from './storage';
import type { Ads, KeyValueStorage, Lang, Lifecycle, Platform } from './types';

/** Минимальный интерфейс VK Bridge (его реализует default-экспорт @vkontakte/vk-bridge). */
export interface VkBridge {
  send(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  subscribe(cb: (event: { detail?: { type?: string; data?: unknown } }) => void): void;
}

const CHUNK = 3500; // значение в VK Storage ограничено 4096 символами
const FLUSH_DELAY_MS = 800;
const INTERSTITIAL_GAP_MS = 30_000; // правила VK: не чаще 1 раза в 30 с
const AGREED_KEY = 'five.agreed';
const INDEX_KEY = 'five.index';

// VK Storage допускает в имени только [a-zA-Z_\-0-9]. Кодируем всё остальное,
// включая точку и underscore, чтобы избежать коллизий между логическими ключами.
const toVkKey = (key: string): string => key.replace(/[^a-zA-Z0-9-]/g, (ch) => `_${ch.codePointAt(0)!.toString(16).padStart(2, '0')}`);
const suffix = (i: number): string => (i === -1 ? '_n' : `_${i}`);
const chunkKey = (key: string, i: number): string => `${toVkKey(key)}${suffix(i)}`;
const INDEX_VK_KEY = toVkKey(INDEX_KEY);

/**
 * Хранилище: кэш в памяти, запись в VKWebAppStorageSet порциями, чтобы обойти лимит значения.
 * Логические ключи кодируются в допустимый для VK алфавит; чанки: `<имя>_<i>`, метаданные
 * `<имя>_n`, индексный список ключей — `five_2eindex` (JSON-массив имён ключей).
 * Удаление и сокращение значения очищают ненужные чанки пустыми значениями
 * (иначе сиротские чанки накапливаются до лимита 1000 переменных на пользователя).
 */
export class VkStorage implements KeyValueStorage {
  private readonly cache = new MemoryStorage();
  private readonly dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private knownKeys = new Set<string>();

  /** Число чанков, известное по метаданным (для очистки при удалении). */
  private readonly metas = new Map<string, number>();

  constructor(private readonly bridge: VkBridge) {}

  async load(): Promise<void> {
    const idx = await this.bridge.send('VKWebAppStorageGet', { keys: [INDEX_VK_KEY] });
    const raw = (idx.keys as { key: string; value: string }[] | undefined)?.find((k) => k.key === INDEX_VK_KEY)?.value;
    let keys: string[] = [];
    try { keys = raw ? (JSON.parse(raw) as string[]) : []; } catch { keys = []; }
    this.knownKeys = new Set(keys);
    if (keys.length === 0) return;
    const metaKeys = keys.map((k) => chunkKey(k, -1));
    const metas = await this.bridge.send('VKWebAppStorageGet', { keys: metaKeys });
    // Имя мета-ключа → логическое имя: в VK Storage имена закодированы.
    const logicalByMeta = new Map(keys.map((k) => [chunkKey(k, -1), k]));
    const counts = new Map<string, number>();
    for (const m of (metas.keys as { key: string; value: string }[] | undefined) ?? []) {
      const logical = logicalByMeta.get(m.key);
      if (logical === undefined) continue;
      const count = Number(m.value) || 0;
      counts.set(logical, count);
      if (count > 0) this.metas.set(logical, count);
    }
    const chunkKeys: string[] = [];
    for (const [k, n] of counts) for (let i = 0; i < n; i += 1) chunkKeys.push(chunkKey(k, i));
    if (chunkKeys.length === 0) return;
    const chunks = new Map<string, string>();
    // VK отдаёт не больше 1000 ключей за запрос; у нас их единицы.
    const res = await this.bridge.send('VKWebAppStorageGet', { keys: chunkKeys });
    for (const c of (res.keys as { key: string; value: string }[] | undefined) ?? []) chunks.set(c.key, c.value);
    for (const [k, n] of counts) {
      let value = '';
      let ok = true;
      for (let i = 0; i < n; i += 1) {
        const part = chunks.get(chunkKey(k, i));
        if (part === undefined) { ok = false; break; }
        value += part;
      }
      if (ok && n > 0) this.cache.set(k, value);
    }
  }

  get(key: string): string | null { return this.cache.get(key); }

  set(key: string, value: string): void {
    this.cache.set(key, value);
    this.knownKeys.add(key);
    this.mark(key);
  }

  remove(key: string): void {
    this.cache.remove(key);
    this.knownKeys.delete(key);
    this.mark(key);
  }

  private mark(key: string): void {
    this.dirty.add(key);
    if (this.timer === null) this.timer = setTimeout(() => this.flush(), FLUSH_DELAY_MS);
  }

  private writeIndex(): void {
    void this.bridge.send('VKWebAppStorageSet', { key: INDEX_VK_KEY, value: JSON.stringify([...this.knownKeys]) }).catch(() => undefined);
  }

  /** Сбросить накопленные изменения на сервер (без ожидания дебаунса). */
  flush(): void {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    const keys = [...this.dirty];
    this.dirty.clear();
    if (keys.length === 0) return;
    const set = (key: string, value: string): void => {
      void this.bridge.send('VKWebAppStorageSet', { key, value }).catch(() => undefined);
    };
    for (const k of keys) {
      const value = this.cache.get(k);
      const oldMeta = this.metas.get(k) ?? 0;
      if (value === null) {
        // честное удаление: очищаем чанки; VK сам удаляет переменную с пустым значением
        for (let i = 0; i < oldMeta; i += 1) set(chunkKey(k, i), '');
        set(chunkKey(k, -1), '');
        this.metas.delete(k);
        continue;
      }
      const n = Math.max(1, Math.ceil(value.length / CHUNK));
      for (let i = 0; i < n; i += 1) set(chunkKey(k, i), value.slice(i * CHUNK, (i + 1) * CHUNK));
      // при сокращении значения старые чанки за новым концом больше не нужны
      for (let i = n; i < oldMeta; i += 1) set(chunkKey(k, i), '');
      set(chunkKey(k, -1), String(n));
      this.metas.set(k, n);
    }
    this.writeIndex();
  }
}

export class VkPlatform implements Platform {
  readonly id = 'vk' as const;
  readonly storage: VkStorage;
  readonly ads: Ads;
  readonly lifecycle: Lifecycle;
  private readonly hub = createLifecycle();
  private lang: Lang = 'ru'; // по умолчанию русский (VK 3.1)
  private lastInterstitial = -Infinity;
  private adOpen = false;
  private preloadOk = false;

  private bridgeImpl: VkBridge | null = null;
  /** Мост, делегирующий вызовы загруженной библиотеке (загрузка — в init()). */
  private readonly bridge: VkBridge = {
    send: (m, p) => {
      if (!this.bridgeImpl) return Promise.reject(new Error('VK Bridge не загружен'));
      return this.bridgeImpl.send(m, p);
    },
    subscribe: (cb) => this.bridgeImpl?.subscribe(cb),
  };

  /** loader подгружает @vkontakte/vk-bridge только в VK-сборке. */
  constructor(
    private readonly loader: () => Promise<VkBridge>,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.storage = new VkStorage(this.bridge);
    this.lifecycle = {
      ready: () => undefined,
      gameplayStart: () => undefined,
      gameplayStop: () => undefined,
      onPause: (cb) => this.hub.onPause(cb),
    };
    this.ads = {
      rewardedAvailable: () => this.preloadOk,
      showInterstitial: () => this.showInterstitial(),
      showRewarded: () => this.showRewarded(),
    };
  }

  async init(): Promise<void> {
    this.bridgeImpl = await this.loader();
    // VKWebAppInit — до загрузки основных ресурсов и не позже 30 с после старта.
    await this.bridge.send('VKWebAppInit');
    this.bridge.subscribe((e) => {
      const type = e.detail?.type;
      if (type === 'VKWebAppViewHide') {
        this.storage.flush(); // не терять несохранённые данные
        this.hub.emitPause(true);
      } else if (type === 'VKWebAppViewRestore') {
        this.hub.emitPause(false);
      }
    });
    // Язык: vk_language — стандартный параметр запуска VK Mini Apps в URL приложения.
    // Читаем напрямую; в средах без window (тесты, SSR) остаёмся на русском.
    const search = typeof window === 'undefined' ? '' : window.location.search;
    const params = new URLSearchParams(search);
    const l = String(params.get('vk_language') ?? '');
    this.lang = ['ru', 'uk', 'be', 'kz', 'kk'].includes(l) ? 'ru' : l === '' ? 'ru' : 'en';
    try { await this.storage.load(); } catch { /* играем без облачных данных */ }
    // Предзагрузка rewarded-рекламы: к моменту показа реклама уже готова и не тормозит игру.
    this.preloadRewarded();
  }

  language(): Lang { return this.lang; }

  requiresAgreement(): boolean {
    return this.storage.get(AGREED_KEY) !== '1';
  }

  agreementDocs(): AgreementDoc[] { return agreementDocs(this.lang); }

  /** Запомнить, что игрок принял соглашение. */
  acceptAgreement(): void {
    this.storage.set(AGREED_KEY, '1');
    this.storage.flush();
  }

  private preloadRewarded(): void {
    void this.bridge.send('VKWebAppCheckNativeAds', { ad_format: 'reward', use_waterfall: false })
      .then((res) => { this.preloadOk = res.result === true; })
      .catch(() => { this.preloadOk = false; });
  }

  private async show(format: 'interstitial' | 'reward'): Promise<boolean> {
    if (this.adOpen) return false;
    this.adOpen = true;
    this.hub.emitPause(true);
    try {
      // use_waterfall:false — для reward не подставлять interstitial без награды
      // (запрещено правилом: вознаграждение только за просмотр вознаграждаемой рекламы).
      const params: Record<string, unknown> = { ad_format: format };
      if (format === 'reward') params.use_waterfall = false;
      const res = await this.bridge.send('VKWebAppShowNativeAds', params);
      return res.result === true;
    } catch {
      return false; // в т. ч. код 20 «нет рекламы»
    } finally {
      this.adOpen = false;
      this.hub.emitPause(false);
      if (format === 'reward') this.preloadRewarded(); // готовим следующий показ
    }
  }

  private async showInterstitial(): Promise<boolean> {
    const t = this.now();
    if (t - this.lastInterstitial < INTERSTITIAL_GAP_MS) return false;
    const shown = await this.show('interstitial');
    if (shown) this.lastInterstitial = this.now();
    return shown;
  }

  private showRewarded(): Promise<boolean> {
    return this.show('reward');
  }
}
