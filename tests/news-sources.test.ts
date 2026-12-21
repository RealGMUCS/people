import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('faculty web searches rotate independently of homepage checks and include people without URLs', t => {
    const dir = mkdtempSync(join(tmpdir(), 'news-sources-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, 'scan.json');
    const rows = JSON.parse(readFileSync('public/faculty.json', 'utf8')) as Record<string, string>[];
    const current = rows.filter(row => row.Former !== 'Yes' && row['Tenure-Track/Teaching/Staff'] !== 'Staff');
    const names = current.map(row => `${row['First Name']} ${row['Last Name']}`);
    const run = (webSearches?: Record<string, string>) => {
        writeFileSync(file, JSON.stringify({ sources: [], webSearches }));
        return JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'scripts/news-sources.ts',
            '--from', file, '--limit', String(rows.length)], { encoding: 'utf8' }));
    };
    const initial = run();
    assert.equal(initial.neverSearched, names.length);
    assert.deepEqual(new Set(initial.nextWebSearches.map((entry: { name: string }) => entry.name)), new Set(names));
    const [first, second] = initial.nextWebSearches;
    const next = run({ [first.name]: '2026-12-17', [second.name]: '2026-12-10' });
    assert.equal(next.neverSearched, names.length - 2);
    assert.equal(next.nextWebSearches.at(-1).name, first.name);
    assert.equal(next.nextWebSearches.at(-2).name, second.name);
    assert.deepEqual(next.nextSources, initial.nextSources);
});
