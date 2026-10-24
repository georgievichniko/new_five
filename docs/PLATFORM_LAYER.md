# Платформенный слой (src/platform)

Игра (`src/app.ts`) знает только интерфейс `Platform` — SDK Яндекса и VK живут в адаптерах.

| Часть | Что делает | Обычный запуск (`DefaultPlatform`) |
|---|---|---|
| `init()` | асинхронная подготовка (SDK, загрузка сохранений) | пусто |
| `language()` | `'ru' \| 'en'` | по `navigator.language` (ru + языки СНГ → ru) |
| `storage` | синхронный get/set/remove; адаптер сам сбрасывает данные на платформу | localStorage, при ошибках — память |
| `ads` | `showInterstitial()`, `showRewarded()` → `Promise<boolean>`, `rewardedAvailable()`; не бросают | рекламы нет (`false`) |
| `lifecycle` | `ready()`, `gameplayStart/Stop()`, `onPause(cb)` | пауза = вкладка скрыта/потеря фокуса |

`main.ts`: `platform.init()` (ошибка SDK не блокирует запуск) → `startApp(platform)` → `lifecycle.ready()`.

## Как подключать адаптеры
- Яндекс: `YaGames.init()` в `init()`, `getPlayer().getData()` → кэш для `storage`; `LoadingAPI.ready()`, `GameplayAPI.start/stop`, `game_api_pause/resume` → `emitPause`; `/sdk.js` только в яндекс-сборке.
- VK: `bridge.send('VKWebAppInit')` в `init()`; реклама через VK Bridge; язык по умолчанию ru; без упоминаний других платформ.
- Выбор адаптера — в `createPlatform()` по `VITE_PLATFORM`.
