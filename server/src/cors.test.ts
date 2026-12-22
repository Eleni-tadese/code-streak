import { describe, expect, it } from 'vitest';
import { preflight, withCors } from './index';

const ask = (origin?: string) => new Request('https://example.com/me', { headers: origin ? { Origin: origin } : {} });
const allowed = (response: Response) => response.headers.get('Access-Control-Allow-Origin');
const EXTENSION = `chrome-extension://${'a'.repeat(32)}`;

describe('requests from other origins', () => {
  it('lets browser extensions read answers, keeping status and headers', () => {
    const answer = withCors(ask(EXTENSION), new Response('{}', { status: 429, headers: { 'Retry-After': '9' } }));
    expect(allowed(answer)).toBe(EXTENSION);
    expect(answer.status).toBe(429);
    expect(answer.headers.get('Retry-After')).toBe('9');
    expect(allowed(withCors(ask('moz-extension://1b2c-3d'), new Response()))).toBe('moz-extension://1b2c-3d');
    expect(answer.headers.get('Access-Control-Allow-Credentials')).toBeNull();
  });

  it('does not let websites in', () => {
    for (const origin of ['https://evil.example', 'null', `https://chrome-extension.evil.example`, `${EXTENSION}.evil.example`, undefined]) {
      expect(allowed(withCors(ask(origin), new Response()))).toBeNull();
      expect(preflight(ask(origin)).headers.get('Access-Control-Allow-Headers')).toBeNull();
    }
  });

  it('allows the session header in the question before a request', () => {
    expect(preflight(ask(EXTENSION)).headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });
});
