// @ts-nocheck
// The database is three JSON files in this repo — public/faculty.json (people),
// public/awards.json (awards, one object per award), and public/students.json
// (grad students/alumni). Edit any on GitHub and the push redeploys the
// site. Achievements shown on a card are joined from awards.json by full
// name, so there is no achievements column in faculty.json. Likewise a
// student's Advisor is joined to a faculty card by full name.
export function slugify(name: string): string {
    return name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function personPath(slug: string): string {
    return `${import.meta.env.BASE_URL}people/${slug}.html`;
}

export async function loadFaculty() {
    const base = import.meta.env.BASE_URL;
    const [rawFaculty, rawAwards, rawStudents] = await Promise.all([
        fetchJson(`${base}faculty.json`),
        fetchJson(`${base}awards.json`),
        fetchJson(`${base}students.json`),
    ]);
    const data = recordsFromJson(rawFaculty, 'faculty.json');
    const awardData = recordsFromJson(rawAwards, 'awards.json');
    const studentData = recordsFromJson(rawStudents, 'students.json');

    const { awardsByName, awardCategories } = parseAwards(awardData);

    const firstKeys = data[0] ? Object.keys(data[0]) : [];
    const interestKey = firstKeys.find(k => k.toLowerCase().startsWith('research interests')) || 'Research interests';
    const rankKey = firstKeys.find(k => k.toLowerCase().startsWith('rank')) || 'Rank';
    const roleKey = firstKeys.find(k => k.toLowerCase().startsWith('dept role')) || 'Dept Role';

    const faculty = data.map((row, index) => {

        const rawTrack = clean(row['Tenure-Track/Teaching/Staff']);
        const rawRank = clean(row[rankKey]);
        const firstName = clean(row['First Name']);
        const lastName = clean(row['Last Name']);
        const awards = awardsByName.get(`${firstName || ''} ${lastName || ''}`.trim()) || [];
        const slug = slugify(`${firstName || ''} ${lastName || ''}`.trim());

        return {
            id: `faculty-${index + 1}`,
            entryIndex: index,
            firstName,
            lastName,
            slug,
            email: clean(row['gmu email/userid']),
            track: rawTrack,
            rank: rawRank,
            type: deriveType(rawTrack, rawRank),
            category: deriveCategory(rawRank),
            role: clean(row[roleKey]),
            website: normalizeUrl(clean(row['Website'])),
            labWebsite: normalizeUrl(clean(row['Lab Website'])),
            linkedin: normalizeUrl(clean(row['LinkedIn'])),
            scholar: normalizeUrl(clean(row['Google Scholar'])),
            interests: parseInterests(row[interestKey]),
            office: clean(row['Office (building and room #)']),
            // Former faculty: no longer listed on any cs.gmu.edu people page. Track and rank
            // stay as held at GMU; the directory hides them until a search or the Former filter.
            former: clean(row['Former']) === 'Yes',
            yearStarted: clean(row['Year started at GMU']),
            yearLeft: clean(row['Year left GMU']),
            currentPosition: clean(row['Current Position']),
            yearOfDeath: clean(row['Year of death']),
            undergradFrom: clean(row['Undergrad from']),
            undergradYear: clean(row['Undergrad Year']),
            msFrom: clean(row['MS from']),
            msYear: clean(row['MS Year']),
            phdFrom: clean(row['PhD from']),
            phdYear: clean(row['PhD Year']),
            jdFrom: clean(row['JD from']),
            jdYear: clean(row['JD Year']),
            postdocFrom: clean(row['Postdoc from']),
            postdocYear: clean(row['Postdoc Year']),
            lastModified: clean(row['Last Modified']),
            lastVerified: clean(row['Last Verified']),
            verified: clean(row['Verified']) === 'Yes',
            awards,
            // searchable text only (cards render from `awards`); include the
            // category so e.g. "NSF CAREER" matches
            achievements: awards.map(a => [a.category, a.award, a.year].filter(Boolean).join(' ')),
            picture: normalizePicture(clean(row['Picture'])),
            advisees: [],
        };
    }).filter(f => f.firstName || f.lastName);

    // Link each award recipient to a faculty card where one exists; a former faculty record
    // marks the award as former, so awards.json's Former column is only needed for students.
    const byName = new Map(faculty.map(f => [`${f.firstName || ''} ${f.lastName || ''}`.trim(), f]));
    awardCategories.forEach(cat => {
        cat.awards.forEach(a => {
            a.faculty = byName.get(a.name) || null;
            if (a.faculty?.former) a.former = true;
        });
    });

    // Link student advisees to faculty cards
    if (studentData) {
        studentData.forEach(row => {
            const advisorName = clean(row['Advisor']);
            const coAdvisorName = clean(row['Co-Advisor']);
            const studentInfo = {
                firstName: clean(row['First Name']),
                lastName: clean(row['Last Name']),
                degree: clean(row['Degree']),
            };
            if (advisorName && byName.has(advisorName)) {
                byName.get(advisorName).advisees.push({ ...studentInfo, isCoAdvisor: false });
            }
            if (coAdvisorName && byName.has(coAdvisorName)) {
                byName.get(coAdvisorName).advisees.push({ ...studentInfo, isCoAdvisor: true });
            }
        });
    }

    // Map each interest string to the list of faculty who share it
    const interestIndex = new Map();
    faculty.forEach(f => {
        f.interests.forEach(interest => {
            if (!interestIndex.has(interest)) interestIndex.set(interest, []);
            interestIndex.get(interest).push(f);
        });
    });

    return { faculty, interestIndex, awardCategories, facultyByName: byName };
}

// Load public/students.json (grad students/alumni). facultyByName (from
// loadFaculty) links each student's Advisor to a faculty card where one
// exists, the same way awards.json links to faculty.
export async function loadStudents(facultyByName) {
    const base = import.meta.env.BASE_URL;
    const data = await fetchJson(`${base}students.json`);

    const facultySlugs = new Set(facultyByName ? Array.from(facultyByName.values()).map(f => f.slug || slugify(`${f.firstName} ${f.lastName}`.trim())) : []);
    const usedStudentSlugs = new Set();
    const topicIndex = new Map();

    const students = data.map((row, index) => {
        const firstName = clean(row['First Name']);
        const lastName = clean(row['Last Name']);
        const advisor = clean(row['Advisor']);
        const coAdvisor = clean(row['Co-Advisor']);
        const degree = clean(row['Degree']);
        const topics = parseInterests(row['Topics']);
        const honors = parseList(row['Honors & Awards']);
        const { phdYear, msYear, bsYear, gradYear } = parseDegreeYears(degree);

        const fullName = `${firstName || ''} ${lastName || ''}`.trim();
        let slug = slugify(fullName);
        if (facultySlugs.has(slug)) {
            slug = `${slug}-student`;
        } else if (usedStudentSlugs.has(slug)) {
            let counter = 2;
            while (usedStudentSlugs.has(`${slug}-${counter}`)) counter++;
            slug = `${slug}-${counter}`;
        }
        usedStudentSlugs.add(slug);

        const student = {
            id: `student-${index + 1}`,
            entryIndex: index,
            firstName,
            lastName,
            slug,
            advisor,
            coAdvisor,
            advisorFaculty: advisor ? (facultyByName?.get(advisor) || null) : null,
            coAdvisorFaculty: coAdvisor ? (facultyByName?.get(coAdvisor) || null) : null,
            degree,
            dissertationTitle: clean(row['Dissertation Title']),
            location: clean(row['Location']),
            phdYear,
            msYear,
            bsYear,
            gradYear,
            currentJob: clean(row['Current Job']),
            firstJob: clean(row['First Job']),
            internships: clean(row['Internships']),
            honors,
            topics,
            picture: normalizePicture(clean(row['Picture'])),
            website: normalizeUrl(clean(row['Website'])),
            linkedin: normalizeUrl(clean(row['LinkedIn'])),
            scholar: normalizeUrl(clean(row['Google Scholar'])),
            lastModified: clean(row['Last Modified']),
            lastVerified: clean(row['Last Verified']),
            verified: clean(row['Verified']) === 'Yes',
        };

        topics.forEach(topic => {
            if (!topicIndex.has(topic)) topicIndex.set(topic, []);
            topicIndex.get(topic).push(student);
        });

        return student;
    }).filter(s => s.firstName || s.lastName);

    return { students, topicIndex };
}

function parseDegreeYears(degreeStr) {
    if (!degreeStr) return { phdYear: '', msYear: '', bsYear: '', gradYear: '' };
    let phdYear = '';
    let msYear = '';
    let bsYear = '';
    let gradYear = '';
    for (const segment of degreeStr.split(',')) {
        const d = segment.trim();
        const m = d.match(/\x27?(\d{2,4})/);
        if (!m) continue;
        const year = m[1];
        const fullYear = year.length === 2 ? `${parseInt(year, 10) > 50 ? '19' : '20'}${year}` : year;
        const formatted = `${fullYear} ${year}`;
        if (/ph\.?d/i.test(d)) phdYear = formatted;
        else if (/\b(m\.?s|master)\b/i.test(d)) msYear = formatted;
        else if (/\b(b\.?s|bachelor)\b/i.test(d)) bsYear = formatted;
        gradYear = formatted;
    }
    return { phdYear, msYear, bsYear, gradYear };
}

const jsonFetchCache = new Map();
function fetchJson(url) {
    if (!jsonFetchCache.has(url)) {
        const promise = fetch(url)
            .then(res => {
                if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
                return res.json();
            })
            .catch(err => {
                jsonFetchCache.delete(url);
                throw err;
            });
        jsonFetchCache.set(url, promise);
    }
    return jsonFetchCache.get(url);
}

function recordsFromJson(value, source) {
    if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
        throw new Error(`Invalid ${source}: expected an array of objects`);
    }
    return value;
}

