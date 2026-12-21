import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderNews } from '../scripts/render-news.ts';
import { escapeHtml } from '../src/utils.ts';
import { csNewsFacultyNames, filterNews, formatNewsDate, newsLinkKey, validNewsDate, validateNews } from '../src/news-data.ts';
import type { NewsItem } from '../src/news-data.ts';

const items = JSON.parse(fs.readFileSync('public/news.json', 'utf8')) as NewsItem[];
const facultyRows = JSON.parse(fs.readFileSync('public/faculty.json', 'utf8')) as Record<string, string>[];
const studentRows = JSON.parse(fs.readFileSync('public/students.json', 'utf8')) as Record<string, string>[];
const roster = new Map([...studentRows, ...facultyRows].map(row => [`${row['First Name']} ${row['Last Name']}`, row]));
const faculty = new Set(facultyRows.map(row => `${row['First Name']} ${row['Last Name']}`));

test('CS news includes student and shared milestones tied to CS faculty, excluding affiliate-only stories', () => {
    const rows = ['Tenured', 'Teaching', 'Emeritus', 'Research', 'Affiliate', 'Staff'].map(type => ({
        'First Name': type, 'Last Name': 'Person', 'Tenure-Track/Teaching/Staff': type,
    }));
    const cs = csNewsFacultyNames(rows);
    assert.deepEqual([...cs], ['Tenured Person', 'Teaching Person', 'Emeritus Person', 'Research Person']);
    const sample = [
        ['Affiliate Person'], ['Staff Person'], ['Student Only'],
        ['Student Only', 'Teaching Person'], ['Affiliate Person', 'Tenured Person'], ['Emeritus Person'],
    ].map((people, i) => ({ ...items.find(item => !item.students)!, id: `story-${i}`, people }));
    assert.deepEqual(new Set(filterNews(sample, { facultyNames: cs }).map(item => item.id)), new Set(['story-3', 'story-4', 'story-5']));
    assert.equal(filterNews(sample, {}).length, sample.length);
    assert.equal(filterNews(sample, { facultyNames: cs, query: 'Affiliate', scope: 'person' }).length, 1);
});

test('news data has sourced stories with valid dates, categories, IDs, and faculty connections', () => {
    assert.deepEqual(validateNews(items, faculty), []);
    assert.ok(items.length > 0);
    for (const category of ['grant', 'graduation', 'paper-award', 'student-achievement', 'faculty-achievement']) {
        assert.ok(items.some(item => item.category === category), `missing ${category}`);
    }
    const broken = { ...items.find(item => !item.students)!, id: 'Invalid ID', date: '2026-02-30', sourceUrl: 'javascript:alert(1)', people: ['Name-only match'] };
    const errors = validateNews([items[0], items[0], broken], faculty).join('\n');
    assert.match(errors, /duplicate id/);
    assert.match(errors, /invalid event\/announcement date/);
    assert.match(errors, /invalid source URL/);
    assert.match(errors, /match a faculty record/);
});

test('related links have labels and distinct web destinations', () => {
    const story = items[0];
    for (const relatedLinks of [[], [null], [{ label: '', url: 'https://example.org' }],
        [{ label: 'Code', url: 'javascript:alert(1)' }], [{ label: 'Source', url: story.sourceUrl }]]) {
        const candidate = { ...story, relatedLinks };
        assert.match(validateNews([candidate], faculty).join(' '), /related link|relatedLinks/);
    }
});

test('news preserves source date precision and orders mixed-precision dates consistently', () => {
    assert.equal(formatNewsDate('2026'), '2026');
    assert.equal(formatNewsDate('2026-09'), 'Sep 2026');
    assert.equal(formatNewsDate('2026-09-24'), 'Sep 24, 2026');
    assert.equal(validNewsDate('2024-02-29'), true);
    for (const date of ['2026-02-29', '2026-13', '2026-1', 'not a date']) assert.equal(validNewsDate(date), false);
    const sample = ['2025-12-31', '2026', '2026-09', '2026-09-24'].map((date, i) => ({ ...items.find(item => !item.students)!, id: `story-${i}`, date }));
    assert.deepEqual(filterNews(sample, {}).map(item => item.date), ['2026-09-24', '2026-09', '2026', '2025-12-31']);
    assert.deepEqual(filterNews(sample, { sort: 'oldest' }).map(item => item.date), sample.map(item => item.date));
});

