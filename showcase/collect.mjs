// Step 1, on the owner's machine: the collector. It only ever asks GitHub for counts, dates, sizes and language names.
// It never requests code, paths, branch names, commit messages, or issue and pull request text.
import {execFileSync} from "node:child_process";
import {copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {join} from "node:path";

const VERSION = 2; // raise it when the meaning of a collected number changes, so that nothing old is reused
// Usage: node collect.mjs FOLDER [resume]. A run writes to FOLDER.new and replaces FOLDER only when nothing failed.
const final = process.argv[2], resume = process.argv[3] === "resume", dir = resume ? final : `${final}.new`;
if (!resume) rmSync(dir, {recursive: true, force: true});
mkdirSync(join(dir, "repos"), {recursive: true});
const token = process.env.SHOWCASE_TOKEN || execFileSync("gh", ["auth", "token"], {encoding: "utf8"}).trim(); // memory only, sent to api.github.com only
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gql(query, vars = {}, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch("https://api.github.com/graphql", {method: "POST", headers: {authorization: `bearer ${token}`, "user-agent": "showcase-collector"},
        body: JSON.stringify({query, variables: vars}), signal: AbortSignal.timeout(60000)});
      if (res.status === 403 || res.status === 429) { await sleep(1000 * Number(res.headers.get("retry-after") || 60)); throw new Error("rate limited"); }
      const out = await res.json(); if (!out.data || out.errors) throw new Error(`no data, status ${res.status}`);
      return out.data;
    } catch (e) { if (i >= tries) throw e; await sleep(2000 * 2 ** i); }
  }
}

let repos = [], cursor = null;
const me = (await gql(`{viewer{id login}}`)).viewer;
if (resume) repos = JSON.parse(readFileSync(join(dir, "repos.json"), "utf8")).repos;
else do {
  const d = await gql(`query($c:String){viewer{repositories(first:50,after:$c,ownerAffiliations:[OWNER]){pageInfo{hasNextPage endCursor}
    nodes{id name isPrivate isFork isArchived createdAt pushedAt description parent{owner{login}}
      issues{totalCount} closed:issues(states:CLOSED){totalCount} stargazerCount
      releases(first:50,orderBy:{field:CREATED_AT,direction:DESC}){totalCount pageInfo{hasNextPage endCursor} nodes{publishedAt isDraft tagName}}
      languages(first:12,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}}}`, {c: cursor});
  repos.push(...d.viewer.repositories.nodes);
  cursor = d.viewer.repositories.pageInfo.hasNextPage ? d.viewer.repositories.pageInfo.endCursor : null;
} while (cursor);
if (!resume) {
  for (const r of repos) while (r.releases.pageInfo?.hasNextPage) {
    const next = (await gql(`query($id:ID!,$c:String){node(id:$id){... on Repository{releases(first:100,after:$c,orderBy:{field:CREATED_AT,direction:DESC}){pageInfo{hasNextPage endCursor} nodes{publishedAt isDraft tagName}}}}}`, {id: r.id, c: r.releases.pageInfo.endCursor})).node.releases;
    r.releases.nodes.push(...next.nodes); r.releases.pageInfo = next.pageInfo;
  }
  writeFileSync(join(dir, "repos.json"), JSON.stringify({version: VERSION, collectedAt: new Date().toISOString(), login: me.login, repos}));
}
console.log("repos", repos.length);

// A project nobody pushed to since the last complete run still has the same commits and merges.
const last = !resume && existsSync(join(final, "repos.json")) ? JSON.parse(readFileSync(join(final, "repos.json"), "utf8")) : {};
const before = new Map(last.version === VERSION ? last.repos.map(r => [r.id, r.pushedAt]) : []);
for (const r of repos) if (before.get(r.id) === r.pushedAt && existsSync(join(final, "repos", `${r.id}.json`))) copyFileSync(join(final, "repos", `${r.id}.json`), join(dir, "repos", `${r.id}.json`));

const queue = repos.filter(r => !r.isFork); if (resume) queue.reverse();
async function one(r) {
  const file = join(dir, "repos", `${r.id}.json`);
  if (existsSync(file)) return;
  const commits = [], merged = [];
  let c = null, more = true;
  while (more) {
    const d = await gql(`query($id:ID!,$me:ID!,$c:String){node(id:$id){... on Repository{defaultBranchRef{target{... on Commit{
      history(first:100,after:$c,author:{id:$me}){pageInfo{hasNextPage endCursor} nodes{committedDate parents{totalCount}}}}}}}}}`, {id: r.id, me: me.id, c});
    const h = d.node.defaultBranchRef?.target?.history; if (!h) break;
    for (const n of h.nodes) commits.push([n.committedDate, n.parents.totalCount > 1 ? 1 : 0]);
    more = h.pageInfo.hasNextPage; c = h.pageInfo.endCursor;
  }
  c = null; more = true;
  while (more) {
    const d = await gql(`query($id:ID!,$c:String){node(id:$id){... on Repository{pullRequests(first:100,after:$c,states:MERGED){pageInfo{hasNextPage endCursor} nodes{createdAt mergedAt author{login}}}}}}`, {id: r.id, c});
    const p = d.node.pullRequests; for (const n of p.nodes) if (n.author?.login === me.login) merged.push([n.createdAt, n.mergedAt]); // not those of other people or bots
    more = p.pageInfo.hasNextPage; c = p.pageInfo.endCursor;
  }
  writeFileSync(file, JSON.stringify({commits, merged}));
}
let done = 0, failed = 0;
await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const r = queue.shift(); try { await one(r); done++; } catch (e) { failed++; console.log("failed one repository", String(e.message).slice(0, 120)); } if (done % 10 === 0) console.log("done", done, "left", queue.length); } }));
console.log("finished", done, "failed", failed);
if (failed) process.exit(1);
if (!resume) { rmSync(final, {recursive: true, force: true}); renameSync(dir, final); }
