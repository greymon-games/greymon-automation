// Spoiler check for this public repository. Development only: not shipped in the module zip.
//
// Fails (exit 1) when a tracked or staged file, or a file inside dist/module.zip, matches a rule
// from the private deny list, or one of the generic patterns below. The deny list lives outside
// this repository (it is itself what must not be published): $GREYMON_DENYLIST, or
// ../greymon-platform/docs/public-repo-denylist.txt. No list means failure, never a silent pass.
//
// Deny list format: one entry per line; "#" starts a comment line; "re:<regex>" is a
// case-insensitive regular expression; any other line is a case-insensitive substring.
// Hits are printed as <file>:<line>: rule <n>, never with the rule's text.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const listPath = process.env.GREYMON_DENYLIST || resolve(root, "../greymon-platform/docs/public-repo-denylist.txt");

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Deny list text → [{ number, regex }]. */
export function parseDenyList(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l, i) => ({
      number: i + 1,
      regex: l.startsWith("re:") ? new RegExp(l.slice(3), "i") : new RegExp(escapeRegExp(l), "i"),
    }));
}

/** Patterns that need no list: Forge asset URLs, account-ID-shaped hex, Finder files. */
export const GENERIC = [
  { number: "G1", regex: /assets\.forge-vtt\.com\/[0-9a-f]/i },
  { number: "G2", regex: /\b[0-9a-f]{24}\b/i },
];

/** Hits in one file's text: [{ line, rule }]. */
export function scanText(text, rules) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    for (const r of rules) if (r.regex.test(line)) hits.push({ line: i + 1, rule: r.number });
  });
  return hits;
}

const isBinary = (buf) => buf.includes(0);

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
}

function main() {
  if (!existsSync(listPath)) {
    console.error(`spoiler check: no deny list found at ${listPath}`);
    process.exit(1);
  }
  const rules = parseDenyList(readFileSync(listPath, "utf8"));
  if (!rules.length) {
    console.error(`spoiler check: the deny list at ${listPath} is empty`);
    process.exit(1);
  }
  const all = [...rules, ...GENERIC];
  const failures = [];

  // Tracked files (the index, so staged additions are included). Read from the index, so what is
  // checked is what would be committed.
  const files = new Set([...git(["ls-files"]), ...git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"])]);
  for (const file of files) {
    if (/(^|\/)\.DS_Store$/.test(file)) { failures.push(`${file}: G3 (.DS_Store)`); continue; }
    let buf;
    try {
      buf = execFileSync("git", ["show", `:${file}`], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
    } catch {
      continue; // deleted in the index
    }
    if (isBinary(buf)) continue;
    for (const h of scanText(buf.toString("utf8"), all)) failures.push(`${file}:${h.line}: rule ${h.rule}`);
  }

  // Files inside the release zip.
  const zip = resolve(root, "dist/module.zip");
  if (existsSync(zip)) {
    const entries = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(Boolean);
    for (const entry of entries) {
      if (entry.endsWith("/")) continue;
      if (/(^|\/)\.DS_Store$/.test(entry)) { failures.push(`module.zip/${entry}: G3 (.DS_Store)`); continue; }
      const buf = execFileSync("unzip", ["-p", zip, entry], { maxBuffer: 64 * 1024 * 1024 });
      if (isBinary(buf)) continue;
      for (const h of scanText(buf.toString("utf8"), all)) failures.push(`module.zip/${entry}:${h.line}: rule ${h.rule}`);
    }
  }

  if (failures.length) {
    console.error(`spoiler check FAILED: ${failures.length} hit(s)`);
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log(`spoiler check passed: ${files.size} files${existsSync(zip) ? " and dist/module.zip" : ""}, ${rules.length} deny-list rules`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
