import { describe, expect, it, vi } from 'vitest';
import { VkPlatform, type VkBridge } from '../src/platform/vk';
import { agreementDocs } from '../src/legal';

function makeBridge(opts: { store?: Record<string, string>; lang?: string; ad?: 'ok' | 'fail' | 'noads' } = {}) {
  const store = { ...(opts.store ?? {}) };
  const sent: string[] = [];
  let listener: ((e: { detail?: { type?: string } }) => void) | null = null;
  const bridge: VkBridge = {
    async send(method, params = {}) {
      sent.push(method);
      if (method === 'VKWebAppGetLaunchParams') return { vk_language: opts.lang ?? 'ru' };
      if (method === 'VKWebAppStorageGet') {
        const keys = params.keys as string[];
        return { keys: keys.map((key) => ({ key, value: store[key] ?? '' })).filter((k) => k.value !== '') };
      }
      if (method === 'VKWebAppStorageSet') { store[params.key as string] = params.value as string; return { result: true }; }
      if (method === 'VKWebAppShowNativeAds') {
        if (opts.ad === 'noads') throw { error_type: 'client_error', error_data: { error_code: 20 } };
        if (opts.ad === 'fail') return { result: false };
        return { result: true };
      }
      return { result: true };
    },
    subscribe(cb) { listener = cb; },
  };
  return { bridge, store, sent, fire: (type: string) => listener?.({ detail: { type } }) };
}

async function init(opts?: Parameters<typeof makeBridge>[0], now?: () => number) {
  const m = makeBridge(opts);
  const p = new VkPlatform(async () => m.bridge, now);
  await p.init();
  return { p, ...m };
}

describe('VkPlatform', () => {
  it('VKWebAppInit вызывается первым, язык по vk_language', async () => {
    const { p, sent } = await init({ lang: 'en' });
    expect(sent[0]).toBe('VKWebAppInit');
    expect(p.language()).toBe('en');
    expect((await init({ lang: 'ru' })).p.language()).toBe('ru');
  });
  it('хранилище: длинное значение режется на куски и собирается обратно', async () => {
    vi.useFakeTimers();
    const a = await init();
    const long = 'x'.repeat(9000);
    a.p.storage.set('five.save', long);
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    await Promise.resolve();
    expect(Object.values(a.store).every((v) => v.length <= 4096)).toBe(true);
    const b = await init({ store: a.store });
    expect(b.p.storage.get('five.save')).toBe(long);
  });
  it('соглашение: требуется, пока не принято; принятие переживает перезапуск', async () => {
    const a = await init();
    expect(a.p.requiresAgreement()).toBe(true);
    a.p.acceptAgreement();
    await Promise.resolve();
    const b = await init({ store: a.store });
    expect(b.p.requiresAgreement()).toBe(false);
  });
  it('пауза по VKWebAppViewHide / ViewRestore', async () => {
    const { p, fire } = await init();
    const seen: boolean[] = [];
    p.lifecycle.onPause((x) => seen.push(x));
    fire('VKWebAppViewHide');
    fire('VKWebAppViewRestore');
    expect(seen).toEqual([true, false]);
  });
  it('реклама: успех, отказ, «нет рекламы» не бросает', async () => {
    expect(await (await init({ ad: 'ok' })).p.ads.showRewarded()).toBe(true);
    expect(await (await init({ ad: 'fail' })).p.ads.showRewarded()).toBe(false);
    expect(await (await init({ ad: 'noads' })).p.ads.showInterstitial()).toBe(false);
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
