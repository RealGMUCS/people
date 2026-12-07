// @ts-nocheck
// Pure analytics helpers for the student directory.
import { isGmuInstitution } from './common.ts';

const ACADEMIA_ROLES = ['professor', 'prof.', 'prof ', 'postdoc', 'postdoctoral', 'faculty', 'lecturer', 'instructor', 'tenure'];
const ACADEMIA_INSTS = ['university', 'college', 'univ', 'tu delft', 'eth zurich', 'epfl', 'mit ', 'stanford'];
const GOV_LAB_RE = /\b(?:nasa|jpl|jet propulsion laboratory|oak ridge|ornl|national lab|national laboratory|mitre|rand corp|rand corporation|nih|dod|navy|naval|air force|army|defense|darpa|nist|sandia|argonne|llnl|lanl|pnnl|inl|lbl|lawrence livermore|lawrence berkeley|los alamos|pacific northwest|fermilab|slac|nrel|brookhaven|nrl|cisa|usda|usgs|fda|epa|department of defense|department of energy|department of state|department of homeland security|dept of defense|government)\b/i;

export function isAcademiaJob(text) {
    if (!text) return false;
    const t = text.toLowerCase();
    if (ACADEMIA_ROLES.some(r => t.includes(r))) return true;
    if (ACADEMIA_INSTS.some(i => t.includes(i)) && (t.includes('researcher') || t.includes('fellow') || t.includes('scholar'))) return true;
    return false;
}

export function isGovLabJob(text) {
    return Boolean(text && GOV_LAB_RE.test(text));
}

export function isIndustryJob(text) {
    if (!text) return false;
    return !isAcademiaJob(text) && !isGovLabJob(text);
}

export function isGmuFacultyJob(job) {
    if (!job || !isGmuInstitution(job)) return false;
    const j = job.toLowerCase();
    return j.includes('professor') || j.includes('prof') || j.includes('faculty') || j.includes('lecturer') || j.includes('instructor');
}

function nameKey(first, last) {
    const full = `${first || ''} ${last || ''}`.toLowerCase();
    if (full.includes('samudio')) return 'samudio';
    return full.replace(/[^a-z]/g, '');
}

export function getGmuAlumniFaculty(studentsSubset, allFaculty, allStudents) {
    const list = [];
    const seen = new Set();
    const studentKeys = new Set(studentsSubset.map(s => nameKey(s.firstName, s.lastName)));

    allFaculty.forEach(f => {
        if (isGmuInstitution(f.phdFrom)) {
            const key = nameKey(f.firstName, f.lastName);
            if (studentKeys.has(key) || studentsSubset.length === allStudents.length) {
                if (!seen.has(key)) {
                    seen.add(key);
                    list.push({
                        name: `${f.firstName || ''} ${f.lastName || ''}`.trim(),
                        role: `${f.rank || f.category || 'Faculty'}, GMU CS`,
                    });
                }
            }
        }
    });

    studentsSubset.forEach(s => {
        const cur = s.currentJob || '';
        const fst = s.firstJob || '';
        if (isGmuFacultyJob(cur) || isGmuFacultyJob(fst)) {
            const key = nameKey(s.firstName, s.lastName);
            if (!seen.has(key)) {
                seen.add(key);
                list.push({
                    name: `${s.firstName || ''} ${s.lastName || ''}`.trim(),
                    role: cur || fst,
                });
            }
        }
    });

    return list.sort((a, b) => a.name.localeCompare(b.name));
}

export function extractOrg(text) {
    if (!text) return null;
    let part = text.includes(',') ? text.split(',').slice(1).join(',').trim() : text.trim();
    part = part.replace(/\(.*?\)/g, '').trim();
    return part || null;
}

export function topCounts(items, limit) {
    const counts = new Map();
    items.forEach(item => {
        if (!item) return;
        counts.set(item, (counts.get(item) || 0) + 1);
    });
    return Array.from(counts, ([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
        .slice(0, limit);
}
