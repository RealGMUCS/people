import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { esc, renderProfileIcons, safeUrl } from '../src/common.ts';
import { slugify } from '../src/data.ts';
import { csNewsFacultyNames, filterNews, formatNewsDate, NEWS_CATEGORIES, NEWS_CATEGORY_ICONS, validateNews } from '../src/news-data.ts';
import type { NewsItem } from '../src/news-data.ts';

const icon = (id: string) => `<svg aria-hidden="true"><use href="./share.svg#${id}"/></svg>`;

type Person = Record<string, string>;
const nameOf = (row: Person) => `${row['First Name']} ${row['Last Name']}`.trim();

// X counts each URL as 23 characters. Keep links and sentences intact.
function shortPost(item: NewsItem, links: Map<string, string>, limit: number): string {
    const size = (text: string) => limit === 280
        ? text.replace(/https?:\/\/\S+/g, ' '.repeat(23)).replace(/[^\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]/gu, 'xx').length
        : text.length;
    const source = item.sourceUrl;
    const sites = [...links.keys()].join('\n');
    const named = [...links.values()].join('\n');
    const first = item.summary.split(/(?<=[.!?])\s+/)[0];
    const draft = (summary: string, faculty: string) =>
        [item.title, summary, faculty, source].filter(Boolean).join('\n\n');
    return [draft(item.summary, named), draft(item.summary, sites), draft(first, named),
        draft(first, sites), draft('', named), draft('', sites), draft('', '')]
        .find(text => size(text) <= limit) ?? source;
}

export function renderNews(html: string, root: string): string {
    const read = (file: string) => JSON.parse(readFileSync(resolve(root, 'public', file), 'utf8'));
    const faculty: Person[] = read('faculty.json');
    const students: Person[] = read('students.json');
    const news: NewsItem[] = read('news.json');
    const websites = new Map(faculty.map(row => [nameOf(row), row.Website]));
    const facultyNames = new Set(websites.keys());
    const errors = validateNews(news, facultyNames);
    if (errors.length) throw new Error(errors.join('\n'));

    const studentNames = new Set(students.map(nameOf));
    const linkedin = new Map<string, string>();
    for (const row of [...students, ...faculty]) {
        const url = safeUrl(row.LinkedIn);
        if (url) linkedin.set(nameOf(row), url);
    }
    const cs = csNewsFacultyNames(faculty);
    const stories = filterNews(news, {});
    const cards = stories.map(item => {
        const source = safeUrl(item.sourceUrl)!;
        const links = new Map<string, string>();
        for (const name of item.people) {
            const site = websites.get(name)?.trim();
            if (site && safeUrl(site) && site !== item.sourceUrl) links.set(site, `${name} — ${site}`);
        }
        const body = [item.title, item.summary, [...links.values()].join('\n')]
            .filter(Boolean).join('\n\n');
        const post = `${body}\n\nSource: ${item.sourceUrl}`;
        const url = encodeURIComponent(item.sourceUrl);
        const shareLink = (name: string, endpoint: string, text: string) =>
            `<a class="news-share" href="${esc(endpoint + encodeURIComponent(text))}" target="_blank" rel="noopener noreferrer" title="Share on ${name}" aria-label="Share on ${name}: ${esc(item.title)}">${icon(name.toLowerCase())}</a>`;
        const mentions = item.people.flatMap(name => {
            const url = linkedin.get(name);
            return url ? [`<a href="${url}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`] : [];
        });
        const tagging = mentions.length ? `<details class="news-mentions">
            <summary title="Who to tag on LinkedIn" aria-label="Who to tag on LinkedIn">@</summary>
            In your LinkedIn post, type @ followed by a name and select the matching profile.
            <div>${mentions.join(' · ')}</div>
        </details>` : '';
        const names = item.people.map(name => {
            const student = item.students ? item.students.includes(name) : studentNames.has(name) && !facultyNames.has(name);
            const profile = facultyNames.has(name) || studentNames.has(name);
            if (!profile && !student) return `<span class="news-person">${esc(name)}</span>`;
            const href = profile ? `people/${slugify(name)}.html` : `?q=${encodeURIComponent('student: ' + name)}`;
            const label = profile ? `View profile for ${name}` : `Find student news about ${name}`;
            const website = renderProfileIcons(name, { website: websites.get(name) });
            return `<a class="news-person"${cs.has(name) ? ' data-cs' : ''}${student ? ' data-student' : ''} href="${esc(href)}" title="${esc(label)}">${esc(name)}</a>${website}`;
        }).map(person => `<span>${person}</span>`).join('');
        return `<article class="entry news-entry" id="${item.id}" data-category="${item.category}">
            <div class="news-meta"><time datetime="${item.date}">${formatNewsDate(item.date)}</time><span class="tag news-category"><span aria-hidden="true">${NEWS_CATEGORY_ICONS[item.category]}</span>${esc(NEWS_CATEGORIES[item.category])}</span>
                <a class="news-permalink" href="#${item.id}" title="Permalink" aria-label="Permalink to ${esc(item.title)}">${icon('link')}</a>
                <span class="news-networks" role="group" aria-label="Share this story">
                    ${shareLink('LinkedIn', 'https://www.linkedin.com/feed/?shareActive=true&text=', post)}
                    ${shareLink('X', 'https://x.com/intent/tweet?text=', shortPost(item, links, 280))}
                    ${shareLink('Mastodon', 'https://share.joinmastodon.org/#text=', shortPost(item, links, 500))}
                    ${shareLink('Bluesky', 'https://bsky.app/intent/compose?text=', shortPost(item, links, 300))}
                    ${shareLink('Facebook', 'https://www.facebook.com/sharer/sharer.php?u=', item.sourceUrl)}
                    ${shareLink('WhatsApp', 'https://wa.me/?text=', post)}
                    ${shareLink('Telegram', `https://t.me/share/url?url=${url}&text=`, body)}
                    ${shareLink('Reddit', `https://www.reddit.com/submit?url=${url}&title=`, item.title)}
                    <button type="button" class="news-copy" title="Copy the full story and links" aria-label="Copy post" aria-live="polite">${icon('copy')}</button>
                </span>
                ${tagging}</div>
            <h3><a class="entry-name" href="${source}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h3>
            <p class="news-summary">${esc(item.summary)}</p>
            <div class="news-people" aria-label="People in this story">${names}</div>
            <div class="news-footer"><a href="${source}" target="_blank" rel="noopener noreferrer">Source: <span class="news-source">${esc(item.sourceName)}</span> ↗</a><div class="news-tags">${item.tags.map(tag => `<button type="button" class="tag tag-topic" data-news-topic="${esc(tag)}">${esc(tag)}</button>`).join('')}</div></div>
        </article>`;
    }).join('\n');
    const list = {
        '@type': 'ItemList',
        numberOfItems: stories.length,
        itemListElement: stories.map(({ id, title }, i) => ({
            '@type': 'ListItem', position: i + 1, name: title, url: `https://realgmucs.github.io/people/news.html#${id}`,
        })),
    };
    return html.replace('"__NEWS_LIST__"', () => JSON.stringify(list).replaceAll('<', '\\u003c'))
        .replace('__NEWS_COUNT__', String(stories.length))
        .replace('<!-- news cards -->', () => cards);
}
