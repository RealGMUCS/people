// Prints the next faculty web searches and homepage/lab sources to review for news (TASKS/collect_faculty_news.md).
//
// Usage: tsx scripts/news-sources.ts [--limit <n>] [--from <path>]
//
// `--from` reads the review log from another copy of maintenance/news-scan.json, such as the
// version on an open, not-yet-merged [scheduled:news] PR branch saved to a file, so a scheduled
// run continues after that PR instead of repeating its sources.
import fs from 'node:fs';

const fromIndex = process.argv.indexOf('--from');
const scanFile = fromIndex < 0 ? new URL('../maintenance/news-scan.json', import.meta.url) : process.argv[fromIndex + 1];
if (!scanFile) throw new Error('--from needs a path to a news-scan.json file');
const faculty = JSON.parse(fs.readFileSync(new URL('../public/faculty.json', import.meta.url), 'utf8')) as Record<string, string>[];
const audit = JSON.parse(fs.readFileSync(scanFile, 'utf8')) as { sources: { url: string; checked: string; status: string }[]; webSearches?: Record<string, string> };
const limitIndex = process.argv.indexOf('--limit');
const limit = limitIndex < 0 ? 10 : Number(process.argv[limitIndex + 1]);
if (!Number.isInteger(limit) || limit <= 0) throw new Error('--limit must be a positive integer');
const canonical = (raw: string) => {
    const url = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
    url.hash = '';
    return url.href.replace(/\/$/, '');
};
const byUrl = new Map<string, { url: string; people: string[]; tenureLine: boolean; lastChecked: string; status: string }>();
// A homepage fetch says nothing about coverage elsewhere on the web.
const searches: { name: string; lastSearched: string; hasWebsite: boolean }[] = [];
for (const row of faculty) {
    if (row.Former === 'Yes' || row['Tenure-Track/Teaching/Staff'] === 'Staff') continue;
    const name = `${row['First Name']} ${row['Last Name']}`;
    const urls = [...new Set([row.Website, row['Lab Website']].filter(Boolean).map(canonical))];
    searches.push({ name, lastSearched: audit.webSearches?.[name] || '', hasWebsite: urls.length > 0 });
    for (const url of urls) {
        const prior = audit.sources.find(source => canonical(source.url) === url);
        const item = byUrl.get(url) || { url, people: [], tenureLine: false, lastChecked: prior?.checked || '', status: prior?.status || 'pending' };
        item.people.push(name);
        item.tenureLine ||= ['Tenured', 'Tenure-Track'].includes(row['Tenure-Track/Teaching/Staff']);
        byUrl.set(url, item);
    }
}
// Never-checked sources first, then oldest checked; tenure-line priority breaks ties.
const queue = [...byUrl.values()].sort((a, b) => a.lastChecked.localeCompare(b.lastChecked) || Number(b.tenureLine) - Number(a.tenureLine) || a.url.localeCompare(b.url));
searches.sort((a, b) => a.lastSearched.localeCompare(b.lastSearched) || a.name.localeCompare(b.name));
console.log(JSON.stringify({
    totalSources: queue.length,
    neverChecked: queue.filter(item => !item.lastChecked).length,
    nextSources: queue.slice(0, limit),
    facultyWithoutSources: searches.filter(item => !item.hasWebsite).map(item => item.name),
    totalFaculty: searches.length,
    neverSearched: searches.filter(item => !item.lastSearched).length,
    nextWebSearches: searches.slice(0, limit),
}, null, 4));
