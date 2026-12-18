import { describe, expect, it } from 'vitest';
import { isPrivateNetwork, phoneAllowed } from './index';

const TOKEN = 'a-long-development-token-123456';
const ask = (url: string, method: string, token?: string) =>
  new Request(url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe('phone access during development', () => {
  it('knows home network addresses', () => {
    expect(isPrivateNetwork(new URL('http://192.168.1.20:8787/'))).toBe(true);
    expect(isPrivateNetwork(new URL('http://10.0.0.5/'))).toBe(true);
    expect(isPrivateNetwork(new URL('http://172.20.1.1/'))).toBe(true);
    expect(isPrivateNetwork(new URL('http://8.8.8.8/'))).toBe(false);
    expect(isPrivateNetwork(new URL('https://code-streak.example.workers.dev/'))).toBe(false);
  });

  it('lets the phone read and check a day with the right token only', () => {
    const view = 'http://192.168.1.20:8787/users/u1/view';
    expect(phoneAllowed(new URL(view), ask(view, 'GET', TOKEN), TOKEN, 'view')).toBe(true);
    expect(phoneAllowed(new URL(view), ask(view, 'GET', 'wrong-token-of-same-length-12'), TOKEN, 'view')).toBe(false);
    expect(phoneAllowed(new URL(view), ask(view, 'GET'), TOKEN, 'view')).toBe(false);
    const check = 'http://192.168.1.20:8787/users/u1/check';
    expect(phoneAllowed(new URL(check), ask(check, 'POST', TOKEN), TOKEN, 'check')).toBe(true);
  });

  it('never allows anything else, a short token, or a public address', () => {
    const user = 'http://192.168.1.20:8787/users/u1';
    expect(phoneAllowed(new URL(user), ask(user, 'DELETE', TOKEN), TOKEN, undefined)).toBe(false);
    const view = 'http://192.168.1.20:8787/users/u1/view';
    expect(phoneAllowed(new URL(view), ask(view, 'GET', 'short'), 'short', 'view')).toBe(false);
    expect(phoneAllowed(new URL(view), ask(view, 'GET', TOKEN), undefined, 'view')).toBe(false);
    const pub = 'https://example.com/users/u1/view';
    expect(phoneAllowed(new URL(pub), ask(pub, 'GET', TOKEN), TOKEN, 'view')).toBe(false);
  });
});