test('news search combines scope, category, year, hashtags, and accent-insensitive text', () => {
    const sample = { ...items[0]!, title: 'José wins a robotics award', people: ['José Example'], date: '2025-08', category: 'student-achievement' as const, tags: ['Robotics'] };
    assert.equal(filterNews([sample], { query: 'jose', scope: 'person', year: '2025', category: 'student-achievement' }).length, 1);
    assert.equal(filterNews([sample], { query: 'jose', scope: 'title' }).length, 1);
    assert.equal(filterNews([sample], { query: '#robotics' }).length, 1);
    assert.equal(filterNews([sample], { query: 'jose', year: '2026' }).length, 0);
    assert.equal(filterNews([sample], { query: 'jose', scope: 'source' }).length, 0);
    assert.equal(filterNews(items, { query: 'paper awards', scope: 'category' }).every(item => item.category === 'paper-award'), true);
});

test('news HTML and collection metadata contain every story in the same order', () => {
    const html = renderNews(fs.readFileSync('news.html', 'utf8'), process.cwd());
    const metadata = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)![1]);
    const cards = html.match(/<article\b[\s\S]*?<\/article>/g)!;
    assert.equal(cards.length, items.length);
    assert.equal(metadata['@type'], 'CollectionPage');
    assert.equal(metadata.mainEntity['@type'], 'ItemList');
    assert.equal(metadata.mainEntity.numberOfItems, items.length);
    assert.equal(metadata.mainEntity.itemListElement.length, items.length);
    filterNews(items, {}).forEach((item, i) => {
        const card = cards[i];
        assert.ok(card.includes(`id="${item.id}"`));
        assert.ok(card.includes(`href="#${item.id}"`));
        assert.ok(card.includes(escapeHtml(item.title)));
        assert.ok(card.includes(escapeHtml(item.summary)));
        assert.ok(card.includes(`href="${escapeHtml(item.sourceUrl)}"`));
        const destinations = new Set([newsLinkKey(item.sourceUrl)]);
        for (const link of item.relatedLinks ?? []) {
            assert.ok(card.includes(`href="${escapeHtml(link.url)}"`));
            assert.ok(card.includes(escapeHtml(link.label)));
            destinations.add(newsLinkKey(link.url));
        }
        for (const [field, icon] of [['Website', 'personal-site-link'], ['Lab Website', 'lab-site-link']]) {
            for (const name of item.people) {
                const site = roster.get(name)?.[field];
                if (!site) continue;
                assert.ok(card.includes(`class="${icon}" href="${escapeHtml(site)}"`));
                destinations.add(newsLinkKey(site));
            }
        }
        const share = card.match(/class="news-share" href="([^"]+)"/);
        assert.ok(share);
        const url = new URL(share[1].replaceAll('&amp;', '&').replaceAll('&#39;', "'"));
        assert.equal(url.origin + url.pathname, 'https://www.linkedin.com/feed/');
        assert.equal(url.searchParams.get('shareActive'), 'true');
        const post = url.searchParams.get('text')!;
        assert.ok(post.startsWith(`${item.title}\n\n${item.summary}\n\n`));
        assert.ok(post.endsWith(`Source: ${item.sourceUrl}`));
        const posted = (post.match(/https?:\/\/\S+/g) ?? []).map(newsLinkKey);
        assert.deepEqual(new Set(posted), destinations, item.id);
        assert.equal(posted.length, destinations.size, item.id);
        const shares = [...card.matchAll(/class="news-share" href="([^"]+)"/g)];
        assert.equal(shares.length, 8);
        const [facebook, whatsapp, telegram, reddit] = shares.slice(4).map(match =>
            new URL(match[1].replaceAll('&amp;', '&').replaceAll('&#39;', "'")));
        assert.equal(facebook.origin + facebook.pathname, 'https://www.facebook.com/sharer/sharer.php');
        assert.equal(facebook.searchParams.get('u'), item.sourceUrl);
        assert.equal(whatsapp.hostname, 'wa.me');
        assert.equal(whatsapp.searchParams.get('text'), post);
        assert.equal(telegram.origin + telegram.pathname, 'https://t.me/share/url');
        assert.equal(telegram.searchParams.get('url'), item.sourceUrl);
        assert.equal(telegram.searchParams.get('text'), post.split('\n\nSource: ')[0]);
        assert.equal(reddit.origin + reddit.pathname, 'https://www.reddit.com/submit');
        assert.equal(reddit.searchParams.get('url'), item.sourceUrl);
        assert.equal(reddit.searchParams.get('title'), item.title);
        for (const [index, endpoint, limit] of [
            [1, 'https://x.com/intent/tweet?text=', 280],
            [2, 'https://share.joinmastodon.org/#text=', 500],
            [3, 'https://bsky.app/intent/compose?text=', 300],
        ] as const) {
            const href = shares[index][1].replaceAll('&#39;', "'");
            assert.ok(href.startsWith(endpoint));
            const draft = decodeURIComponent(href.slice(endpoint.length));
            assert.ok(draft.startsWith(item.title), item.id);
            assert.ok(draft.endsWith(item.sourceUrl));
            assert.ok((limit === 280 ? draft.replace(/https?:\/\/\S+/g, ' '.repeat(23)) : draft).length <= limit);
            const links = draft.match(/https?:\/\/\S+/g) ?? [];
            for (const link of links) assert.ok(destinations.has(newsLinkKey(link)));
            const project = item.relatedLinks?.[0];
            if (project && [item.title, project.url, item.sourceUrl].join('\n\n').length <= limit) {
                assert.ok(draft.includes(project.url), item.id);
            }
        }
        const entry = metadata.mainEntity.itemListElement[i];
        assert.equal(entry.url, `${metadata.url}#${item.id}`);
        assert.equal(entry.name, item.title);
        assert.equal(entry.position, i + 1);
    });
});

