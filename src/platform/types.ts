// src/platform/types.ts
// Единый слой над платформами (обычный запуск, Яндекс Игры, VK Mini Apps).
// Игра знает только этот интерфейс; SDK платформ живут в своих адаптерах.

import type { AgreementDoc } from '../ui/AppUI';

export type Lang = 'ru' | 'en';
export type PlatformId = 'web' | 'yandex' | 'vk';

/**
 * Синхронное хранилище ключ-значение. Адаптеры загружают данные в init()
 * и сбрасывают изменения на платформу сами (например, player.setData у Яндекса).
 */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface Ads {
  /** Есть ли смысл предлагать игроку «посмотреть рекламу за награду». */
  rewardedAvailable(): boolean;
  /** Реклама между партиями. true — реклама была показана. Никогда не бросает. */
  showInterstitial(): Promise<boolean>;
  /** Реклама за награду. true — награда заслужена. Никогда не бросает. */
  showRewarded(): Promise<boolean>;
}

export interface Lifecycle {
  /** Игра загружена и готова (Яндекс LoadingAPI.ready). */
  ready(): void;
  /** Началась партия (Яндекс GameplayAPI.start). */
  gameplayStart(): void;
  /** Партия остановлена: меню, окно результата, реклама (GameplayAPI.stop). */
  gameplayStop(): void;
  /** Платформа просит поставить игру на паузу / снять паузу. Возвращает отписку. */
  onPause(cb: (paused: boolean) => void): () => void;
}

export interface Platform {
  readonly id: PlatformId;
  /** Асинхронная подготовка (SDK, загрузка сохранений). Вызвать один раз до запуска игры. */
  init(): Promise<void>;
  language(): Lang;
  /** Нужно ли до начала игры принять соглашение и политику (VK 1.1.4). */
  requiresAgreement(): boolean;
  /** Тексты для окна принятия (пусто, если принятие не требуется). */
  agreementDocs(): AgreementDoc[];
  /** Игрок принял соглашение — запомнить. */
  acceptAgreement(): void;
  readonly storage: KeyValueStorage;
  readonly ads: Ads;
  readonly lifecycle: Lifecycle;
}
