#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(root, 'THIRD_PARTY_NOTICES');

async function main() {
  let checker;
  try {
    checker = require('license-checker');
  } catch {
    console.warn('license-checker not installed; writing minimal THIRD_PARTY_NOTICES stub');
    await fs.writeFile(
      outPath,
      'Third-party notices: run npm install and regenerate with license-checker.\n',
      'utf8',
    );
    return;
  }

  const licenses = await new Promise((resolve, reject) => {
    checker.init({ start: root, production: true }, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });

  const lines = ['Battleplan third-party licenses (production dependencies)', ''];
  const entries = Object.entries(licenses).sort(([a], [b]) => a.localeCompare(b));
  for (const [name, info] of entries) {
    lines.push(`${name}`);
    lines.push(`  License: ${info.licenses ?? 'UNKNOWN'}`);
    if (info.repository) lines.push(`  Repository: ${info.repository}`);
    lines.push('');
  }
  await fs.writeFile(outPath, lines.join('\n'), 'utf8');
  console.log(`Wrote ${outPath} (${entries.length} packages)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});