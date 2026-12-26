'use strict';
// Read-only tools the advisor model may call. Every value returned comes
// straight from schools.json, with the school's source links attached.

const fs = require('node:fs');
const path = require('node:path');

const REGION = {};
for (const s of 'CT ME MA NH RI VT NJ NY PA'.split(' ')) REGION[s] = 'northeast';
for (const s of 'IL IN IA KS MI MN MO NE ND OH SD WI'.split(' ')) REGION[s] = 'midwest';
for (const s of 'DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX'.split(' ')) REGION[s] = 'south';
for (const s of 'AZ CO ID MT NV NM UT WY AK CA HI OR WA'.split(' ')) REGION[s] = 'west';

// Same groups as SchoolQuery.MajorGroups in the Unity app.
const MAJORS = {
  cs: ['11'], eng: ['14', '15'], math: ['27', '40', '41'], bio: ['26'], health: ['51'],
  bus: ['52'], soc: ['45'], psych: ['42'], hum: ['05', '16', '23', '24', '38', '39', '54'],
  arts: ['50', '04'], comm: ['09', '10'], inter: ['30'],
};
const MAJOR_MIN_SHARE = 5;

// The Unity app's bundled data when the chatbot sits inside the app repo, else a local copy.
function defaultDataFile() {
  const candidates = [
    process.env.IVYMATCH_DATA,
    path.join(__dirname, '..', '..', 'Assets', 'StreamingAssets', 'schools.json'),
    path.join(__dirname, '..', 'data', 'schools.json'),
  ];
  return candidates.find((f) => f && fs.existsSync(f));
}

function loadSchools(file = defaultDataFile()) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).schools;
}

const norm = (t) => String(t ?? '').toLowerCase().replace(/[\s\p{P}]/gu, '');

function regionOf(s) {
  const m = /,\s*([A-Z]{2})\s*$/.exec(s.location || '');
  return m ? REGION[m[1]] ?? null : null;
}

function majorShare(s, key) {
  const cips = MAJORS[key];
  const rows = s.majors?.bachelor;
  if (!cips || !rows || rows.length === 0) return null;
  return rows.filter((r) => cips.includes(r.cip)).reduce((a, r) => a + (r.pct ?? 0), 0);
}

function summary(s, major) {
  const out = {
    id: s.id, name: s.name, nameKo: s.nameKo, location: s.location, status: s.status,
    cycle: s.cycle,
    rateOverall: s.stats?.rateOverall ?? null,
    costOfAttendance: s.cost?.costOfAttendance ?? null,
    testPolicy: s.admissions?.testPolicy ?? null,
    needBlindIntl: s.cost?.needBlindIntl ?? null,
    meetsFullNeedIntl: s.cost?.meetsFullNeedIntl ?? null,
  };
  if (major) out.majorShare = majorShare(s, major);
  return out;
}

function findSchool(schools, text) {
  const q = norm(text);
  if (!q) return null;
  return schools.find((s) => [s.id, s.name, s.nameKo, s.abbr].some((v) => norm(v) === q))
    ?? schools.find((s) => [s.id, s.name, s.nameKo, s.abbr].some((v) => v && norm(v).includes(q)))
    ?? null;
}

