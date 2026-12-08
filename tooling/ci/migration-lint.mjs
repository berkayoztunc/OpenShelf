#!/usr/bin/env node
// Fails CI when a NEW migration contains a change that cannot be undone by rolling back the Worker code.
// A deploy runs migrations first and the previous code version may keep serving (or be rolled back to),
// so every migration must stay compatible with the code before it ("expand only").
//
//   node tooling/ci/migration-lint.mjs --repo <OpenShelf clone> --from <released sha> --to <candidate sha>
//
// Deliberate exceptions: put `-- openshelf-lint: allow <reason>` anywhere in the file.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RULES = [
  { re: /\bDROP\s+TABLE\b/i, why: "DROP TABLE deletes data and breaks the previous code version" },
  { re: /\bDROP\s+COLUMN\b/i, why: "DROP COLUMN deletes data and breaks the previous code version" },
  { re: /\bRENAME\b/i, why: "RENAME breaks the previous code version (add a new column/table instead)" },
  { re: { test: (l) => /\bALTER\s+TABLE\b[^;]*\bADD\b/i.test(l) && /\bNOT\s+NULL\b/i.test(l) && !/\bDEFAULT\b/i.test(l) }, why: "ADD COLUMN ... NOT NULL without DEFAULT fails on existing rows / old code inserts" },
  { re: /\bALTER\s+TABLE\b[^;]*\bALTER\s+COLUMN\b/i, why: "ALTER COLUMN changes type/constraints under the previous code version" },
];
const ALLOW = /--[ \t]*openshelf-lint:[ \t]*allow[ \t]+\S/i;

/** Returns [{ line, statement, why }] for one migration file's SQL. */
export function lintSql(sql) {
  if (ALLOW.test(sql)) return [];
  const problems = [];
  const lines = sql.split("\n");
  lines.forEach((raw, i) => {
    const line = raw.replace(/--(?!>).*$/, ""); // strip SQL comments, keep drizzle's "--> statement-breakpoint" harmlessly
    for (const r of RULES) if (r.re.test(line)) problems.push({ line: i + 1, statement: raw.trim(), why: r.why });
  });
  return problems;
}

const git = (repo, args) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const MIG = "workers/api/migrations";

/** Lints the migrations a release step would apply: from → to. Returns a list of error strings. */
export function lintRange(repo, from, to) {
  const errors = [];
  try { git(repo, ["merge-base", "--is-ancestor", from, to]); }
  catch { return [`${to} is not a descendant of ${from} (releases only move forward)`]; }
  const diff = (filter) => git(repo, ["diff", "--name-only", `--diff-filter=${filter}`, from, to, "--", MIG]).split("\n").filter((f) => f.endsWith(".sql"));
  for (const f of diff("MDR")) errors.push(`${f}: an already released migration was changed/deleted — add a new migration instead`);
  for (const f of diff("A")) {
    for (const p of lintSql(git(repo, ["show", `${to}:${f}`]))) errors.push(`${f}:${p.line}: ${p.why}\n    ${p.statement}`);
  }
  return errors;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opt = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const repo = opt("--repo"), from = opt("--from"), to = opt("--to");
  if (!repo || !from || !to) { console.error("usage: migration-lint.mjs --repo <dir> --from <sha> --to <sha>"); process.exit(2); }
  const errors = lintRange(repo, from, to);
  for (const e of errors) console.error(`✗ ${e}`);
  console.log(`[migration-lint] ${from.slice(0, 7)}..${to.slice(0, 7)} → ${errors.length ? "FAILED" : "ok"}`);
  if (errors.length) console.error("If a change is intentional and safe, it needs `-- openshelf-lint: allow <reason>` in the migration .");
  process.exit(errors.length ? 1 : 0);
}
