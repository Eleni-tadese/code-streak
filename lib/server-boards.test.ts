import { describe, expect, it } from 'vitest';
import { showCode } from './server-boards';

describe('showCode', () => {
  it('splits a 10-letter invite code in two halves', () => {
    expect(showCode('QWERTYPK23')).toBe('QWERT-YPK23');
  });

  it('leaves any other length as it is', () => {
    expect(showCode('ABC')).toBe('ABC');
    expect(showCode('')).toBe('');
  });
});