test('LinkedIn suggestions include only people in the story with roster profiles', () => {
    const html = renderNews(fs.readFileSync('news.html', 'utf8'), process.cwd());
    const roster: Record<string, string>[] = ['faculty', 'students'].flatMap(file =>
        JSON.parse(fs.readFileSync(`public/${file}.json`, 'utf8')));
    for (const card of html.match(/<article\b[\s\S]*?<\/article>/g)!) {
        const story = items.find(item => card.includes(`id="${item.id}"`))!;
        const profiles = roster.filter(row => row.LinkedIn && story.people.includes(`${row['First Name']} ${row['Last Name']}`));
        const panel = card.match(/<details class="news-mentions">[\s\S]*?<\/details>/)?.[0] ?? '';
        assert.equal(Boolean(panel), profiles.length > 0);
        assert.equal(panel.match(/<a /g)?.length ?? 0, new Set(profiles.map(row => row.LinkedIn)).size);
        for (const row of profiles) assert.ok(panel.includes(`href="${escapeHtml(row.LinkedIn)}"`));
    }
});

test('student stories can stand alone and remain searchable under the CS default', () => {
    const story = items.find(item => item.id === 'barely-initialized-icpc-2026')!;
    assert.deepEqual(story.students, ['Duc Nguyen', 'Dannielle Nguyen', 'Cora Le']);
    assert.deepEqual(validateNews([story], faculty), []);
    const options = { facultyNames: new Set<string>(), scope: 'student', query: 'Cora Le' };
    assert.deepEqual(filterNews([story], options), [story]);
    assert.deepEqual(filterNews([story], { ...options, query: 'Bobby Chab' }), []);
    for (const students of [[], ['Unknown Person'], ['Cora Le', 'Cora Le'], ['Craig Yu']]) {
        assert.ok(validateNews([{ ...story, people: [...story.people, 'Craig Yu'], students }], faculty).length);
    }
    const html = renderNews(fs.readFileSync('news.html', 'utf8'), process.cwd());
    assert.match(html, /href="people\/bobby-chab.html"[^>]*>Bobby Chab<\/a>/);
    assert.match(html, /data-student href="people\/gagan-manjunatha.html"/);
    for (const name of story.students!) {
        assert.ok(html.includes(`data-student href="?q=${encodeURIComponent('student: ' + name)}"`));
    }
});
