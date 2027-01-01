#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadScoringConfigFromObject, scoreChangeSet } from './score-lib.mjs';

function usage() {
  console.error('Usage: battleplan-cli.mjs score [--config scoring_config.json] < changes.json');
  process.exit(2);
}

function readStdin() {
  return fs.readFileSync(0, 'utf8');
}

function main() {
  const argv = process.argv.slice(2);
  let configPath;
  if (argv[0] === '--config') {
    configPath = argv[1];
    argv.splice(0, 2);
  }
  if (argv.length && argv[0] !== 'score') usage();
  const raw = readStdin();
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch {
    console.error('Invalid JSON on stdin');
    process.exit(2);
  }
  const changes = payload.changes ?? payload;
  if (!Array.isArray(changes)) {
    console.error('Expected { changes: [...] } or a JSON array');
    process.exit(2);
  }
  let config;
  if (configPath) {
    const resolved = path.resolve(configPath);
    config = loadScoringConfigFromObject(JSON.parse(fs.readFileSync(resolved, 'utf8')));
  } else if (payload.scoring_config) {
    config = loadScoringConfigFromObject(payload.scoring_config);
  } else {
    config = loadScoringConfigFromObject(null);
  }
  const results = scoreChangeSet(changes, config);
  process.stdout.write(`${JSON.stringify({ results, scorer_version: results[0]?.scorer_version }, null, 2)}\n`);
}

main();