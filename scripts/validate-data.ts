import fs from 'node:fs';
import { validateNews } from '../src/news-data.ts';

const facultyFields = [
    'First Name',
    'Last Name',
    'gmu email/userid',
    'Picture',
    'Picture Source',
    'Tenure-Track/Teaching/Staff',
    'Rank',
    'Dept Role',
    'Website',
    'Lab Website',
    'LinkedIn',
    'Google Scholar',
    'Research interests',
    'Office (building and room #)',
    'Former',
    'Year started at GMU',
    'Year left GMU',
    'Current Position',
    'Year of death',
    'Undergrad from',
    'Undergrad Year',
    'MS from',
    'MS Year',
    'PhD from',
    'PhD Year',
    'JD from',
    'JD Year',
    'Postdoc from',
    'Postdoc Year',
    'Last Modified',
    'Last Verified',
    'Verified',
];

const studentFields = [
    'First Name',
    'Last Name',
    'Advisor',
    'Co-Advisor',
    'Degree',
    'Dissertation Title',
    'Current Job',
    'First Job',
    'Location',
    'Internships',
    'Honors & Awards',
    'Topics',
    'Picture',
    'Website',
    'LinkedIn',
    'Google Scholar',
    'Last Modified',
    'Last Verified',
    'Verified',
];

const awardFields = ['Name', 'Category', 'Award', 'Year', 'Former'];
const facultyTypes = new Set(['Affiliate', 'Emeritus', 'Research', 'Staff', 'Teaching', 'Tenure-Track', 'Tenured']);
type JsonRecord = Record<string, unknown>;
const errors: string[] = [];

