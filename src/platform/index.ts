// src/platform/index.ts
// Выбор платформы. Адаптеры Яндекса и VK подключаются здесь по флагу сборки
// (VITE_PLATFORM), чтобы их SDK не попадали в чужие сборки.
import { DefaultPlatform } from './default';
import { YandexPlatform } from './yandex';
import type { Platform } from './types';

export type { Ads, KeyValueStorage, Lang, Lifecycle, Platform, PlatformId } from './types';
export { DefaultPlatform, detectLang } from './default';
export { LocalStorageAdapter, MemoryStorage } from './storage';

export { YandexPlatform, YandexStorage } from './yandex';

export function createPlatform(): Platform {
  if (import.meta.env.MODE === 'yandex') return new YandexPlatform();
  return new DefaultPlatform();
}