// Parse awards.json into: a name→awards map (for cards) and category-grouped
// awards (for the #awards view). Category order follows the JSON file's own order.
function parseAwards(data) {
    const awardsByName = new Map();
    const catMap = new Map(); // preserves first-seen category order

    data.forEach(row => {
        const name = clean(row['Name']);
        const award = clean(row['Award']);
        if (!name || !award) return;
        const entry = {
            name,
            category: clean(row['Category']),
            award,
            year: clean(row['Year']),
            former: (row['Former'] || '').trim().toLowerCase() === 'yes',
        };
        if (!awardsByName.has(name)) awardsByName.set(name, []);
        awardsByName.get(name).push(entry);
        if (!catMap.has(entry.category)) catMap.set(entry.category, []);
        catMap.get(entry.category).push(entry);
    });

    // sort each person's awards newest first
    awardsByName.forEach(list => list.sort((a, b) => (b.year || '').localeCompare(a.year || '')));

    const awardCategories = Array.from(catMap, ([category, awards]) => ({ category, awards }));
    return { awardsByName, awardCategories };
}

function deriveType(track, rank) {
    if (!track) return null;
    const t = track.toLowerCase().trim();
    if (t === 'emeritus' || t === 'retired') return 'Emeritus';
    if (t === 'affiliate') return 'Affiliate';
    if (t === 'staff') return 'Staff';
    if (t === 'teaching') return 'Teaching';
    if (t === 'tenured') return 'Tenured';
    if (t === 'tenure-track' || t === 'tenured-track') {
        if (rank && rank.toLowerCase() === 'assistant professor') return 'Tenure-Track';
        return 'Tenured';
    }
    return track; // fallback
}

