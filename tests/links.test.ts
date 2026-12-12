import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { renderProfileIcons } from '../src/common.ts';

const root = process.cwd();

test('faculty website and lab icons have independent destinations and accessible labels', () => {
    const html = renderProfileIcons('A & B', {
        website: 'https://example.org/person',
        labWebsite: 'https://example.org/lab',
    });
    assert.match(html, /class="personal-site-link" href="https:\/\/example.org\/person"/);
    assert.match(html, /class="lab-site-link" href="https:\/\/example.org\/lab"/);
    assert.ok(html.includes('aria-label="A &amp; B research lab website"'));
    assert.ok(!renderProfileIcons('Person', { website: 'https://example.org' }).includes('lab-site-link'));
    assert.equal(renderProfileIcons('Person', { labWebsite: 'javascript:alert(1)' }), '');
});

test('name links to profile pages are rooted at the site base path, not relative', () => {
    // A bare relative href like "people/${slug}.html" resolves against whatever
    // directory the current page lives in. Since the site is deployed under a
    // /people/ base path, that turns one click into an extra, wrong, nested
    // /people/people/ segment. Every place that builds this href must anchor it
    // with the Vite base path instead.
    const sources = [
        path.join(root, 'src', 'main.ts'),
        path.join(root, 'src', 'students.ts'),
        path.join(root, 'src', 'data.ts'),
    ];
    for (const file of sources) {
        const content = fs.readFileSync(file, 'utf8');
        const bareRelativeHrefs = content.match(/href=["'`]people\/\$\{/g) ?? [];
        assert.equal(
            bareRelativeHrefs.length,
            0,
            `${path.basename(file)} builds a profile link without rooting it at BASE_URL: ${bareRelativeHrefs.join(', ')}`,
        );
    }
});
