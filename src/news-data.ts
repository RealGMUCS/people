import { normalizeText } from './vietprofs/search-kit.ts';

export const NEWS_CATEGORIES = {
    'faculty-achievement': 'Faculty achievements',
    'paper-award': 'Paper awards & distinctions',
    paper: 'Papers',
    grant: 'Grant awards',
    graduation: 'Student graduations & defenses',
    job: 'Jobs & placements',
    'student-achievement': 'Student achievements',
    research: 'Research highlights',
} as const;
export type NewsCategory = keyof typeof NEWS_CATEGORIES;
export const NEWS_CATEGORY_ICONS: Record<NewsCategory, string> = {
    'faculty-achievement': '🏅',
    'paper-award': '🏆',
    paper: '📄',
    grant: '💰',
    graduation: '🎓',
    job: '💼',
    'student-achievement': '🌟',
    research: '🔬',
};
export interface NewsItem {
    id: string;
    title: string;
    summary: string;
    date: string;
    category: NewsCategory;
    people: string[];
    students?: string[];
    tags: string[];
    sourceName: string;
    sourceUrl: string;
    relatedLinks?: { label: string; url: string }[];
    lastModified: string;
    lastVerified: string;
}
export const NEWS_FIELDS = ['id', 'title', 'summary', 'date', 'category', 'people', 'students', 'tags', 'sourceName', 'sourceUrl', 'relatedLinks', 'lastModified', 'lastVerified'];

// A source may give a year, a month, or a day. Never manufacture date precision.
export function validNewsDate(value: string): boolean {
    if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) return false;
    const full = value.length === 4 ? `${value}-01-01` : value.length === 7 ? `${value}-01` : value;
    const date = new Date(`${full}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === full;
}
const NEWS_MONTH_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const NEWS_DAY_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function formatNewsDate(value: string): string {
    if (!validNewsDate(value)) return '';
    if (value.length === 4) return value;
    const date = new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`);
    return (value.length === 10 ? NEWS_DAY_FORMAT : NEWS_MONTH_FORMAT).format(date);
}
export type SearchableNews = Omit<NewsItem, 'sourceUrl' | 'lastModified' | 'lastVerified'>;

