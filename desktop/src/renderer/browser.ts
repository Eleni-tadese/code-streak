/**
 * The laptop app's stand-in for the browser's extension API, for the pages
 * (components/). Every call is passed to the main part through the small
 * `codeStreak` object from preload.ts. The build swaps 'wxt/browser' for this file.
 */
type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;

interface Bridge {
  invoke(channel: string, ...args: unknown[]): Promise<any>;
  onStorageChanged(listener: (changes: Changes) => void): () => void;
}

const bridge = (window as unknown as { codeStreak: Bridge }).codeStreak;
const ORIGIN = 'app://code-streak';

/** An event like browser.storage.onChanged, fed by the main part. */
function storageEvent(withArea: boolean) {
  const stops = new Map<(...args: any[]) => void, () => void>();
  return {
    addListener(listener: (...args: any[]) => void) {
      if (stops.has(listener)) return;
      stops.set(listener, bridge.onStorageChanged((changes) => (withArea ? listener(changes, 'local') : listener(changes))));
    },
    removeListener(listener: (...args: any[]) => void) {
      stops.get(listener)?.();
      stops.delete(listener);
    },
    hasListener: (listener: (...args: any[]) => void) => stops.has(listener),
  };
}

// A page cannot read another site's answer (the server allows only the browser
// extension's pages), so requests to the web are made by the main part, which
// allows only the Code Streak server the user signed in to.
const pageFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
  if (url.origin === location.origin) return pageFetch(input, init);
  let answer: { status: number; statusText: string; headers: [string, string][]; body: Uint8Array };
  try {
    answer = await bridge.invoke('fetch', {
      url: url.href,
      method: init?.method,
      headers: Object.fromEntries(new Headers(init?.headers)),
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
  } catch {
    throw new TypeError('Failed to fetch');
  }
  const empty = [101, 204, 205, 304].includes(answer.status);
  return new Response(empty ? null : (answer.body as BodyInit), {
    status: answer.status,
    statusText: answer.statusText,
    headers: answer.headers,
  });
};

export const browser = {
  runtime: {
    sendMessage: (message: unknown) => bridge.invoke('runtime:message', message),
    getURL: (path: string) => new URL(path, `${ORIGIN}/`).href,
  },
  storage: {
    onChanged: storageEvent(true),
    local: {
      get: (keys?: unknown): Promise<Record<string, any>> => bridge.invoke('storage:get', keys),
      set: (items: Record<string, unknown>): Promise<void> => bridge.invoke('storage:set', items),
      remove: (keys: string | string[]): Promise<void> => bridge.invoke('storage:remove', keys),
      onChanged: storageEvent(false),
    },
  },
  tabs: {
    create: ({ url }: { url: string }): Promise<void> => bridge.invoke('tabs:create', url),
  },
  // Nothing to ask: the laptop app has no optional permissions.
  permissions: {
    request: () => Promise.resolve(true),
    remove: () => Promise.resolve(true),
  },
  identity: {
    /** The address the phone app also uses; the sign-in window is closed when the server sends it there. */
    getRedirectURL: () => 'codestreak://auth',
    launchWebAuthFlow: ({ url }: { url: string }): Promise<string> => bridge.invoke('identity:auth', url),
  },
};
