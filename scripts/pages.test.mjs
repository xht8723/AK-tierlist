import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterArtwork, checkCatalogCoverage } from './pages-catalog.mjs';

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
