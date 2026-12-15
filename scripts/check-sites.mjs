// Checks that LeetCode, Codeforces and GitHub still answer in the form Code
// Streak expects. Run it when a card shows an error, or before a release:
//
//   npm run check:sites -- <leetcode-username> <codeforces-handle> <github-username>
//
// It only reads public pages, exactly as the extension does.
import { parseGitHubCalendar, parseGitHubWork } from '../lib/parse.ts';

const [leetcode, codeforces, github] = process.argv.slice(2);
if (!leetcode || !codeforces || !github) {
  console.error('Usage: npm run check:sites -- <leetcode-username> <codeforces-handle> <github-username>');
  process.exit(2);
}

let failed = false;

async function check(name, run) {
  try {
    console.log(`PASS  ${name}: ${await run()}`);
  } catch (error) {
    failed = true;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

await check('LeetCode', async () => {
  const year = new Date().getFullYear();
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query($u:String!,$y:Int){
        recentAcSubmissionList(username:$u,limit:20){title titleSlug timestamp}
        matchedUser(username:$u){userCalendar(year:$y){submissionCalendar}}
      }`,
      variables: { u: leetcode, y: year },
    }),
  });
  const data = (await response.json())?.data;
  const list = data?.recentAcSubmissionList;
  const calendar = data?.matchedUser?.userCalendar?.submissionCalendar;
  if (!Array.isArray(list)) throw new Error('recent accepted list is missing');
  if (typeof calendar !== 'string') throw new Error('submission calendar is missing');
  if (list[0] && !(list[0].title && list[0].titleSlug && list[0].timestamp)) {
    throw new Error('an accepted submission is missing its title, slug or time');
  }
  return `${list.length} recent accepted, ${Object.keys(JSON.parse(calendar)).length} active days this year`;
});

await check('Codeforces', async () => {
  const response = await fetch(
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(codeforces)}&from=1&count=20`,
  );
  const json = await response.json();
  if (json.status !== 'OK') throw new Error(json.comment ?? `answered ${response.status}`);
  const first = json.result[0];
  if (first && !(first.problem?.contestId && first.problem?.index && first.creationTimeSeconds)) {
    throw new Error('a submission is missing its problem or time');
  }
  return `${json.result.length} recent submissions`;
});

await check('GitHub calendar', async () => {
  const response = await fetch(`https://github.com/users/${encodeURIComponent(github)}/contributions`);
  if (!response.ok) throw new Error(`answered ${response.status}`);
  const calendar = parseGitHubCalendar(await response.text());
  const total = Object.values(calendar).reduce((sum, count) => sum + count, 0);
  return `${Object.keys(calendar).length} days, ${total} contributions`;
});

await check('GitHub commits today', async () => {
  // The local day, as the extension uses. toISOString() would give the UTC day, which differs near midnight.
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const response = await fetch(
    `https://github.com/${encodeURIComponent(github)}?tab=overview&from=${today}&to=${today}`,
    { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
  );
  if (!response.ok) throw new Error(`answered ${response.status}`);
  const repos = parseGitHubWork(await response.text(), '');
  return repos.length ? repos.map((repo) => `${repo.repo} ${repo.count}`).join(', ') : 'no commits today';
});

process.exit(failed ? 1 : 0);
