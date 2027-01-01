#!/usr/bin/env node
// Keeps the functions that several relay.mjs files share identical to one source.
// Each skill stays self-contained: the code is copied into it, never imported.
//
//   node tools/relay-sync/sync.mjs           rewrite copies from common.mjs
//   node tools/relay-sync/sync.mjs --check   exit 1 if any copy differs
//
// common.mjs is a collection of snippets, not a module to import or run.
// manifest.json lists, per function, the skills that receive it.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const START = /^(?:export )?(?:async )?function\*? (\w+)\s*\(/;

// Top-level functions only: each ends on its first line or at a "}" in column 0.
export function findFunctions(text) {
  const lines = text.split("\n");
  const found = new Map();
  for (let i = 0; i < lines.length; i++) {
    const match = START.exec(lines[i]);
    if (!match) continue;
    let end = i;
    if (!/\}\s*$/.test(lines[i])) {
      do end++; while (end < lines.length && lines[end] !== "}");
      if (end === lines.length) throw new Error(`no closing brace for ${match[1]}`);
    }
    if (found.has(match[1])) throw new Error(`${match[1]} is defined twice`);
    found.set(match[1], { start: i, end, code: lines.slice(i, end + 1).join("\n") });
    i = end;
  }
  return found;
}

// Returns the new text and the names that differed. Throws if a function is missing.
export function applyShared(text, shared, names) {
  const lines = text.split("\n");
  const found = findFunctions(text);
  const changed = [];
  const targets = names.map((name) => {
    if (!shared.has(name)) throw new Error(`${name} is not in common.mjs`);
    if (!found.has(name)) throw new Error(`${name} not found`);
    return { name, ...found.get(name) };
  });
  // Bottom-up, so earlier line numbers stay valid.
  for (const t of targets.sort((a, b) => b.start - a.start)) {
    const code = shared.get(t.name).code;
    if (t.code === code) continue;
    lines.splice(t.start, t.end - t.start + 1, ...code.split("\n"));
    changed.push(t.name);
  }
  return { text: lines.join("\n"), changed: changed.reverse() };
}

export function run({ root, dir, check }) {
  const shared = findFunctions(readFileSync(join(dir, "common.mjs"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const perSkill = new Map();
  for (const [name, skills] of Object.entries(manifest)) {
    for (const skill of skills) perSkill.set(skill, [...(perSkill.get(skill) ?? []), name]);
  }
  // Work everything out before writing, so an error leaves no half-synced tree.
  const results = [...perSkill].map(([skill, names]) => {
    const file = join(root, ".claude", "skills", skill, "scripts", "relay.mjs");
    try {
      return { skill, file, ...applyShared(readFileSync(file, "utf8"), shared, names) };
    } catch (error) {
      throw new Error(`${skill}: ${error.message}`);
    }
  });
  const stale = results.filter((r) => r.changed.length);
  if (!check) for (const r of stale) writeFileSync(r.file, r.text);
  return { files: results.length, stale };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = dirname(fileURLToPath(import.meta.url));
  const check = process.argv.includes("--check");
  const { files, stale } = run({ root: resolve(dir, "..", ".."), dir, check });
  for (const r of stale) console.log(`${check ? "differs" : "updated"}: ${r.skill}: ${r.changed.join(", ")}`);
  console.log(`${files} files, ${stale.length} ${check ? "out of sync" : "updated"}`);
  if (check && stale.length) process.exit(1);
}
