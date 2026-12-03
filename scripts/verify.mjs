import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './sources.mjs';
import { digest, titleCard } from './cards.mjs';
import { validateCatalog } from './catalog.mjs';

const catalog = path.join(root, 'public/catalog');
const manifest = JSON.parse(await readFile(path.join(catalog, 'index.json')));
const entries = [];
for (const category of manifest.categories) {
  const body = await readFile(path.join(catalog, category.file), 'utf8');
  assert.equal(category.file, category.id + '-' + digest(body) + '.json');
  const rows = JSON.parse(body);
  assert.equal(rows.filter(r => !r.parentId).length, category.collections);
  assert.equal(rows.filter(r => r.parentId).length, category.children);
  for (const r of rows) {
    assert.equal(r.category, category.id);
    const svg = await readFile(path.join(catalog, r.image), 'utf8');
    assert.equal(r.image, 'cards/' + digest(svg) + '.svg');
    assert.equal(svg, titleCard(r, category.title.zh));
    entries.push(r);
  }
}
const records = validateCatalog(entries);
const grani = records.get('side:1stact');
assert.equal(grani.title.en, "Grani and the Knights' Treasure");
assert.equal(grani.periods[0].end, Date.parse('2019-06-13T03:59:59+08:00')/1000);
assert.ok(grani.periods.some(p => p.kind === 'rerun' && p.end === Date.parse('2020-10-11T03:59:59+08:00')/1000));
const episode = records.get('main:main_17');
assert.equal(episode.periods[0].kind, 'permanent');
assert.equal(episode.periods[0].start, Date.parse('2026-05-01T12:00:00+08:00')/1000);
assert.equal(episode.periods[0].end, null);
const currentEvent = records.get('side:act56side');
assert.equal(currentEvent.periods[0].start, Date.parse('2026-12-02T12:00:00+08:00')/1000);
assert.equal(currentEvent.periods[0].end, Date.parse('2026-12-16T03:59:59+08:00')/1000);
assert.ok([...records.values()].filter(r => r.parentId === 'integrated:rogue_1').length >= 3);
const fallback = [...records.values()].find(r => manifest.defaultCategories.includes(r.category) && !r.title.en);
console.log('Verified files, parent links, CN stage dates, a rerun and multiple endings for', records.size, 'records.');
if (fallback) console.log('Chinese fallback example:', fallback.id, fallback.title.zh);
