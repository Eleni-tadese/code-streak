/** A person's usernames and daily goals, as the server stores them. */
export interface User {
  id: string;
  leetcode: string;
  codeforces: string;
  github: string;
  lcGoal: number;
  cfGoal: number;
  ghGoal: number;
  /** Repos left out of the GitHub goal, comma separated. */
  ghExclude: string;
  createdAt: string;
  updatedAt: string;
}

export type UserInput = Pick<
  User,
  'leetcode' | 'codeforces' | 'github' | 'lcGoal' | 'cfGoal' | 'ghGoal' | 'ghExclude'
>;

/** Letters, digits, dot, dash and underscore: all the three sites allow. Same rule as the extension. */
export function validUsername(value: string): boolean {
  return /^[\w.-]{1,40}$/.test(value);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks a request body and returns clean values, or a list of problems.
 * Nothing is guessed: a wrong value is an error, not silently fixed.
 */
export function readUserInput(body: unknown): { input: UserInput } | { problems: string[] } {
  if (!isObject(body)) return { problems: ['The body must be a JSON object'] };
  const problems: string[] = [];

  const username = (key: 'leetcode' | 'codeforces' | 'github'): string => {
    const value = body[key] ?? '';
    if (typeof value !== 'string') {
      problems.push(`${key} must be text`);
      return '';
    }
    const trimmed = value.trim();
    if (trimmed && !validUsername(trimmed)) {
      problems.push(`${key} can only have letters, digits, dots, dashes and underscores`);
    }
    return trimmed;
  };

  const goal = (key: 'lcGoal' | 'cfGoal' | 'ghGoal', fallback: number): number => {
    const value = body[key] ?? fallback;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
      problems.push(`${key} must be a whole number from 1 to 20`);
      return fallback;
    }
    return value;
  };

  const input: UserInput = {
    leetcode: username('leetcode'),
    codeforces: username('codeforces'),
    github: username('github'),
    lcGoal: goal('lcGoal', 2),
    cfGoal: goal('cfGoal', 1),
    ghGoal: goal('ghGoal', 1),
    ghExclude: '',
  };

  const exclude = body.ghExclude ?? '';
  if (typeof exclude !== 'string' || exclude.length > 500) {
    problems.push('ghExclude must be text of at most 500 characters');
  } else {
    input.ghExclude = exclude
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
      .join(', ');
  }

  if (!input.leetcode && !input.codeforces && !input.github) {
    problems.push('Give at least one username');
  }
  return problems.length ? { problems } : { input };
}

interface UserRow {
  id: string;
  leetcode: string;
  codeforces: string;
  github: string;
  lc_goal: number;
  cf_goal: number;
  gh_goal: number;
  gh_exclude: string;
  created_at: string;
  updated_at: string;
}

function fromRow(row: UserRow): User {
  return {
    id: row.id,
    leetcode: row.leetcode,
    codeforces: row.codeforces,
    github: row.github,
    lcGoal: row.lc_goal,
    cfGoal: row.cf_goal,
    ghGoal: row.gh_goal,
    ghExclude: row.gh_exclude,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Every query uses bound parameters (?), never text pasted into SQL.

export async function listUsers(db: D1Database): Promise<User[]> {
  const { results } = await db.prepare('SELECT * FROM users ORDER BY created_at').all<UserRow>();
  return results.map(fromRow);
}

export async function getUser(db: D1Database, id: string): Promise<User | null> {
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
  return row ? fromRow(row) : null;
}

export async function createUser(db: D1Database, input: UserInput): Promise<User> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO users (id, leetcode, codeforces, github, lc_goal, cf_goal, gh_goal, gh_exclude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, input.leetcode, input.codeforces, input.github, input.lcGoal, input.cfGoal, input.ghGoal, input.ghExclude)
    .run();
  return (await getUser(db, id))!;
}

export async function updateUser(db: D1Database, id: string, input: UserInput): Promise<User | null> {
  const { meta } = await db
    .prepare(
      `UPDATE users SET leetcode = ?, codeforces = ?, github = ?, lc_goal = ?, cf_goal = ?,
         gh_goal = ?, gh_exclude = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
    )
    .bind(input.leetcode, input.codeforces, input.github, input.lcGoal, input.cfGoal, input.ghGoal, input.ghExclude, id)
    .run();
  return meta.changes ? getUser(db, id) : null;
}

/** Deletes a person and everything stored about them, in one step. */
export async function deleteUser(db: D1Database, id: string): Promise<boolean> {
  const { meta } = await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
  return meta.changes > 0;
}
