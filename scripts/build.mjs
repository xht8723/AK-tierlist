import { readFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { cache, root, sync, load, atomicWrite } from './sources.mjs';
import { buildCatalog, categories, defaults, validateCatalog } from './catalog.mjs';
import { titleCard, digest } from './cards.mjs';
import { catalogDirectory as output, previousCatalog, checkCatalogCoverage } from './pages-catalog.mjs';

const manifestPath = path.join(output, 'index.json');
const baseline = process.argv.includes('--pages') ? await previousCatalog() : null;
const pins = process.argv.includes('--locked') ? JSON.parse(await readFile(manifestPath, 'utf8')).sources : null;
const sources = process.argv.includes('--offline')
  ? pins ?? JSON.parse(await readFile(path.join(cache, 'sources.json'), 'utf8')) : await sync(pins, { allowMissingEnglish: Boolean(baseline) });
const [cn, en] = await Promise.all([load(sources.cn, 'cn'), sources.en && load(sources.en, 'en')]);
const { records, warnings } = buildCatalog(cn, en, Date.now() / 1000);
validateCatalog(records);
if (baseline) checkCatalogCoverage(baseline.records, records);
if (!en && baseline) {
  const translations = new Map(baseline.records.map(({ id, title }) => [id, title.en]));
  for (const record of records) record.title.en = translations.get(record.id) ?? null;
}
const grouped = Map.groupBy(records, record => record.category);

// These local examples are optional verification fixtures, never publishing inputs.
let examples = [];
try { examples = await readdir(path.join(root, 'event_cards')); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
const defaultCards = records.filter(r => defaults.includes(r.category));
const titles = examples.filter(f => /^\d+_.*\.jpg$/i.test(f)).map(f => f.replace(/^\d+_|\.jpg$/gi,''));
for (const title of titles) assert.equal(defaultCards.filter(r => r.title.zh === title).length, 1, title);

const manifest = { schemaVersion: 1, timeZone: 'Asia/Shanghai',
  sources: { ...sources, en: sources.en ?? baseline?.manifest.sources.en ?? null }, defaultCategories: defaults,
  artwork: 'Project-generated title cards', categories: [], warnings };
await mkdir(path.join(output, 'cards'), {recursive:true});
for (const [id, [zh, en]] of Object.entries(categories)) {
  const entries = grouped.get(id);
  assert.ok(entries?.length, 'Empty category ' + id);
  for (const record of entries) {
    const svg = titleCard(record, zh);
    record.image = 'cards/' + digest(svg) + '.svg';
    await atomicWrite(path.join(output, record.image), svg);
  }
  const body = JSON.stringify(entries) + '\n';
  const file = id + '-' + digest(body) + '.json';
  await atomicWrite(path.join(output, file), body);
  const collections = entries.filter(r => !r.parentId).length;
  manifest.categories.push({id, title:{zh,en}, file, collections, children:entries.length-collections});
}
// Publish the manifest last. Interrupted builds cannot invalidate a previous generation.
await atomicWrite(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`${defaultCards.length} default cards; ${records.length} total; ${titles.length} local examples matched.`);
if (titles.length) console.log('Additional CN stories:', defaultCards.filter(r=>!titles.includes(r.title.zh)).map(r=>r.title.zh).join(', '));
for (const warning of warnings) console.warn(warning);
