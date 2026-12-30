const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createRadarCatalog, validateRadarArchive, isRadarDate } = require('../app/radar/edition-catalog.ts');
const { markers, check } = require('../scripts/verify-radar-publication.cjs');
const editions = require('../app/radar/editions.json');
const latest = createRadarCatalog(editions).latest;
const copy = () => structuredClone(editions);
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('archive valid; latest independent of JSON order; archive not mutated', () => {
  const original = JSON.stringify(editions);
  const shuffled = [...editions].reverse();
  const catalog = createRadarCatalog(shuffled);
  assert.equal(catalog.latest.date, latest.date);
  assert.equal(catalog.latest, latest);
  assert.deepEqual(catalog.ordered.map(e => e.date), [...editions.map(e => e.date)].sort().reverse());
  assert.equal(JSON.stringify(editions), original);
  assert.equal(shuffled[0].date, editions.at(-1).date);
});

test('historical selection returns entire report, including original charts/actions; exact PDF never falls back', () => {
  const catalog = createRadarCatalog(editions);
  for (const entry of editions) {
    assert.strictEqual(catalog.display(entry.date), entry);
    assert.strictEqual(catalog.exact(entry.date), entry);
    assert.deepEqual(catalog.exact(entry.date), entry);
  }
  const absent = '2099-01-01'; // Reserved test date; never add a fake public edition.
  assert.equal(editions.some(e => e.date === absent), false);
  assert.equal(catalog.exact(absent), undefined);
  assert.equal(catalog.exact('not-a-date'), undefined);
  assert.equal(catalog.exact(undefined), undefined);
  assert.equal(catalog.display(undefined), catalog.latest);
  assert.equal(catalog.display('not-a-date'), catalog.latest);
  assert.equal(catalog.display(absent), catalog.latest);
});

test('actual date validation rejects duplicates and impossible dates; leap day supported', () => {
  assert.equal(isRadarDate('2028-02-29'), true);
  for (const date of ['2026-02-29','2026-02-30','2026-13-01','2026-1-01','2026-12-00',null,[]]) assert.equal(isRadarDate(date), false);
  assert.throws(() => validateRadarArchive([...copy(), structuredClone(latest)]), /duplicada/);
  assert.throws(() => validateRadarArchive([]), /editions/);
  const invalid = copy(); invalid[0].date = '2026-02-30';
  assert.throws(() => validateRadarArchive(invalid), /date/);
});

test('new incomplete data, sources, analysis, actions and chart structures block build', () => {
  const cases = [
    [e=>e.title='', /title/],
    [e=>e.lead='', /lead/],
    [e=>e.freight='', /freight/],
    [e=>e.data=[], /data/],
    [e=>e.data[0].pop(), /data/],
    [e=>e.data[0][5]='http://example.test', /data/],
    [e=>e.actions=[], /actions/],
    [e=>delete e.analysis, /analysis/],
    [e=>e.analysis[0].paragraphs=[], /analysis/],
    [e=>delete e.charts, /charts/],
    [e=>e.charts[0].source='', /charts/],
    [e=>e.charts[0].rows=[{label:'x',value:1}], /charts/],
    [e=>e.charts[0].rows[0].value=Infinity, /charts/],
    [e=>e.charts[0].rows[0].label='x'.repeat(56), /charts/],
  ];
  for (const [mutate, message] of cases) {
    const entry = structuredClone(latest); entry.date = '2099-12-31';
    mutate(entry);
    assert.throws(() => validateRadarArchive([...copy(),entry]), message);
  }
});

test('legacy editions without analysis/charts are not fabricated or removed', () => {
  const catalog = createRadarCatalog(editions);
  for (const date of ['2026-12-21','2026-12-22']) {
    const archived = catalog.exact(date);
    assert.ok(archived);
    assert.strictEqual(archived, editions.find(e => e.date===date));
  }
});

test('homepage, Radar and exact PDF use catalog; analytics and renderer entry points stay intact', () => {
  assert.match(read('app/page.tsx'), /radarCatalog\.latest/);
  assert.match(read('app/page.tsx'), /data-mce-radar-day=\{e\.date\}/);
  assert.match(read('app/radar/page.tsx'), /radarCatalog\.display\(day\)/);
  assert.match(read('app/radar/page.tsx'), /radarCatalog\.ordered\.map/);
  assert.match(read('app/radar/page.tsx'), /<Actions day=\{e\.date\}/);
  assert.match(read('app/api/radar/pdf/route.ts'), /radarCatalog\.exact\(input\.day\)/);
  assert.match(read('app/api/radar/pdf/route.ts'), /renderReport\(edition\)/);
  assert.match(read('app/api/radar/pdf/route.ts'), /private, no-store/);
  assert.match(read('app/radar/Actions.tsx'), /radar_pdf_download/);
  assert.match(read('app/radar/Actions.tsx'), /generate_lead/);
  assert.match(read('app/radar/Actions.tsx'), /analyticsPage\(\{edition:day\}\)/);
});

test('public smoke check requires both canonical and fresh responses to match exact edition', async () => {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push({url,options});
    return new Response('<aside data-mce-radar-day="2026-12-29"></aside>',{headers:{'content-type':'text/html'}});
  };
  const good = await check('2026-12-29',fetcher,1);
  assert.equal(good.ok,true);
  assert.equal(requests.length,4);
  assert.equal(requests.filter(r=>r.url.searchParams.has('_mce_check')).length,2);
  const stale = await check('2026-12-29',async url => new Response('<aside data-mce-radar-day="'+(url.searchParams.has('_mce_check')?'2026-12-29':'2026-12-27')+'"></aside>',{headers:{'content-type':'text/html'}}));
  assert.equal(stale.ok,false);
  assert.equal(stale.checks.filter(x=>!x.ok).length,2);
  assert.deepEqual(markers('<i data-mce-radar-day="2026-12-29"><b data-mce-radar-day="2026-12-29">'), ['2026-12-29']);
  assert.equal((await check('2026-12-29',async()=>new Response('blocked',{status:403}))).ok,false);
});
