import { describe, expect, it, vi } from 'vitest';
import { VkPlatform, type VkBridge } from '../src/platform/vk';
import { agreementDocs } from '../src/legal';

function makeBridge(opts: { store?: Record<string, string>; ad?: 'ok' | 'fail' | 'noads'; preload?: 'ok' | 'none' } = {}) {
  const store = { ...(opts.store ?? {}) };
  const sent: string[] = [];
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let listener: ((e: { detail?: { type?: string } }) => void) | null = null;
  const bridge: VkBridge = {
    async send(method, params = {}) {
      sent.push(method);
      if (method === 'VKWebAppStorageGet') {
        const keys = params.keys as string[];
        return { keys: keys.map((key) => ({ key, value: store[key] ?? '' })).filter((k) => k.value !== '') };
      }
      if (method === 'VKWebAppStorageSet') {
        const key = params.key as string;
        // Как настоящий VK: пустое значение удаляет переменную.
        if (params.value === '') delete store[key];
        else store[key] = params.value as string;
        return { result: true };
      }
      if (method === 'VKWebAppCheckNativeAds' || method === 'VKWebAppShowNativeAds') {
        calls.push({ method, params: { ...params } });
      }
      if (method === 'VKWebAppCheckNativeAds') return { result: opts.preload !== 'none' };
      if (method === 'VKWebAppShowNativeAds') {
        if (opts.ad === 'noads') throw { error_type: 'client_error', error_data: { error_code: 20 } };
        if (opts.ad === 'fail') return { result: false };
        return { result: true };
      }
      return { result: true };
    },
    subscribe(cb) { listener = cb; },
  };
  return { bridge, store, sent, calls, fire: (type: string) => listener?.({ detail: { type } }) };
}

async function init(opts?: Parameters<typeof makeBridge>[0], now?: () => number) {
  const m = makeBridge(opts);
  const p = new VkPlatform(async () => m.bridge, now);
  await p.init();
  return { p, ...m };
}

/** Дать разрешиться промисам предзагрузки без таймеров. */
const tick = () => new Promise<void>((r) => { setTimeout(r, 0); });

