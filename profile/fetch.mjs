// Reads public GitHub data for the configured user and saves it to profile/data/github.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', root), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set: skipping fetch. render.mjs will use sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

// shortcut: reads the first 100 public repos only, paginate if the account grows past that.
const { user } = await gql(`query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
      totalCount
      nodes { isFork stargazerCount languages(first: 20) { edges { size node { name } } } }
    }
    contributionsCollection {
      contributionYears
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
  }
}`, { login: username });
if (!user) throw new Error(`GitHub user ${username} not found`);

// Commit totals live in one contributionsCollection per year.
const years = user.contributionsCollection.contributionYears;
const perYear = await gql(`query($login: String!) { user(login: $login) { ${years
  .map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { totalCommitContributions }`)
  .join('\n')} } }`, { login: username });

const languages = {};
for (const repo of user.repositories.nodes.filter((r) => !r.isFork))
  for (const { size, node } of repo.languages.edges) languages[node.name] = (languages[node.name] ?? 0) + size;

const cal = user.contributionsCollection.contributionCalendar;
const data = {
  fetchedAt: new Date().toISOString(),
  commits: Object.values(perYear.user).reduce((sum, y) => sum + y.totalCommitContributions, 0),
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: user.repositories.nodes.reduce((sum, r) => sum + r.stargazerCount, 0),
  repos: user.repositories.totalCount,
  followers: user.followers.totalCount,
  languages,
  totalContributions: cal.totalContributions,
  calendar: cal.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
};

await mkdir(new URL('data/', root), { recursive: true });
await writeFile(new URL('data/github.json', root), JSON.stringify(data, null, 2));
console.log(`Saved profile/data/github.json: ${data.commits} commits, ${data.totalContributions} contributions this year.`);
