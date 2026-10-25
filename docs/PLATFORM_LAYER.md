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

## Яндекс-адаптер (src/platform/yandex.ts) — готов
- Сборка: `npm run build:yandex` (режим `yandex`: в `<head>` добавляется `<script src="/sdk.js">`, `createPlatform()` возвращает `YandexPlatform`). Архив: `npm run pack:yandex` → `five-in-row-yandex-<версия>.zip`. Обычная `npm run build` SDK не содержит.
- `init()`: `YaGames.init()` (таймаут 8 с), язык из `environment.i18n.lang`, данные игрока `getPlayer().getData(['five'])`. Если игрок недоступен — игра работает, сохранения живут до закрытия страницы. Ошибка init не блокирует запуск (см. main.ts).
- Хранилище: кэш в памяти, `player.setData({five: …}, false)` с задержкой 0,8 с и при скрытии вкладки.
- `lifecycle`: `LoadingAPI.ready()` после запуска, `GameplayAPI.start/stop` без дублей, `game_api_pause/resume` → пауза звука; во время рекламы тоже пауза.
- Реклама: между партиями (кнопка «Новая игра» / «Сыграть ещё» после сыгранной партии) — `showFullscreenAdv`; отмена хода против компьютера — `showRewardedVideo` (кнопка подписана «Отменить ход ▶ видео»); в режиме «вдвоём» отмена бесплатная. Ошибка рекламы = «не показана», игру не блокирует (отмена хода в этом случае не выполняется).
- Проверено: тесты на моке SDK (7), прогон в Chromium с поддельным `/sdk.js` (ready/start/stop/inter/rewarded в правильном порядке, setData вызывается).
- НЕ проверено на настоящей платформе: черновик в консоли Яндекса, поведение реального SDK (тайминги, автопоказ рекламы при старте), интервал между показами.

## VK-адаптер (src/platform/vk.ts) — готов, не сверен с докой рекламы
- Сборка: `npm run build:vk` (режим `vk`, библиотека `@vkontakte/vk-bridge` подгружается отдельным чанком только здесь). Архив: `npm run pack:vk` — **не пройдёт, пока в `src/legal/owner.ts` остаются «ПОДСТАВИТЬ»**, и падает, если в сборке встречаются «Яндекс/Yandex/YaGames/sdk.js» (VK 4.1.8/4.2.6).
- `init()`: `VKWebAppInit` первым вызовом; язык из `vk_language` (по умолчанию ru, VK 3.1); облачное хранилище `VKWebAppStorageGet/Set` с нарезкой на куски по 3500 символов (лимит значения 4096); пауза по `VKWebAppViewHide/ViewRestore`.
- Реклама: `VKWebAppShowNativeAds` с `ad_format` `interstitial` / `reward`; «нет рекламы» (код 20) и любая ошибка = «не показана»; межстраничная не чаще 1 раза в 30 с. **Названия методов и параметров взяты по памяти — раздел «Реклама в играх» и список событий Bridge нужно сверить.**
- Соглашение (VK 1.1.4): при первом запуске окно с краткими текстами и кнопкой «Читать полностью»; закрывается только «Принимаю условия» (Escape не закрывает). Принятие хранится в облаке игрока (`five.agreed`). Тексты — `src/legal/texts.ts` (сгенерированы из `docs/LEGAL_DRAFTS_GPT.md`, платформа указана только VK). **Черновик: до публикации показать юристу.**
- Ограничение: если Bridge не отвечает, игра стартует через 6 с без него (`main.ts`).
- Не проверено в настоящем VK: запуск внутри мини-приложения, реальные ответы рекламы, модерация.