// Filters mirror the app: a school with a null field is dropped while that filter is on,
// and counted in hiddenForMissingData so the model can say so instead of guessing.
function searchSchools(schools, a = {}) {
  let hidden = 0;
  const keep = [];
  for (const s of schools) {
    if (a.text) {
      const q = norm(a.text);
      if (![s.id, s.name, s.nameKo, s.abbr, s.location].some((v) => v && norm(v).includes(q))) continue;
    }
    if (a.type && s.type !== a.type) continue;
    if (a.group && s.group !== a.group) continue;
    if (a.region && regionOf(s) !== a.region) continue;
    const checks = [];
    if (a.maxRate != null) checks.push(s.stats?.rateOverall == null ? null : s.stats.rateOverall <= a.maxRate);
    if (a.minRate != null) checks.push(s.stats?.rateOverall == null ? null : s.stats.rateOverall >= a.minRate);
    if (a.maxCost != null) checks.push(s.cost?.costOfAttendance == null ? null : s.cost.costOfAttendance <= a.maxCost);
    if (a.testPolicy) checks.push(s.admissions?.testPolicy == null ? null : s.admissions.testPolicy === a.testPolicy);
    if (a.needBlindIntl) checks.push(s.cost?.needBlindIntl == null ? null : s.cost.needBlindIntl === true);
    if (a.meetsFullNeedIntl) checks.push(s.cost?.meetsFullNeedIntl == null ? null : s.cost.meetsFullNeedIntl === true);
    if (a.major) {
      const share = majorShare(s, a.major);
      checks.push(share == null ? null : share >= MAJOR_MIN_SHARE);
    }
    if (checks.includes(false)) continue;
    if (checks.includes(null)) { hidden++; continue; }
    keep.push(s);
  }
  const sorters = {
    rate: (x, y) => x.stats.rateOverall - y.stats.rateOverall,
    cost: (x, y) => (x.cost?.costOfAttendance ?? Infinity) - (y.cost?.costOfAttendance ?? Infinity),
    major: (x, y) => majorShare(y, a.major) - majorShare(x, a.major),
  };
  const sortKey = a.sort ?? (a.major ? 'major' : null);
  if (sortKey && sorters[sortKey]) keep.sort(sorters[sortKey]);
  const limit = Math.min(Math.max(a.limit ?? 10, 1), 50);
  return {
    matched: keep.length,
    hiddenForMissingData: hidden,
    schools: keep.slice(0, limit).map((s) => summary(s, a.major)),
  };
}

const SECTIONS = ['stats', 'admissions', 'cost', 'intl', 'majors'];

function getSchool(schools, a = {}) {
  const s = findSchool(schools, a.school);
  if (!s) return { error: `No school matching "${a.school}" in IvyMatch's 50 schools.` };
  const want = (a.sections && a.sections.length ? a.sections : SECTIONS).filter((x) => SECTIONS.includes(x));
  const out = {
    id: s.id, name: s.name, nameKo: s.nameKo, location: s.location, type: s.type,
    cycle: s.cycle, status: s.status, verifiedAt: s.verifiedAt, undergradCount: s.undergradCount,
  };
  for (const k of want) out[k] = s[k] ?? null;
  out.sources = s.sources ?? [];
  return out;
}

// Tool schemas in the shape LLM tool-use APIs expect (name, description, input_schema).
const TOOL_DEFS = [
  {
    name: 'search_schools',
    description: 'Filter IvyMatch\'s 50 US colleges. Returns matching schools with acceptance rate, cost and aid flags. Schools missing data for an active filter are left out and counted in hiddenForMissingData.',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Part of a school name (English or Korean), abbreviation, city or state' },
        type: { type: 'string', enum: ['private', 'public'] },
        group: { type: 'string', enum: ['ivy', 'ivy-plus', 'top50'], description: 'ivy = the 8 Ivy League schools, ivy-plus = 7 peers like MIT and Stanford, top50 = the rest' },
        region: { type: 'string', enum: ['northeast', 'midwest', 'south', 'west'] },
        maxRate: { type: 'number', description: 'Max overall acceptance rate in percent' },
        minRate: { type: 'number', description: 'Min overall acceptance rate in percent' },
        maxCost: { type: 'number', description: 'Max yearly cost of attendance in USD' },
        testPolicy: { type: 'string', enum: ['required', 'optional', 'blind', 'flexible'] },
        needBlindIntl: { type: 'boolean', description: 'Only schools need-blind for international students' },
        meetsFullNeedIntl: { type: 'boolean', description: 'Only schools meeting full need for international students' },
        major: { type: 'string', enum: Object.keys(MAJORS), description: 'Field with at least 5% of bachelor\'s degrees' },
        sort: { type: 'string', enum: ['rate', 'cost', 'major'] },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: 'get_school',
    description: 'Full verified record for one school: stats, deadlines, test policy, cost, international aid, majors, and source URLs.',
    input_schema: {
      type: 'object',
      properties: {
        school: { type: 'string', description: 'School name, Korean name, abbreviation or id' },
        sections: { type: 'array', items: { type: 'string', enum: SECTIONS } },
      },
      required: ['school'],
    },
  },
];

function runTool(schools, name, input) {
  if (name === 'search_schools') return searchSchools(schools, input);
  if (name === 'get_school') return getSchool(schools, input);
  return { error: `Unknown tool ${name}` };
}

module.exports = { loadSchools, findSchool, searchSchools, getSchool, runTool, TOOL_DEFS, regionOf, majorShare };
