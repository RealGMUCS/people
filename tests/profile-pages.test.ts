import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { slugify } from '../scripts/generate-profile-pages.ts';
import { escapeHtml } from '../src/utils.ts';

const root = process.cwd();

test('slugify generates clean URL-friendly slugs', () => {
    assert.equal(slugify('ThanhVu (Vu) Nguyen'), 'thanhvu-vu-nguyen');
    assert.equal(slugify('Jan Allbeck'), 'jan-allbeck');
    assert.equal(slugify('Timothy Balint'), 'timothy-balint');
    assert.equal(slugify('Ghada Abdelmoumin'), 'ghada-abdelmoumin');
});

test('profile pages generate valid HTML for faculty and students', () => {
    const peopleDir = path.join(root, 'public', 'people');
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/generate-profile-pages.ts', '--dev'], { cwd: root });

    const files = fs.readdirSync(peopleDir).filter(f => f.endsWith('.html'));
    assert.ok(files.length > 500, `Expected > 500 profile files, got ${files.length}`);

    // Verify key sample profiles exist and have proper man-page layout
    const sampleSlugs = ['thanhvu-vu-nguyen', 'jan-allbeck', 'timothy-balint'];
    for (const slug of sampleSlugs) {
        const filePath = path.join(peopleDir, `${slug}.html`);
        assert.ok(fs.existsSync(filePath), `Profile file should exist: ${slug}.html`);
        const content = fs.readFileSync(filePath, 'utf8');
        assert.ok(content.includes('class="man-page"'), `${slug}.html should have .man-page`);
        assert.ok(content.includes('class="man-running-head"'), `${slug}.html should have .man-running-head`);
        assert.ok(content.includes('class="man-section"'), `${slug}.html should have .man-section`);
        assert.ok(content.includes('application/ld+json'), `${slug}.html should have structured schema.org JSON-LD`);
        assert.ok(content.includes('href="../style.css"'), `${slug}.html should link ../style.css`);
    }

    const stylePath = path.join(root, 'public', 'style.css');
    assert.ok(fs.existsSync(stylePath), 'public/style.css should exist for static profile pages');

    const faculty = JSON.parse(fs.readFileSync(path.join(root, 'public', 'faculty.json'), 'utf8'));
    for (const row of faculty) {
        const slug = slugify(`${row['First Name']} ${row['Last Name']}`);
        const content = fs.readFileSync(path.join(peopleDir, `${slug}.html`), 'utf8');
        const links = content.match(/<nav class="links"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
        if (row['Lab Website']) {
            assert.ok(links.includes(`href="${escapeHtml(row['Lab Website'])}"`), `${slug} should link its research lab`);
            assert.ok(links.includes('Research Lab Website'), `${slug} should label its research lab`);
            const website = /^https?:\/\//.test(row.Website) ? row.Website : `https://${row.Website}`;
            assert.ok(links.includes(`href="${escapeHtml(website)}"`), `${slug} should retain its separate website`);
        } else {
            assert.ok(!links.includes('Research Lab Website'), `${slug} should omit an unknown research lab`);
        }
    }
});

test('student profile pages resolve local portrait URLs from the site root', () => {
    const peopleDir = path.join(root, 'public', 'people');
    const slug = 'md-tanvir-rouf-shawon';
    const filePath = path.join(peopleDir, `${slug}.html`);
    if (!fs.existsSync(filePath)) {
        execFileSync(process.execPath, ['--import', 'tsx', 'scripts/generate-profile-pages.ts', '--dev'], { cwd: root });
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const portraitUrl = 'https://realgmucs.github.io/people/portraits/md-tanvir-rouf-shawon.webp';
    assert.ok(content.includes(`src="${portraitUrl}"`), 'portrait image should not resolve relative to /people/');
    assert.ok(content.includes(`"image":"${portraitUrl}"`), 'structured image metadata should use an absolute URL');
});

test('generated profile pages never emit schemeless external links', () => {
    const peopleDir = path.join(root, 'public', 'people');
    if (!fs.existsSync(peopleDir)) {
        execFileSync(process.execPath, ['--import', 'tsx', 'scripts/generate-profile-pages.ts', '--dev'], { cwd: root });
    }

    const files = fs.readdirSync(peopleDir).filter(f => f.endsWith('.html'));
    assert.ok(files.length > 500, `Expected > 500 profile files, got ${files.length}`);

    for (const file of files) {
        const content = fs.readFileSync(path.join(peopleDir, file), 'utf8');
        const linksSection = content.match(/<nav class="links"[^>]*>([\s\S]*?)<\/nav>/);
        if (!linksSection) continue;
        const hrefs = [...linksSection[1].matchAll(/<a href="([^"]*)"/g)].map(m => m[1]);
        for (const href of hrefs) {
            // A schemeless href (e.g. "sites.google.com/...") is a RELATIVE path to a
            // browser, not an absolute URL, so clicking it silently appends onto the
            // current page's directory instead of navigating away.
            assert.match(href, /^https?:\/\//, `${file} has a schemeless external link: ${href}`);
        }
    }
});
