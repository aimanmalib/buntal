#!/usr/bin/env node
// Banned-claims gate. Buntal is a game: public text must not make health claims.
// Patterns and the exact allowed disclaimer sentences live in config/banned-words.json.
// Usage: node scripts/kata-larangan.mjs [file-or-folder ...]   (no arguments = the configured scan list)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function loadRules(path = join(ROOT, 'config', 'banned-words.json')) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return {
    scan: raw.scan,
    extensions: raw.extensions,
    patterns: raw.patterns.map((p) => new RegExp(p, 'giu')),
    allowedSentences: raw.allowedSentences,
  };
}

/** Returns every banned match in `text` after the exact allowed sentences are removed. */
export function findBanned(text, rules) {
  let cleaned = text;
  for (const sentence of rules.allowedSentences) cleaned = cleaned.split(sentence).join(' ');
  const hits = [];
  const lines = cleaned.split('\n');
  lines.forEach((line, i) => {
    for (const re of rules.patterns) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) hits.push({ line: i + 1, match: m[0], pattern: re.source });
    }
  });
  return hits;
}

function listFiles(target, extensions) {
  if (!existsSync(target)) return [];
  if (statSync(target).isFile()) return [target];
  return readdirSync(target, { withFileTypes: true }).flatMap((d) => {
    const p = join(target, d.name);
    if (d.isDirectory()) return listFiles(p, extensions);
    return extensions.includes(extname(d.name).toLowerCase()) ? [p] : [];
  });
}

export function scan(targets, rules) {
  const report = [];
  for (const file of targets.flatMap((t) => listFiles(t, rules.extensions))) {
    for (const hit of findBanned(readFileSync(file, 'utf8'), rules)) report.push({ file, ...hit });
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rules = loadRules();
  const args = process.argv.slice(2);
  const targets = (args.length ? args : rules.scan).map((t) => resolve(ROOT, t));
  const report = scan(targets, rules);
  for (const r of report) console.error(`${r.file}:${r.line}: banned "${r.match}" (/${r.pattern}/)`);
  if (report.length) {
    console.error(`banned-words: ${report.length} hit(s). Buntal is a game; remove health claims.`);
    process.exit(1);
  }
  console.log('banned-words: clean');
}
