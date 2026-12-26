/**
 * Runs inside each app page before the page's own code. It gives the page one
 * small object, `codeStreak`, to ask the main part for things. The page gets
 * no other way into Electron or Node.
 */
import { contextBridge, ipcRenderer } from 'electron';

const CHANNELS = ['storage:get', 'storage:set', 'storage:remove', 'runtime:message', 'tabs:create', 'identity:auth', 'fetch'];

contextBridge.exposeInMainWorld('codeStreak', {
  invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    if (!CHANNELS.includes(channel)) return Promise.reject(new Error('Unknown request'));
    return ipcRenderer.invoke(channel, ...args);
  },
  /** Calls `listener` when stored data changes; returns a function that stops it. */
  onStorageChanged(listener: (changes: unknown) => void): () => void {
    const handler = (_event: unknown, changes: unknown) => listener(changes);
    ipcRenderer.on('storage:changed', handler);
    return () => ipcRenderer.removeListener('storage:changed', handler);
  },
});

// The small windows (tray popup, reminder) are made as tall as their content.
if (/^\/(popup|reminder)\.html$/.test(location.pathname)) {
  window.addEventListener('DOMContentLoaded', () => {
    const report = () => {
      const style = getComputedStyle(document.body);
      const margins = parseFloat(style.marginTop) + parseFloat(style.marginBottom);
      ipcRenderer.send('fit-height', Math.ceil(document.body.offsetHeight + margins));
    };
    new ResizeObserver(report).observe(document.body);
    report();
  });
}
