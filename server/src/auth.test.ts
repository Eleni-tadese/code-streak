import { describe, expect, it } from 'vitest';
import { randomToken, readGitHubAccount, returnWithToken, sha256, validReturnTo } from './auth';

describe('sign-in', () => {
  it('sends the phone back only to the app, or to Expo Go when allowed', () => {
    expect(validReturnTo('codestreak://auth', false)).toBe(true);
    expect(validReturnTo('exp://192.168.1.20:8081/--/auth', false)).toBe(false);
    expect(validReturnTo('exp://192.168.1.20:8081/--/auth', true)).toBe(true);
    expect(validReturnTo('https://evil.example/steal', true)).toBe(false);
    expect(validReturnTo('not a url', true)).toBe(false);
  });

  it('accepts the browser extension sign-in window, and nothing that only looks like it', () => {
    expect(validReturnTo('https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/', false)).toBe(true);
    expect(validReturnTo('https://0123456789abcdef0123456789abcdef01234567.extensions.allizom.org/', false)).toBe(true);
    expect(validReturnTo('https://evil.example/abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/', false)).toBe(false);
    expect(validReturnTo('https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org.evil.example/', false)).toBe(false);
    expect(validReturnTo('http://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/', false)).toBe(false);
    expect(validReturnTo('https://xyz.chromiumapp.org/', false)).toBe(false);
  });

  it('makes long random tokens and one-way hashes', async () => {
    const a = randomToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(randomToken()).not.toBe(a);
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('puts the token in the fragment', () => {
    expect(returnWithToken('codestreak://auth', 'x-y_z')).toBe('codestreak://auth#token=x-y_z');
  });

  it('reads the GitHub account and keeps no access token', async () => {
    const calls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('access_token')) return Response.json({ access_token: 'gho_secret' });
      return Response.json({ id: 42, login: 'Eleni-tadese', email: 'never-read@example.com' });
    }) as typeof fetch;
    expect(await readGitHubAccount('code', 'id', 'secret', 'http://x/cb', fake)).toEqual({ id: 42, login: 'Eleni-tadese' });
    expect(calls).toEqual(['https://github.com/login/oauth/access_token', 'https://api.github.com/user']);
  });

  it('fails clearly when GitHub refuses the code', async () => {
    const fake = (async () => Response.json({ error: 'bad_verification_code' })) as unknown as typeof fetch;
    await expect(readGitHubAccount('old', 'id', 'secret', 'http://x/cb', fake)).rejects.toThrow('bad_verification_code');
  });
});
