#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.join(here, '..', '..', 'packages', 'battleplan-cli');
const sub = process.argv[2];

const dispatch = {
  applicable: 'applicable.mjs',
  rules: 'applicable.mjs',
  score: 'score.mjs',
  'review-branch': 'planning-e.mjs',
  'parse-tokens': 'planning-e.mjs',
};

const entry = dispatch[sub];
if (!entry) {
  console.error(
    'Usage: battleplan-cli.mjs <applicable|rules|score|review-branch|parse-tokens> …',
  );
  process.exit(2);
}

const script = path.join(pkgRoot, entry);
const extraArgs = sub === 'review-branch' || sub === 'parse-tokens'
  ? [sub, ...process.argv.slice(3)]
  : process.argv.slice(2);

const child = spawn(process.execPath, [script, ...extraArgs], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));