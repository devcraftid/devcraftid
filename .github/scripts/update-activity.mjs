import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "Fadel-Ripai";
const TOKEN = process.env.GITHUB_TOKEN || "";
const README_PATH = path.resolve(process.cwd(), "README.md");

const START_ACTIVITY = "<!--START_SECTION:activity-->";
const END_ACTIVITY = "<!--END_SECTION:activity-->";

const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": `${USERNAME}-profile-micro-action`,
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function fetchJson(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toISOString().slice(0, 10);
}

function formatEvent(ev) {
  const repo = ev.repo?.name || "";
  const repoLink = `[${repo}](https://github.com/${repo})`;
  const date = formatDate(ev.created_at);

  switch (ev.type) {
    case "PushEvent": {
      const count = ev.payload?.size ?? ev.payload?.commits?.length ?? 1;
      const branch = (ev.payload?.ref || "").replace("refs/heads/", "");
      return `- \`${date}\` · Pushed **${count}** commit${count === 1 ? "" : "s"} to \`${branch || "main"}\` in ${repoLink}`;
    }
    case "PullRequestEvent": {
      const action = ev.payload?.action || "updated";
      const num = ev.payload?.pull_request?.number;
      const url = ev.payload?.pull_request?.html_url || `https://github.com/${repo}`;
      return `- \`${date}\` · ${action[0].toUpperCase() + action.slice(1)} PR [#${num}](${url}) in ${repoLink}`;
    }
    case "IssuesEvent": {
      const action = ev.payload?.action || "updated";
      const num = ev.payload?.issue?.number;
      const url = ev.payload?.issue?.html_url || `https://github.com/${repo}`;
      return `- \`${date}\` · ${action[0].toUpperCase() + action.slice(1)} issue [#${num}](${url}) in ${repoLink}`;
    }
    case "CreateEvent": {
      const refType = ev.payload?.ref_type || "resource";
      const ref = ev.payload?.ref ? ` \`${ev.payload.ref}\`` : "";
      return `- \`${date}\` · Created ${refType}${ref} in ${repoLink}`;
    }
    case "ReleaseEvent": {
      const tag = ev.payload?.release?.tag_name || "release";
      return `- \`${date}\` · Published release \`${tag}\` in ${repoLink}`;
    }
    case "ForkEvent":
      return `- \`${date}\` · Forked ${repoLink}`;
    case "WatchEvent":
      return `- \`${date}\` · Starred ${repoLink}`;
    default:
      return null;
  }
}

async function main() {
  const readme = fs.readFileSync(README_PATH, "utf8");
  if (!readme.includes(START_ACTIVITY) || !readme.includes(END_ACTIVITY)) {
    throw new Error("Activity markers not found in README.md");
  }

  let lines = [];
  try {
    const events = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(USERNAME)}/events/public?per_page=30`
    );

    const seen = new Set();
    for (const ev of events) {
      const formatted = formatEvent(ev);
      if (formatted && !seen.has(formatted)) {
        seen.add(formatted);
        lines.push(formatted);
      }
      if (lines.length >= 6) break;
    }
  } catch (err) {
    console.warn(`Warning: failed to fetch events (${err.message})`);
  }

  if (lines.length === 0) {
    lines = [
      `- \`sync\` · Automated GitHub Micro-Action is active and monitoring **@${USERNAME}**`,
    ];
  }

  const timestamp = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const block = [
    START_ACTIVITY,
    "",
    ...lines,
    "",
    `<sub>Last synced automatically via GitHub Actions: \`${timestamp}\`</sub>`,
    "",
    END_ACTIVITY,
  ].join("\n");

  const pattern = new RegExp(
    `${START_ACTIVITY}[\\s\\S]*?${END_ACTIVITY}`,
    "m"
  );
  const updated = readme.replace(pattern, block);

  if (updated !== readme) {
    fs.writeFileSync(README_PATH, updated, "utf8");
    console.log("README.md activity telemetry updated.");
  } else {
    console.log("README.md is already up to date.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
