import { describe, expect, it } from 'vitest';
import { DefaultPlatform, LocalStorageAdapter, MemoryStorage, detectLang } from '../src/platform';

describe('detectLang', () => {
  it('русский и языки СНГ → ru', () => {
    for (const l of ['ru', 'ru-RU', 'kk-KZ', 'be', 'uk-UA', 'UZ']) expect(detectLang(l)).toBe('ru');
  });
  it('остальные и пустое → en', () => {
    for (const l of ['en-US', 'de', '', undefined, null]) expect(detectLang(l)).toBe('en');
  });
});

describe('MemoryStorage', () => {
  it('get/set/remove', () => {
    const s = new MemoryStorage({ a: '1' });
    expect(s.get('a')).toBe('1');
    s.set('b', '2');
    s.remove('a');
    expect(s.get('a')).toBeNull();
    expect(s.snapshot()).toEqual({ b: '2' });
  });
});

describe('LocalStorageAdapter', () => {
  it('работает без бэкенда (только память)', () => {
    const s = new LocalStorageAdapter(null);
    s.set('k', 'v');
    expect(s.get('k')).toBe('v');
    s.remove('k');
    expect(s.get('k')).toBeNull();
  });
  it('не падает, если localStorage бросает исключения', () => {
    const broken = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
      removeItem() { throw new Error('denied'); },
    } as unknown as Storage;
    const s = new LocalStorageAdapter(broken);
    s.set('k', 'v');
    expect(s.get('k')).toBe('v');
    expect(() => s.remove('k')).not.toThrow();
  });
});

describe('DefaultPlatform', () => {
  it('без рекламы, язык по navLang', async () => {
    const p = new DefaultPlatform({ storage: new MemoryStorage(), navLang: 'ru-RU' });
    await p.init();
    expect(p.id).toBe('web');
    expect(p.language()).toBe('ru');
    expect(p.ads.rewardedAvailable()).toBe(false);
    expect(await p.ads.showInterstitial()).toBe(false);
    expect(await p.ads.showRewarded()).toBe(false);
  });
  it('lifecycle.onPause отписывается', () => {
    const p = new DefaultPlatform({ storage: new MemoryStorage(), navLang: 'en' });
    const calls: boolean[] = [];
    const off = p.lifecycle.onPause((x) => calls.push(x));
    off();
    expect(calls).toEqual([]);
    expect(() => { p.lifecycle.ready(); p.lifecycle.gameplayStart(); p.lifecycle.gameplayStop(); }).not.toThrow();
  });
});