function deriveCategory(rank) {
    if (!rank) return null;
    const r = rank.toLowerCase();
    if (r === 'professor') return 'Professor';
    if (r === 'associate professor') return 'Associate';
    if (r === 'assistant professor') return 'Assistant';
    return rank; // Instructor, Senior Instructor, Professor of Practice — keep as-is
}

function clean(val) {
    if (!val) return null;
    const trimmed = val.trim();
    return (trimmed === '' || trimmed.toLowerCase() === 'null') ? null : trimmed;
}

function normalizeUrl(url) {
    if (!url) return null;
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

// A "Picture" value is either an external hotlinked URL or a local
// relative asset path (e.g. "portraits/x.webp", written by
// scripts/fetch-portraits.ts) — the latter must NOT get an https:// prefix.
function normalizePicture(picture) {
    if (!picture) return null;
    if (/^https?:\/\//i.test(picture) || picture.startsWith('portraits/')) return picture;
    return `https://${picture}`;
}

function parseInterests(raw) {
    if (!raw || raw.trim().toLowerCase() === 'null') return [];
    return raw.split(',').map(s => s.trim()).filter(Boolean);
}

// Semicolon-separated free-text list (e.g. Honors & Awards, where a single entry
// like "Best Paper Award, VLHCC 2021" already contains a comma).
function parseList(raw) {
    if (!raw || raw.trim().toLowerCase() === 'null') return [];
    return raw.split(';').map(s => s.trim()).filter(Boolean);
}
