import { createSearchController, setupSearchHelp, renderSearchExamples, setupSearchExamplesClick, createSharedCommandHandler, finishPageSetup, showCommandOutput } from './common';
import { NEWS_CATEGORIES, NEWS_CATEGORY_ICONS, filterNews, newsField } from './news-data';
import type { NewsCategory, SearchableNews } from './news-data';
import './style.css';

const input = document.getElementById('main-search') as HTMLInputElement;
const results = document.getElementById('news-results')!;
const count = document.getElementById('news-count')!;
const category = document.getElementById('category-filter') as HTMLSelectElement;
const facultyGroup = document.getElementById('faculty-group-filter') as HTMLSelectElement;
const year = document.getElementById('year-filter') as HTMLSelectElement;
const sort = document.getElementById('sort-order') as HTMLSelectElement;
// Index the prerendered cards once. Filtering reuses them without fetching the rosters.
const csFaculty = new Set(Array.from(results.querySelectorAll('[data-cs]'), el => el.textContent!));
const items = Array.from(results.querySelectorAll('article'), card => ({
    card,
    id: card.id,
    category: card.dataset.category as NewsCategory,
    date: card.querySelector('time')!.dateTime,
    title: card.querySelector('h3')!.textContent!,
    summary: card.querySelector('.news-summary')!.textContent!,
    sourceName: card.querySelector('.news-source')!.textContent!,
    people: Array.from(card.querySelectorAll('.news-person'), el => el.textContent!),
    students: Array.from(card.querySelectorAll('[data-student]'), el => el.textContent!),
    tags: Array.from(card.querySelectorAll('[data-news-topic]'), el => el.textContent!),
}));
let search: ReturnType<typeof createSearchController> | undefined;
const scopes = ['person', 'name', 'student', 'category', 'year', 'topic', 'source', 'title'];
const keywordMap = Object.fromEntries(scopes.map(key => [key, (item: SearchableNews) => newsField(item, key)]));
const keywordMeta = Object.fromEntries(scopes.map(key => [key, { label: key[0]!.toUpperCase() + key.slice(1) }]));
const values = (key: string) => [...new Set(items.flatMap(item => key === 'person' || key === 'name' ? item.people : key === 'student' ? item.students : key === 'topic' ? item.tags : [newsField(item, key)]))];

async function copyPost(button: HTMLButtonElement) {
    const card = button.closest('article')!;
    const share = card.querySelector<HTMLAnchorElement>('.news-share[href^="https://www.linkedin.com/"]')!;
    const post = new URL(share.href).searchParams.get('text')!;
    try {
        await navigator.clipboard.writeText(post);
        button.setAttribute('aria-label', 'Copied');
        setTimeout(() => button.setAttribute('aria-label', 'Copy post'), 2500);
    } catch {
        const draft = document.createElement('textarea');
        draft.readOnly = true;
        draft.value = post;
        draft.setAttribute('aria-label', 'Copy this post');
        button.after(draft);
        draft.select();
        draft.addEventListener('blur', () => draft.remove(), { once: true });
    }
}