describe('VkPlatform', () => {
  it('VKWebAppInit вызывается первым; язык из параметра запуска vk_language', async () => {
    const { p, sent } = await init();
    expect(sent[0]).toBe('VKWebAppInit');
    expect(p.language()).toBe('ru'); // без window и без параметра

    vi.stubGlobal('window', { location: { search: '?vk_language=en' } });
    try {
      expect((await init()).p.language()).toBe('en');
      vi.stubGlobal('window', { location: { search: '?vk_language=kk' } });
      expect((await init()).p.language()).toBe('ru');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('хранилище: длинное значение режется на куски, имена ключей допустимы, сборка обратно', async () => {
    vi.useFakeTimers();
    const a = await init();
    const long = 'x'.repeat(9000);
    a.p.storage.set('five.save', long);
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    await tick();
    expect(Object.values(a.store).every((v) => v.length <= 4096)).toBe(true);
    // VK Storage: только [a-zA-Z_\-0-9]
    expect(Object.keys(a.store).every((k) => /^[a-zA-Z0-9_-]+$/.test(k))).toBe(true);
    const b = await init({ store: a.store });
    expect(b.p.storage.get('five.save')).toBe(long);
  });

  it('хранилище: удаление чистит чанки и индекс', async () => {
    vi.useFakeTimers();
    const a = await init();
    a.p.storage.set('five.save', 'x'.repeat(5000));
    vi.advanceTimersByTime(1000);
    a.p.storage.remove('five.save');
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    await tick();
    expect(Object.keys(a.store).filter((k) => k.startsWith('five_2esave_') && k !== 'five_2esave_n')).toEqual([]);
    const index = Object.entries(a.store).find(([k]) => k.startsWith('five_2eindex'))?.[1];
    expect(JSON.parse(index ?? '[]')).not.toContain('five.save');
    const b = await init({ store: a.store });
    expect(b.p.storage.get('five.save')).toBeNull();
  });

  it('хранилище: при сокращении значения лишние чанки удаляются', async () => {
    vi.useFakeTimers();
    const a = await init();
    a.p.storage.set('k', 'x'.repeat(8000));
    vi.advanceTimersByTime(1000);
    a.p.storage.set('k', 'x'.repeat(100));
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    await tick();
    expect(a.store['k_0']).toBe('x'.repeat(100));
    expect(a.store['k_n']).toBe('1');
    expect(a.store['k_1']).toBeUndefined();
    expect(a.store['k_2']).toBeUndefined();
  });

  it('соглашение: требуется, пока не принято; принятие переживает перезапуск', async () => {
    const a = await init();
    expect(a.p.requiresAgreement()).toBe(true);
    a.p.acceptAgreement();
    await tick();
    const b = await init({ store: a.store });
    expect(b.p.requiresAgreement()).toBe(false);
  });

  it('пауза по VKWebAppViewHide / ViewRestore; при скрытии хранилище сбрасывается', async () => {
    const { p, fire, store } = await init();
    const seen: boolean[] = [];
    p.lifecycle.onPause((x) => seen.push(x));
    p.storage.set('five.save', 'abc');
    fire('VKWebAppViewHide');
    expect(store['five_2esave_0']).toBe('abc'); // не потеряли несохранённое
    fire('VKWebAppViewRestore');
    expect(seen).toEqual([true, false]);
  });

  it('реклама: успех, отказ, «нет рекламы» не бросает', async () => {
    expect(await (await init({ ad: 'ok' })).p.ads.showRewarded()).toBe(true);
    expect(await (await init({ ad: 'fail' })).p.ads.showRewarded()).toBe(false);
    expect(await (await init({ ad: 'noads' })).p.ads.showInterstitial()).toBe(false);
  });

  it('reward: use_waterfall:false и в показе, и в предзагрузке; interstitial без него', async () => {
    const { p, calls } = await init({ ad: 'ok' });
    await p.ads.showRewarded();
    const shows = calls.filter((c) => c.method === 'VKWebAppShowNativeAds');
    expect(shows.find((c) => c.params.ad_format === 'reward')?.params.use_waterfall).toBe(false);
    expect(calls.filter((c) => c.method === 'VKWebAppCheckNativeAds').every((c) => c.params.use_waterfall === false)).toBe(true);
    await p.ads.showInterstitial();
    const inter = calls.filter((c) => c.method === 'VKWebAppShowNativeAds').find((c) => c.params.ad_format === 'interstitial');
    expect(inter?.params.use_waterfall).toBeUndefined();
  });

  it('rewardedAvailable зависит от предзагрузки VKWebAppCheckNativeAds', async () => {
    const ok = await init({ preload: 'ok' });
    await tick();
    expect(ok.p.ads.rewardedAvailable()).toBe(true);
    const none = await init({ preload: 'none' });
    await tick();
    expect(none.p.ads.rewardedAvailable()).toBe(false);
  });

  it('межстраничная реклама не чаще раза в 30 с', async () => {
    let t = 100_000;
    const { p } = await init({ ad: 'ok' }, () => t);
    expect(await p.ads.showInterstitial()).toBe(true);
    t += 10_000;
    expect(await p.ads.showInterstitial()).toBe(false);
    t += 25_000;
    expect(await p.ads.showInterstitial()).toBe(true);
  });
});

describe('юридические тексты для VK', () => {
  it('нет упоминаний других платформ, оба языка, два документа', () => {
    for (const lang of ['ru', 'en'] as const) {
      const docs = agreementDocs(lang);
      expect(docs).toHaveLength(2);
      const all = JSON.stringify(docs);
      expect(all).not.toMatch(/Яндекс|Yandex/i);
      expect(all).not.toMatch(/\{(DEV|RIGHTS|EMAIL|DATE)\}/);
    }
  });
});
