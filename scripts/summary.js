#!/usr/bin/env node
/**
 * The summary of the last run and the quality gate, from reports/summary.json (written by the
 * Allure reporter). Prints Markdown; in GitHub Actions also appends it to the run page
 * ($GITHUB_STEP_SUMMARY).
 *
 * Exit code 1 when a test failed or broke (an XPASS of a known issue is a failure too), or when
 * nothing ran. Known API differences (docs/FINDINGS.md) and skipped cases don't fail the gate.
 *
 *   node scripts/summary.js [reports/summary.json]
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const path = process.argv[2] ?? 'reports/summary.json';
if (!existsSync(path)) {
  console.error(`${path} not found: run the tests first (make test).`);
  process.exit(1);
}
const { results, started, finished } = JSON.parse(readFileSync(path, 'utf8'));
const by = (status) => results.filter((r) => r.status === status);
const failed = [...by('failed'), ...by('broken')];
const known = by('known');
const skipped = by('skipped');
const minutes = ((new Date(finished) - new Date(started)) / 60000).toFixed(1);
const gate = results.length > 0 && failed.length === 0;
const cell = (s = '') => s.replaceAll('|', '\\|').replaceAll('\n', ' ').slice(0, 220);

const lines = [
  `## Runlist API tests (node:test) ${gate ? '✅ passed' : '❌ failed'}`,
  '',
  '| Total | Passed | Failed | Broken | Known API differences | Skipped | Duration |',
  '|---:|---:|---:|---:|---:|---:|---:|',
  `| ${results.length} | ${by('passed').length} | ${by('failed').length} | ${by('broken').length} | ${known.length} | ${skipped.length} | ${minutes} min |`,
  '',
];

if (failed.length) {
  lines.push('### Failures', '', '| Test | Status | Message |', '|---|---|---|');
  for (const r of failed) lines.push(`| ${cell(r.name)} | ${r.status} | ${cell(r.message)} |`);
  lines.push('');
}

if (known.length) {
  const findings = Object.groupBy(known, (r) => r.finding ?? '?');
  lines.push('### Known API differences (docs/FINDINGS.md)', '', '| Finding | Cases |', '|---|---|');
  for (const [finding, rs] of Object.entries(findings).sort()) {
    const counts = Object.entries(Object.groupBy(rs, (r) => r.name.split(' ')[0]));
    const ids = counts.map(([id, same]) => (same.length > 1 ? `${id} ×${same.length}` : id)).join(', ');
    lines.push(`| ${finding} | ${rs.length}: ${cell(ids)} |`);
  }
  lines.push('');
}

if (skipped.length) {
  lines.push('### Skipped', '', '| Test | Reason |', '|---|---|');
  for (const r of skipped) lines.push(`| ${cell(r.name)} | ${cell(r.message)} |`);
  lines.push('');
}

lines.push(
  `Quality gate: ${gate ? 'passed' : 'failed'} (${results.length ? `${failed.length} failed or broken` : 'no tests ran'}).`,
);

const markdown = lines.join('\n') + '\n';
process.stdout.write(markdown);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
process.exit(gate ? 0 : 1);
