/**
 * What the extension keeps in browser.storage.local, kept here in one JSON
 * file in the app's data folder. Same keys, same values, so a backup made in
 * the extension restores here and the other way round.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type Keys = string | string[] | Record<string, unknown> | null | undefined;

const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

export class Store {
  private data: Record<string, unknown> = {};
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<(changes: Changes) => void>();
  /** True when there was no file yet: the app runs for the first time. */
  readonly fresh: boolean;

  constructor(private readonly file: string) {
    this.fresh = !existsSync(file);
    if (this.fresh) return;
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) this.data = parsed as Record<string, unknown>;
    } catch {
      // Unreadable: keep it aside for the user instead of overwriting it.
      renameSync(file, `${file}.unreadable-${Date.now()}`);
    }
  }

  get(keys?: Keys): Record<string, unknown> {
    if (keys == null) return copy(this.data);
    const defaults = typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
    const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    const found: Record<string, unknown> = {};
    for (const name of names) {
      const value = name in this.data ? this.data[name] : defaults[name];
      if (value !== undefined) found[name] = copy(value);
    }
    return found;
  }

  set(items: Record<string, unknown>): void {
    const changes: Changes = {};
    for (const [name, raw] of Object.entries(items ?? {})) {
      if (raw === undefined) continue;
      const value = copy(raw);
      const before = this.data[name];
      if (JSON.stringify(before) === JSON.stringify(value)) continue;
      this.data[name] = value;
      changes[name] = before === undefined ? { newValue: copy(value) } : { oldValue: before, newValue: copy(value) };
    }
    this.changed(changes);
  }

  remove(keys: string | string[]): void {
    const changes: Changes = {};
    for (const name of typeof keys === 'string' ? [keys] : keys) {
      if (!(name in this.data)) continue;
      changes[name] = { oldValue: this.data[name] };
      delete this.data[name];
    }
    this.changed(changes);
  }

  onChanged(listener: (changes: Changes) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Writes what is waiting, for example before the app quits. */
  flush(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    // Written beside the file first, then swapped in, so a crash never leaves half a file.
    mkdirSync(dirname(this.file), { recursive: true });
    const draft = `${this.file}.new`;
    writeFileSync(draft, JSON.stringify(this.data));
    renameSync(draft, this.file);
  }

  private changed(changes: Changes): void {
    if (!Object.keys(changes).length) return;
    this.timer ??= setTimeout(() => {
      try {
        this.flush();
      } catch (error) {
        console.warn('Could not save', error);
      }
    }, 250);
    for (const listener of [...this.listeners]) {
      try {
        listener(changes);
      } catch (error) {
        console.warn('A storage listener failed', error);
      }
    }
  }
}
