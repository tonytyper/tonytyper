// Draws the charts in the README from live GitHub data, each in a dark and a light version.
// .github/workflows/stats.yml runs it every day. To run it by hand:
//   GITHUB_TOKEN=$(gh auth token) node scripts/stats.mjs tonytyper
// STATS_TOKEN is my own read-only token. With it, my private repos count toward the code totals.
// This repo's logs are public, so nothing here may print a private repo's name.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cityCard, contributionsCard, languagesCard } from './cards.mjs';
import { themes } from './draw.mjs';

const login = process.argv[2] ?? process.env.GITHUB_REPOSITORY_OWNER;
const out = new URL('../stats/', import.meta.url);

const myToken = process.env.STATS_TOKEN || process.env.GITHUB_TOKEN;

async function ask(query, variables, token = process.env.GITHUB_TOKEN) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'user-agent': login },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401) throw new Error('GitHub rejected the token. If STATS_TOKEN has expired, make a new one.');
  const { data, errors } = await res.json();
  if (!data || errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(errors)}`);
  return data;
}

const profileQuery = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes { ... on Repository { languages(first: 20) { edges { size node { name } } } } }
    }
  }
}`;

const reposQuery = `query ($login: String!) {
  user(login: $login) {
    id
    contributionsCollection {
      startedAt
      commitContributionsByRepository(maxRepositories: 100) { repository { nameWithOwner isPrivate } }
    }
  }
}`;

const commitsQuery = `query ($owner: String!, $name: String!, $author: ID!, $since: GitTimestamp!, $after: String) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef {
      target {
        ... on Commit {
          history(first: 100, after: $after, since: $since, author: { id: $author }) {
            nodes { oid }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }
  }
}`;

/** Totals and streaks from the contribution calendar. A quiet today doesn't end the streak yet. */
function contributions({ totalContributions, weeks }) {
  const byWeek = weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })));
  const days = byWeek.flat();
  let run = 0;
  let longest = 0;
  for (const d of days) {
    run = d.count ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  const past = days.at(-1).count ? days : days.slice(0, -1);
  for (const d of past.toReversed()) {
    if (!d.count) break;
    current++;
  }
  return { total: totalContributions, weeks: byWeek, current, longest, active: days.filter((d) => d.count).length };
}

// Websites I built or help build that are live now. Add new ones here.
const sites = ['gagamba.co', 'ocharsoap.co', 'asaofunlv.com', 'tonytonoyan.com'];

// Lockfiles, data, docs and images aren't code, so only these kinds of file count.
const code = /\.(tsx?|mts|jsx?|mjs|cjs|py|css|scss|html|glsl|frag|vert|sql|sh|c|h|cpp|hpp|java|asm)$/;
const notMine = /(^|\/)(node_modules|vendor|dist|build)\//;

/** Runs git without showing its messages. For a private repo, my token goes in the environment, never in a command. */
function git(args, { input, isPrivate = false } = {}) {
  const login = Buffer.from(`x-access-token:${process.env.STATS_TOKEN}`).toString('base64');
  const auth = isPrivate && {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${login}`,
  };
  const env = { ...process.env, ...auth, GIT_TERMINAL_PROMPT: '0' };
  return execFileSync('git', args, { input, env, encoding: 'utf8', maxBuffer: 1e9, stdio: 'pipe' });
}

/** The ids of my commits in one repo. GitHub knows which are mine, whichever email they were made with. */
async function myCommits({ nameWithOwner, isPrivate }, author, since) {
  const [owner, name] = nameWithOwner.split('/');
  const token = isPrivate ? myToken : undefined;
  const mine = [];
  for (let after = null, more = true; more; ) {
    const data = await ask(commitsQuery, { owner, name, author, since, after }, token);
    const history = data.repository?.defaultBranchRef?.target?.history;
    mine.push(...(history?.nodes ?? []).map((c) => c.oid));
    more = history?.pageInfo.hasNextPage ?? false;
    after = history?.pageInfo.endCursor;
  }
  return mine;
}

/** My commits this past year in every repo, and the lines of code they added. */
async function codeWritten() {
  const { user } = await ask(reposQuery, { login }, myToken);
  const { startedAt, commitContributionsByRepository } = user.contributionsCollection;
  const repos = commitContributionsByRepository.map((c) => c.repository);
  const commits = new Set();
  let lines = 0;
  let skipped = 0;
  const folder = await mkdtemp(join(tmpdir(), 'stats-'));

  for (const [i, repo] of repos.entries()) {
    const { nameWithOwner, isPrivate } = repo;
    let mine;
    let changes = '';
    try {
      mine = (await myCommits(repo, user.id, startedAt)).filter((oid) => !commits.has(oid));
      if (!mine.length) continue;
      // Git knows what each one changed. Its output is "added, removed, path". Moved files count as 0,
      // and merges are skipped because they bring in other people's lines.
      const copy = join(folder, String(i));
      git(['clone', '--quiet', '--bare', '--single-branch', `https://github.com/${nameWithOwner}.git`, copy], { isPrivate });
      changes = git(['-C', copy, 'show', '--numstat', '--find-renames', '--diff-merges=off', '--format=', '--stdin'], { input: mine.join('\n') });
    } catch (error) {
      if (!isPrivate) throw error;
      skipped++;
      continue;
    }
    mine.forEach((oid) => commits.add(oid));
    for (const change of changes.split('\n')) {
      const [added, removed, path = ''] = change.split('\t');
      const file = path.replace(/\{.*? => (.*?)\}/, '$1').replace(/^.* => /, '').replace('//', '/');
      if (added === '-' || Number(added) + Number(removed) === 0 || !code.test(file) || notMine.test(file)) continue;
      lines += Number(added);
    }
  }
  const hidden = repos.filter((r) => r.isPrivate).length;
  console.log(`Counted ${repos.length - hidden} public and ${hidden - skipped} private repos.`);
  if (skipped) console.log(`Skipped ${skipped} private because STATS_TOKEN can't read them.`);
  return { lines, commits: commits.size };
}

/** Share of code by language across the pinned repos, largest first, leaving out anything under 1%. */
function languageShares(repos) {
  const bytes = {};
  for (const { size, node } of repos.flatMap((r) => r?.languages?.edges ?? [])) {
    const name = node.name === 'PLpgSQL' ? 'SQL' : node.name;
    bytes[name] = (bytes[name] ?? 0) + size;
  }
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  return Object.entries(bytes)
    .map(([name, size]) => ({ name, share: size / total }))
    .filter((l) => l.share >= 0.01)
    .sort((a, b) => b.share - a.share)
    .slice(0, 6);
}

const { user } = await ask(profileQuery, { login });
const year = contributions(user.contributionsCollection.contributionCalendar);
const numbers = { ...(await codeWritten()), sites: sites.length };
const langs = languageShares(user.pinnedItems.nodes);

await mkdir(out, { recursive: true });
for (const [name, theme] of Object.entries(themes)) {
  const save = (file, svg) => writeFile(new URL(`${file}-${name}.svg`, out), svg);
  await save('contributions', contributionsCard(year, theme));
  await save('skyline', cityCard(year, numbers, theme));
  if (langs.length) await save('languages', languagesCard(langs, theme));
}
