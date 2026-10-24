import { describe, expect, it, vi } from 'vitest';
import { YandexPlatform, type YandexAdCallbacks, type YandexPlayer, type YandexSdk } from '../src/platform/yandex';

function makeSdk(opts: { lang?: string; data?: Record<string, unknown>; adMode?: 'ok' | 'error' | 'throw' } = {}) {
  const calls: string[] = [];
  const handlers: Record<string, () => void> = {};
  const setData = vi.fn(async () => undefined);
  const player: YandexPlayer = { getData: async () => opts.data ?? {}, setData };
  const run = (name: string, extra?: (cb: YandexAdCallbacks) => void) => ({ callbacks }: { callbacks: YandexAdCallbacks }) => {
    calls.push(name);
    if (opts.adMode === 'throw') throw new Error('x');
    callbacks.onOpen?.();
    if (opts.adMode === 'error') { callbacks.onError?.('e'); return; }
    extra?.(callbacks);
    callbacks.onClose?.(true);
  };
  const sdk: YandexSdk = {
    environment: { i18n: { lang: opts.lang ?? 'ru' } },
    features: {
      LoadingAPI: { ready: () => calls.push('ready') },
      GameplayAPI: { start: () => calls.push('start'), stop: () => calls.push('stop') },
    },
    adv: {
      showFullscreenAdv: run('fullscreen'),
      showRewardedVideo: run('rewarded', (cb) => cb.onRewarded?.()),
    },
    getPlayer: async () => player,
    on: (e, cb) => { handlers[e] = cb; },
  };
  return { sdk, calls, handlers, setData };
}

async function init(opts?: Parameters<typeof makeSdk>[0]) {
  const m = makeSdk(opts);
  const p = new YandexPlatform(() => ({ init: async () => m.sdk }));
  await p.init();
  return { p, ...m };
}

describe('YandexPlatform', () => {
  it('язык и данные игрока', async () => {
    const { p } = await init({ lang: 'tr', data: { five: { 'five.mode': 'local' } } });
    expect(p.language()).toBe('en');
    expect(p.storage.get('five.mode')).toBe('local');
  });
  it('init бросает без YaGames', async () => {
    await expect(new YandexPlatform(() => undefined).init()).rejects.toThrow();
  });
  it('сохранение уходит в setData с задержкой, одним вызовом', async () => {
    vi.useFakeTimers();
    const { p, setData } = await init();
    p.storage.set('a', '1');
    p.storage.set('b', '2');
    expect(setData).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(setData).toHaveBeenCalledTimes(1);
    expect(setData).toHaveBeenCalledWith({ five: { a: '1', b: '2' } }, false);
    vi.useRealTimers();
  });
  it('lifecycle: ready, start/stop без дублей', async () => {
    const { p, calls } = await init();
    p.lifecycle.ready();
    p.lifecycle.gameplayStart();
    p.lifecycle.gameplayStart();
    p.lifecycle.gameplayStop();
    p.lifecycle.gameplayStop();
    expect(calls).toEqual(['ready', 'start', 'stop']);
  });
  it('пауза платформы доходит до подписчиков', async () => {
    const { p, handlers } = await init();
    const seen: boolean[] = [];
    p.lifecycle.onPause((x) => seen.push(x));
    handlers['game_api_pause']?.();
    handlers['game_api_resume']?.();
    expect(seen).toEqual([true, false]);
  });
  it('реклама: показана / награда / ошибка', async () => {
    const ok = await init();
    expect(await ok.p.ads.showInterstitial()).toBe(true);
    expect(await ok.p.ads.showRewarded()).toBe(true);
    const bad = await init({ adMode: 'error' });
    expect(await bad.p.ads.showInterstitial()).toBe(false);
    expect(await bad.p.ads.showRewarded()).toBe(false);
    const thrown = await init({ adMode: 'throw' });
    expect(await thrown.p.ads.showRewarded()).toBe(false);
  });
  it('во время рекламы звук ставится на паузу и снимается', async () => {
    const { p } = await init();
    const seen: boolean[] = [];
    p.lifecycle.onPause((x) => seen.push(x));
    await p.ads.showInterstitial();
    expect(seen).toEqual([true, false]);
  });
});
