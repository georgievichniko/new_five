// src/platform/storage.ts
import type { KeyValueStorage } from './types';

/** Хранилище в памяти: запасной вариант и основа для тестов. */
export class MemoryStorage implements KeyValueStorage {
  private readonly data = new Map<string, string>();

  constructor(initial?: Record<string, string>) {
    if (initial) for (const [k, v] of Object.entries(initial)) this.data.set(k, v);
  }

  get(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  set(key: string, value: string): void {
    this.data.set(key, value);
  }

  remove(key: string): void {
    this.data.delete(key);
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.data);
  }
}

/**
 * localStorage, который не падает: в приватном режиме или во встроенном окне
 * доступ может бросать исключение — тогда значения живут только в памяти.
 */
export class LocalStorageAdapter implements KeyValueStorage {
  private readonly fallback = new MemoryStorage();

  constructor(private readonly backend: Storage | null = LocalStorageAdapter.detect()) {}

  private static detect(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  get(key: string): string | null {
    try {
      if (this.backend) return this.backend.getItem(key);
    } catch { /* ниже — запасное хранилище */ }
    return this.fallback.get(key);
  }

  set(key: string, value: string): void {
    this.fallback.set(key, value);
    try { this.backend?.setItem(key, value); } catch { /* ignore */ }
  }

  remove(key: string): void {
    this.fallback.remove(key);
    try { this.backend?.removeItem(key); } catch { /* ignore */ }
  }
}