function parse(file: string, expectedFields: readonly string[]): JsonRecord[] {
    const text = fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8');
    let data;
    try {
        data = JSON.parse(text) as unknown;
    } catch (error) {
        errors.push(`${file}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
        return [];
    }
    if (!Array.isArray(data)) {
        errors.push(`${file}: expected a JSON array`);
        return [];
    }

    data.forEach((row: unknown, index: number) => {
        const entry = index + 1;
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
            errors.push(`${file}:${entry}: expected an object`);
            return;
        }
        expectedFields.forEach(field => {
            if (!Object.hasOwn(row, field)) errors.push(`${file}:${entry}: missing property "${field}"`);
        });
        Object.keys(row).forEach(field => {
            if (!expectedFields.includes(field)) errors.push(`${file}:${entry}: unexpected property "${field}"`);
        });
    });

    return data as JsonRecord[];
}

function value(row: JsonRecord, field: string) {
    const raw = typeof row[field] === 'string' ? row[field].trim() : '';
    return raw.toLowerCase() === 'null' ? '' : raw;
}

function validHttpUrl(raw: string, allowMissingProtocol = false) {
    if (!raw) return true;
    const candidate = allowMissingProtocol && !/^https?:\/\//i.test(raw) ? `https://${raw}` : raw;
    try {
        const url = new URL(candidate);
        return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
    } catch {
        return false;
    }
}

// A "Picture" is either an external hotlinked URL, or a local relative path
// under public/portraits/ — verify the referenced file actually exists on disk.
function validPicture(raw: string) {
    if (!raw) return true;
    if (raw.startsWith('portraits/')) {
        return /^portraits\/[a-z0-9._-]+$/i.test(raw) && fs.existsSync(new URL(`../public/${raw}`, import.meta.url));
    }
    return validHttpUrl(raw);
}

const faculty = parse('faculty.json', facultyFields);
const students = parse('students.json', studentFields);
const awards = parse('awards.json', awardFields);
const facultyNames = new Set();
const facultyEmails = new Set();

faculty.forEach((row, index) => {
    const line = index + 2;
    const firstName = value(row, 'First Name');
    const lastName = value(row, 'Last Name');
    const name = `${firstName} ${lastName}`.trim();
    const email = value(row, 'gmu email/userid');
    const type = value(row, 'Tenure-Track/Teaching/Staff');
    const startYear = value(row, 'Year started at GMU');
    const picture = value(row, 'Picture');
    const website = value(row, 'Website');
    const labWebsite = value(row, 'Lab Website');
    const linkedin = value(row, 'LinkedIn');
    const scholar = value(row, 'Google Scholar');
    const lastModified = value(row, 'Last Modified');
    const lastVerified = value(row, 'Last Verified');

    if (!firstName || !lastName) errors.push(`faculty.json:${line}: first and last name are required`);
    if (facultyNames.has(name)) errors.push(`faculty.json:${line}: duplicate faculty name "${name}"`);
    facultyNames.add(name);
    if (email) {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push(`faculty.json:${line}: invalid email "${email}"`);
        const normalizedEmail = email.toLowerCase();
        const genericStaffEmails = new Set(['csug@gmu.edu', 'csgrad@gmu.edu']);
        if (!genericStaffEmails.has(normalizedEmail) && facultyEmails.has(normalizedEmail)) {
            errors.push(`faculty.json:${line}: duplicate email "${email}"`);
        }
        facultyEmails.add(normalizedEmail);
    }
    if (type && !facultyTypes.has(type)) errors.push(`faculty.json:${line}: invalid faculty type "${type}"`);
    if (startYear && !/^\d{4}$/.test(startYear)) errors.push(`faculty.json:${line}: invalid start year "${startYear}"`);
    // Former faculty (no longer listed on any cs.gmu.edu people page) keep their GMU track and
    // rank; `Year left GMU`, `Current Position`, and `Year of death` only make sense on a former
    // record, and a deceased member has no current position.
    const former = value(row, 'Former');
    const yearLeft = value(row, 'Year left GMU');
    const currentPosition = value(row, 'Current Position');
    const yearOfDeath = value(row, 'Year of death');
    if (former && former !== 'Yes') errors.push(`faculty.json:${line}: Former must be "Yes" or blank`);
    if (yearLeft && !/^\d{4}$/.test(yearLeft)) errors.push(`faculty.json:${line}: invalid Year left GMU "${yearLeft}"`);
    if (yearOfDeath && !/^\d{4}$/.test(yearOfDeath)) errors.push(`faculty.json:${line}: invalid Year of death "${yearOfDeath}"`);
    if (!former && (yearLeft || currentPosition || yearOfDeath)) errors.push(`faculty.json:${line}: Year left GMU, Current Position, and Year of death require Former: "Yes"`);
    if (yearOfDeath && currentPosition) errors.push(`faculty.json:${line}: a deceased member has no Current Position`);
    if (yearOfDeath && yearLeft && yearOfDeath < yearLeft) errors.push(`faculty.json:${line}: Year of death (${yearOfDeath}) is before Year left GMU (${yearLeft})`);
    if (former && (email || value(row, 'Office (building and room #)'))) errors.push(`faculty.json:${line}: a former record keeps no GMU email or office`);
    if (startYear && yearLeft && yearLeft < startYear) errors.push(`faculty.json:${line}: Year left GMU (${yearLeft}) is before Year started at GMU (${startYear})`);
    for (const field of ['Undergrad Year', 'MS Year', 'PhD Year', 'JD Year', 'Postdoc Year']) {
        const year = value(row, field);
        if (year && !/^\d{4}$/.test(year)) errors.push(`faculty.json:${line}: invalid ${field} "${year}"`);
    }
    if (!validPicture(picture)) errors.push(`faculty.json:${line}: invalid picture URL "${picture}"`);
    if (!validHttpUrl(labWebsite, true)) errors.push(`faculty.json:${line}: invalid lab website URL "${labWebsite}"`);
    if (!validHttpUrl(website, true)) errors.push(`faculty.json:${line}: invalid website URL "${website}"`);
    if (!validHttpUrl(linkedin, true)) errors.push(`faculty.json:${line}: invalid linkedin URL "${linkedin}"`);
    if (!validHttpUrl(scholar, true)) errors.push(`faculty.json:${line}: invalid scholar URL "${scholar}"`);
    if (lastModified && !/^\d{4}-\d{2}-\d{2}$/.test(lastModified)) errors.push(`faculty.json:${line}: invalid Last Modified date "${lastModified}"`);
    if (lastVerified && !/^\d{4}-\d{2}-\d{2}$/.test(lastVerified)) errors.push(`faculty.json:${line}: invalid Last Verified date "${lastVerified}"`);
    const verified = value(row, 'Verified');
    if (verified && verified !== 'Yes') errors.push(`faculty.json:${line}: Verified must be "Yes" or blank`);
});

students.forEach((row, index) => {
    const line = index + 2;
    const firstName = value(row, 'First Name');
    const lastName = value(row, 'Last Name');
    const picture = value(row, 'Picture');
    const website = value(row, 'Website');
    const linkedin = value(row, 'LinkedIn');
    const scholar = value(row, 'Google Scholar');
    const lastModified = value(row, 'Last Modified');
    const lastVerified = value(row, 'Last Verified');

    if (!firstName && !lastName) errors.push(`students.json:${line}: first or last name is required`);
    if (!validPicture(picture)) errors.push(`students.json:${line}: invalid picture URL "${picture}"`);
    if (!validHttpUrl(website, true)) errors.push(`students.json:${line}: invalid website URL "${website}"`);
    if (!validHttpUrl(linkedin, true)) errors.push(`students.json:${line}: invalid linkedin URL "${linkedin}"`);
    if (!validHttpUrl(scholar, true)) errors.push(`students.json:${line}: invalid scholar URL "${scholar}"`);
    if (lastModified && !/^\d{4}-\d{2}-\d{2}$/.test(lastModified)) errors.push(`students.json:${line}: invalid Last Modified date "${lastModified}"`);
    if (lastVerified && !/^\d{4}-\d{2}-\d{2}$/.test(lastVerified)) errors.push(`students.json:${line}: invalid Last Verified date "${lastVerified}"`);
    const verified = value(row, 'Verified');
    if (verified && verified !== 'Yes') errors.push(`students.json:${line}: Verified must be "Yes" or blank`);
});

const awardKeys = new Set();
awards.forEach((row, index) => {
    const line = index + 2;
    const name = value(row, 'Name');
    const category = value(row, 'Category');
    const award = value(row, 'Award');
    const year = value(row, 'Year');
    const former = value(row, 'Former').toLowerCase();
    const key = [name, category, award, year].join('\u0000');

    if (!name) errors.push(`awards.json:${line}: name is required`);
    if (!category) errors.push(`awards.json:${line}: category is required`);
    if (!award) errors.push(`awards.json:${line}: award is required`);
    if (year && !/^\d{4}$/.test(year)) errors.push(`awards.json:${line}: invalid year "${year}"`);
    if (former && former !== 'yes') errors.push(`awards.json:${line}: Former must be "yes" or blank`);
    if (awardKeys.has(key)) errors.push(`awards.json:${line}: duplicate award for "${name}"`);
    awardKeys.add(key);
});

try {
    const news = JSON.parse(fs.readFileSync(new URL('../public/news.json', import.meta.url), 'utf8'));
    errors.push(...validateNews(news, facultyNames as Set<string>));
} catch (error) {
    errors.push(`news.json: ${error instanceof Error ? error.message : String(error)}`);
}

// A LinkedIn or Google Scholar profile belongs to one person, so the same URL on two different
// names means an edit landed on the wrong record. (Websites are exempt: a lab site can be shared.)
// The same name may appear in both files (faculty who are also GMU alumni) with the same links.
for (const field of ['LinkedIn', 'Google Scholar']) {
    const owners = new Map<string, Set<string>>();
    for (const row of [...faculty, ...students]) {
        const url = value(row, field).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
        if (!url) continue;
        const name = `${value(row, 'First Name')} ${value(row, 'Last Name')}`.trim();
        owners.set(url, (owners.get(url) ?? new Set()).add(name));
    }
    owners.forEach((names, url) => {
        if (names.size > 1) errors.push(`${field} "${url}" is shared by different people: ${[...names].join(', ')}`);
    });
}

if (errors.length) {
    console.error(`Data validation failed with ${errors.length} error${errors.length === 1 ? '' : 's'}:`);
    errors.forEach(error => console.error(`- ${error}`));
    process.exitCode = 1;
} else {
    const formerNames = new Set(awards
        .filter(row => value(row, 'Former').toLowerCase() === 'yes')
        .map(row => value(row, 'Name')));
    const formerFaculty = faculty.filter(row => value(row, 'Former') === 'Yes').length;
    console.log(`Data validation passed: ${faculty.length - formerFaculty} current and ${formerFaculty} former faculty, ${students.length} students, ${awards.length} awards, ${formerNames.size} former award recipients.`);
}