function reset() {
    facultyGroup.value = 'cs';
    category.value = year.value = 'all';
    sort.value = 'newest';
    search?.setSearchValue('');
    search?.resetScope();
    render();
}
function render() {
    const scoped = search?.effectiveSearch();
    const visible = filterNews(items, {
        query: scoped ? scoped.query : input.value,
        scope: scoped?.key,
        category: category.value, year: year.value, sort: sort.value,
        facultyNames: facultyGroup.value === 'all' ? undefined : csFaculty,
    });
    count.textContent = `${visible.length} of ${items.length} news items`;
    if (visible.length) results.replaceChildren(...visible.map(item => item.card));
    else results.innerHTML = '<div class="news-empty"><h3>No matching news</h3><p>Try a different name, topic, category, or year.</p><button type="button" class="page-link-btn" data-news-reset>Clear filters</button></div>';
    const params = new URLSearchParams();
    const query = search?.searchQueryValue() || '';
    if (query) params.set('q', query);
    if (facultyGroup.value === 'all') params.set('faculty', 'all');
    if (category.value !== 'all') params.set('category', category.value);
    if (year.value !== 'all') params.set('year', year.value);
    if (sort.value !== 'newest') params.set('sort', sort.value);
    const url = new URL(window.location.href);
    url.search = params.toString();
    if (items.some(item => '#' + item.id === url.hash && !item.card.isConnected)) url.hash = '';
    history.replaceState(null, '', url);
}
function restore() {
    const params = new URLSearchParams(location.search);
    facultyGroup.value = params.get('faculty') === 'all' ? 'all' : 'cs';
    category.value = Object.hasOwn(NEWS_CATEGORIES, params.get('category') || '') ? params.get('category')! : 'all';
    const requestedYear = params.get('year');
    year.value = [...year.options].some(opt => opt.value === requestedYear) ? requestedYear! : 'all';
    sort.value = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
    search?.setSearchValue(params.get('q') || '');
}
function init() {
    category.innerHTML += Object.entries(NEWS_CATEGORIES).map(([key, label]) => `<option value="${key}">${NEWS_CATEGORY_ICONS[key as NewsCategory]} ${label} (${items.filter(item => item.category === key).length})</option>`).join('');
    year.innerHTML += [...new Set(items.map(item => item.date.slice(0, 4)))].sort().reverse().map(value => `<option value="${value}">${value}</option>`).join('');
    const help = setupSearchHelp([
        { code: 'person:', example: 'Wing Lam' }, { code: 'category:', example: 'grant' },
        { code: 'student:', example: 'Cora Le' },
        { code: 'year:', example: '2026' }, { code: 'topic:', example: 'Robotics' },
        { code: 'source:', example: 'ROARS Lab' }, { code: 'title:', example: 'PhD' },
        { code: '#tag', example: '— e.g. #AI' },
    ], () => search);
    const runCommand = createSharedCommandHandler({
        getSearch: () => search || null, resetDirectory: reset, onUpdate: render, help,
        getQueryPlan: () => `scope=${search?.effectiveSearch()?.key || 'all'} faculty=${facultyGroup.value} category=${category.value} year=${year.value} sort=${sort.value} matches=${count.textContent}`,
    });
    search = createSearchController({
        input, scopeChip: document.getElementById('search-scope-chip'),
        scopeChipLabel: document.getElementById('search-scope-chip-label'),
        suggestionPanel: document.getElementById('search-suggestion-panel'),
        keywordMap, keywordMeta,
        suggestionSources: Object.fromEntries(scopes.map(key => [key, () => values(key)])),
        onChange: render,
        onCommand: (raw: string) => {
            const command = raw.trim().toLowerCase().replace(/^[:\/]/, '');
            if (command === 'recent' || command === 'newest') {
                sort.value = 'newest'; search?.setSearchValue(''); render();
                showCommandOutput('Displaying news from newest to oldest.'); return true;
            }
            return runCommand(raw);
        },
    });
    [facultyGroup, category, year, sort].forEach(select => select.addEventListener('change', render));
    document.getElementById('clear-news-filters')!.addEventListener('click', reset);
    results.addEventListener('click', event => {
        const target = event.target as HTMLElement;
        const copy = target.closest<HTMLButtonElement>('.news-copy');
        if (copy) void copyPost(copy);
        const topic = target.closest<HTMLElement>('[data-news-topic]')?.dataset.newsTopic;
        if (topic) { search?.setSearchValue(`topic: ${topic}`); render(); }
        if (target.closest('[data-news-reset]')) reset();
    });
    renderSearchExamples([
        { label: 'Papers', query: 'category: papers' },
        { label: 'Paper awards', query: 'category: paper awards' },
        { label: 'Grants', query: 'category: grant' },
        { label: 'Student achievements', query: 'category: student achievements' },
        { label: 'Graduations', query: 'category: graduation' },
        { label: 'Robotics', query: '#robotics' },
    ]);
    setupSearchExamplesClick(query => { search?.setSearchValue(query); render(); input.focus(); });
    function showLocation() {
        restore();
        const target = items.find(item => '#' + item.id === location.hash);
        if (target && !target.students.length && !target.people.some(name => csFaculty.has(name))) facultyGroup.value = 'all';
        render();
        target?.card.scrollIntoView();
    }
    document.body.classList.add('news-ready');
    finishPageSetup();
    showLocation();
    window.addEventListener('popstate', showLocation);
}
init();
