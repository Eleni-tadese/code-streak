import { describe, expect, it } from 'vitest';
import { isLocal } from './index';
import { readUserInput, validUsername } from './users';

describe('readUserInput', () => {
  it('accepts a full user and tidies the leave-out list', () => {
    const result = readUserInput({
      leetcode: ' Eleni-tadese ',
      codeforces: 'elenitadese',
      github: 'Eleni-tadese',
      lcGoal: 2,
      cfGoal: 2,
      ghGoal: 1,
      ghExclude: ' A2SV_Solved_Questions ,, notes ',
      timeZone: 'Africa/Addis_Ababa',
    });
    expect(result).toEqual({
      input: {
        leetcode: 'Eleni-tadese',
        codeforces: 'elenitadese',
        github: 'Eleni-tadese',
        lcGoal: 2,
        cfGoal: 2,
        ghGoal: 1,
        ghExclude: 'A2SV_Solved_Questions, notes',
        timeZone: 'Africa/Addis_Ababa',
        restDays: [],
      },
    });
  });

  it('accepts rest days as up to six different weekdays', () => {
    const base = { leetcode: 'a' };
    expect(readUserInput({ ...base, restDays: [5, 0] })).toMatchObject({ input: { restDays: [0, 5] } });
    for (const bad of [[7], [1, 1], [0, 1, 2, 3, 4, 5, 6], ['1'], 'sunday']) {
      expect(readUserInput({ ...base, restDays: bad })).toHaveProperty('problems');
    }
  });

  it('fills in default goals and empty usernames', () => {
    const result = readUserInput({ github: 'me' });
    expect(result).toMatchObject({
      input: { leetcode: '', lcGoal: 2, cfGoal: 1, ghGoal: 1, timeZone: 'UTC' },
    });
  });

  it('lists every problem instead of guessing', () => {
    const result = readUserInput({ leetcode: 'a b', cfGoal: 0, ghGoal: 2.5, github: 7, timeZone: 'Mars/Base' });
    expect(result).toEqual({
      problems: [
        'leetcode can only have letters, digits, dots, dashes and underscores',
        'github must be text',
        'cfGoal must be a whole number from 1 to 20',
        'ghGoal must be a whole number from 1 to 20',
        'timeZone must be a time zone name, for example Africa/Addis_Ababa',
      ],
    });
  });

  it('needs at least one username and a JSON object', () => {
    expect(readUserInput({})).toEqual({ problems: ['Give at least one username'] });
    expect(readUserInput([])).toEqual({ problems: ['The body must be a JSON object'] });
    expect(readUserInput(undefined)).toEqual({ problems: ['The body must be a JSON object'] });
  });
});

describe('small rules', () => {
  it('accepts only username characters', () => {
    expect(validUsername('a.b_c-d')).toBe(true);
    expect(validUsername("x' OR 1=1")).toBe(false);
    expect(validUsername('a'.repeat(41))).toBe(false);
  });

  it('opens the users endpoints only on this computer', () => {
    expect(isLocal(new URL('http://localhost:8787/users'))).toBe(true);
    expect(isLocal(new URL('http://127.0.0.1:8787/users'))).toBe(true);
    expect(isLocal(new URL('https://code-streak-server.example.workers.dev/users'))).toBe(false);
  });
});
