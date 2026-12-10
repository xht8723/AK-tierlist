import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterArtwork, checkCatalogCoverage } from './pages-catalog.mjs';
import { waitForPagesArtifact } from '../.github/actions/wait-for-pages-artifact/wait.mjs';

test('Pages waits for the exact upload to appear in the run artifact list', async () => {
  const previous = { name: 'pages-1', id: 1 };
  const current = { name: 'pages-2', id: 2 };
  const listings = [[], [previous], [previous, current]];
  const waits = [];
  await waitForPagesArtifact(current.name, '2', () => ({ artifacts: listings.shift() }), ms => waits.push(ms));
  assert.deepEqual(waits, [1000, 2000]);
  assert.equal(listings.length, 0);
});

test('Pages stops waiting when an upload stays missing or its identity is ambiguous', async () => {
  const waits = [];
  await assert.rejects(waitForPagesArtifact('pages', '2', () => ({ artifacts: [] }), ms => waits.push(ms)), /still missing/);
  assert.equal(waits.reduce((sum, ms) => sum + ms, 0), 60000);
  for (const ids of [[1], [2, 3]]) {
    const list = () => ({ artifacts: ids.map(id => ({ name: 'pages', id })) });
    await assert.rejects(waitForPagesArtifact('pages', '2', list, assert.fail), /Unexpected artifact/);
  }
});

test('daily coverage allows new stories but catches large drops in any category', () => {
  const catalog = Array.from({ length: 30 }, (_, id) => ({ id: `side:event${id}`, category: 'side' }));
  assert.doesNotThrow(() => checkCatalogCoverage(catalog, [...catalog, { id: 'side:new', category: 'side' }]));
  assert.doesNotThrow(() => checkCatalogCoverage(catalog, catalog.slice(2)));
  assert.throws(() => checkCatalogCoverage(catalog, catalog.slice(3)), /3 of 30 story IDs disappeared/);
});

test('cover discovery uses only exact default-category story keys', () => {
  assert.equal(chapterArtwork({ key: 'act99side', category: 'side' }).url,
    'https://terra-log.org/images/chapters/act99side.webp');
  assert.equal(chapterArtwork({ key: '../other', category: 'side' }), null);
  assert.equal(chapterArtwork({ key: 'theme', category: 'integrated' }), null);
});
