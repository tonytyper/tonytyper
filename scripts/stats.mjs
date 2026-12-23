// Draws the charts in the README from live GitHub data, each in a dark and a light version.
// .github/workflows/stats.yml runs it every day. To run it by hand:
//   GITHUB_TOKEN=$(gh auth token) node scripts/stats.mjs tonytyper
import { mkdir, writeFile } from 'node:fs/promises';
import { clockCard, contributionsCard, languagesCard, skylineCard } from './cards.mjs';
import { themes } from './draw.mjs';

const login = process.argv[2] ?? process.env.GITHUB_REPOSITORY_OWNER;
const out = new URL('../stats/', import.meta.url);

async function load() {
  const query = `query ($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      }
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            languages(first: 20) { edges { size node { name } } }
            defaultBranchRef { target { ... on Commit { history(first: 100) { nodes { author { date user { login } } } } } } }
          }
        }
      }
    }
  }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': login },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const { data, errors } = await res.json();
  if (!data?.user) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(errors)}`);
  return data.user;
}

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

/** Commits by hour and weekday. Git saves each commit's local time, so the text of the date is enough. */
function commitTimes(repos) {
  const hours = Array(24).fill(0);
  const weekdays = Array(7).fill(0); // starting with Sunday
  for (const { author } of repos.flatMap((r) => r?.defaultBranchRef?.target?.history?.nodes ?? [])) {
    if (author?.user?.login !== login) continue;
    hours[Number(author.date.slice(11, 13))]++;
    weekdays[new Date(author.date.slice(0, 10)).getUTCDay()]++;
  }
  return { hours, weekdays };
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

const user = await load();
const year = contributions(user.contributionsCollection.contributionCalendar);
const times = commitTimes(user.pinnedItems.nodes);
const langs = languageShares(user.pinnedItems.nodes);

await mkdir(out, { recursive: true });
for (const [name, theme] of Object.entries(themes)) {
  const save = (file, svg) => writeFile(new URL(`${file}-${name}.svg`, out), svg);
  await save('contributions', contributionsCard(year, theme));
  await save('skyline', skylineCard(year, theme));
  if (times.hours.some(Boolean)) await save('clock', clockCard(times, theme));
  if (langs.length) await save('languages', languagesCard(langs, theme));
}