export function newsField(item: SearchableNews, key: string): string {
    switch (key) {
        case 'person': case 'name': return item.people.join(' ');
        case 'student': return item.students?.join(' ') || '';
        case 'category': return `${item.category} ${NEWS_CATEGORIES[item.category]}`;
        case 'year': return item.date.slice(0, 4);
        case 'topic': return item.tags.join(' ');
        case 'source': return item.sourceName;
        case 'title': return item.title;
        default: return [item.title, item.summary, ...item.people, ...item.tags, item.date, NEWS_CATEGORIES[item.category], item.sourceName].join(' ');
    }
}
export function csNewsFacultyNames(rows: Record<string, string>[]): Set<string> {
    return new Set(rows
        .filter(row => !['Affiliate', 'Staff'].includes(row['Tenure-Track/Teaching/Staff'] || ''))
        .map(row => `${row['First Name'] || ''} ${row['Last Name'] || ''}`.trim())
        .filter(Boolean));
}
export function filterNews<T extends SearchableNews>(items: T[], options: { query?: string; scope?: string; category?: string; year?: string; sort?: string; facultyNames?: ReadonlySet<string> }): T[] {
    const query = normalizeText((options.query || '').trim().replace(/^#/, ''));
    const dateKey = (item: SearchableNews) => item.date.length === 4 ? `${item.date}-01-01` : item.date.length === 7 ? `${item.date}-01` : item.date;
    return items.filter(item =>
        (!options.facultyNames || item.students?.length || item.people.some(name => options.facultyNames!.has(name))) &&
        (!options.category || options.category === 'all' || item.category === options.category) &&
        (!options.year || options.year === 'all' || item.date.startsWith(options.year)) &&
        (!query || normalizeText(newsField(item, options.scope || '')).includes(query))
    ).sort((a, b) => {
        const order = dateKey(a).localeCompare(dateKey(b));
        return (options.sort === 'oldest' ? order : -order) || a.id.localeCompare(b.id);
    });
}

// Treat a homepage and its news fragment as one destination.
export function newsLinkKey(url: string): string {
    return url.split('#')[0].replace(/\/$/, '');
}

export function validateNews(data: unknown, facultyNames: Set<string>): string[] {
    if (!Array.isArray(data)) return ['news.json must contain an array'];
    const errors: string[] = [];
    const ids = new Set<string>();
    const stories = new Set<string>();
    data.forEach((row, index) => {
        const prefix = `news.json:${index + 1}`;
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
            errors.push(`${prefix}: expected an object`); return;
        }
        const fields = NEWS_FIELDS.filter(key => !['students', 'relatedLinks'].includes(key) || Object.hasOwn(row, key));
        if (Object.keys(row).join('|') !== fields.join('|')) errors.push(`${prefix}: fields must match NEWS_FIELDS in order`);
        for (const key of fields.filter(k => !['people', 'students', 'tags', 'relatedLinks'].includes(k))) {
            if (typeof row[key] !== 'string' || !row[key].trim()) errors.push(`${prefix}: ${key} must be a nonempty string`);
        }
        if (typeof row.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.id) || ids.has(row.id)) errors.push(`${prefix}: invalid or duplicate id`);
        ids.add(row.id);
        if (!Object.hasOwn(NEWS_CATEGORIES, row.category)) errors.push(`${prefix}: unknown category`);
        for (const key of fields.filter(k => ['people', 'students', 'tags'].includes(k))) {
            if (!Array.isArray(row[key]) || row[key].length === 0 || row[key].some((v: unknown) => typeof v !== 'string' || !v.trim()) || new Set(row[key]).size !== row[key].length) errors.push(`${prefix}: ${key} must be a nonempty array of unique strings`);
        }
        if (Array.isArray(row.students) && !row.students.every((name: string) =>
            Array.isArray(row.people) && row.people.includes(name) && !facultyNames.has(name))) {
            errors.push(`${prefix}: students must be non-faculty names listed in people`);
        }
        if (!Array.isArray(row.students) && (!Array.isArray(row.people) || !row.people.some((name: string) => facultyNames.has(name)))) {
            errors.push(`${prefix}: include a named student or match a faculty record exactly`);
        }
        if (typeof row.date !== 'string' || !validNewsDate(row.date)) errors.push(`${prefix}: invalid event/announcement date`);
        for (const key of ['lastModified', 'lastVerified']) {
            if (typeof row[key] !== 'string' || row[key].length !== 10 || !validNewsDate(row[key])) errors.push(`${prefix}: invalid ${key}`);
        }
        try {
            const url = new URL(row.sourceUrl);
            if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        } catch { errors.push(`${prefix}: invalid source URL`); }
        if (Object.hasOwn(row, 'relatedLinks')) {
            const seen = new Set([newsLinkKey(String(row.sourceUrl))]);
            if (!Array.isArray(row.relatedLinks) || !row.relatedLinks.length) {
                errors.push(`${prefix}: relatedLinks must be a nonempty array`);
            } else for (const link of row.relatedLinks) {
                if (!link || Object.keys(link).join('|') !== 'label|url' ||
                    typeof link.label !== 'string' || !link.label.trim() ||
                    typeof link.url !== 'string' || !/^https?:\/\/\S+$/.test(link.url) || !URL.canParse(link.url)) {
                    errors.push(`${prefix}: invalid related link`);
                } else {
                    const key = newsLinkKey(link.url);
                    if (seen.has(key)) errors.push(`${prefix}: duplicate related link`);
                    seen.add(key);
                }
            }
        }
        const story = `${row.date}|${normalizeText(String(row.title))}`;
        if (stories.has(story)) errors.push(`${prefix}: duplicate story title and date`);
        stories.add(story);
    });
    return errors;
}
