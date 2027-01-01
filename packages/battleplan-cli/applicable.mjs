#!/usr/bin/env node
/**
 * Minimal `applicable` CLI — reads context JSON on stdin, ledger JSON path as argv[2].
 * Phase 2 ships library tests in Vitest; this entry supports managed-repo distribution.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseScopeKind(scope) {
  if (scope === 'project') return { kind: 'project' };
  if (scope.startsWith('graph:')) return { kind: 'graph', graph_id: scope.slice(6) };
  return { kind: 'project' };
}

function main() {
  const sub = process.argv[2];
  if (sub !== 'applicable' && sub !== 'rules') {
    console.error('Usage: battleplan-cli.mjs applicable <decision_ledger.json>');
    process.exit(2);
  }
  const ledgerPath = process.argv[3];
  if (!ledgerPath) {
    console.error('Missing ledger path');
    process.exit(2);
  }
  const ledger = JSON.parse(fs.readFileSync(path.resolve(ledgerPath), 'utf8'));
  const ctxRaw = fs.readFileSync(0, 'utf8');
  const ctx = JSON.parse(ctxRaw || '{}');
  const binding = String(ctx.binding_major_minor ?? '1.0');
  const graphId = ctx.graph_id;
  const entries = (ledger.entries ?? []).filter((e) => e.status === 'active');
  const binding_rules = entries
    .filter((e) => {
      if (e.scope?.kind === 'graph' && graphId && e.scope.graph_id !== graphId) return false;
      return true;
    })
    .sort((a, b) => String(a.decision_id).localeCompare(String(b.decision_id)));
  const out = {
    binding_major_minor: binding,
    binding_rules,
    upcoming_rules: [],
    excluded_counts: { scope: entries.length - binding_rules.length },
  };
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
}

main();