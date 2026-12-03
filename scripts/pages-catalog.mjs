import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cache, root } from './sources.mjs';

export const catalogDirectory = path.join(root, 'public/catalog');
export const pagesState = path.join(cache, 'pages');

export async function readCatalog(directory = catalogDirectory) {
  const manifest = JSON.parse(await readFile(path.join(directory, 'index.json'), 'utf8'));
  const categories = await Promise.all(manifest.categories.map(async ({ file }) =>
    JSON.parse(await readFile(path.join(directory, file), 'utf8'))));
  return { manifest, records: categories.flat() };
}

export async function previousCatalog() {
  try {
    return JSON.parse(await readFile(path.join(pagesState, 'catalog.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return readCatalog();
  }
}

export function checkCatalogCoverage(previous, records) {
  const currentIds = new Set(records.map(({ id }) => id));
  for (const [category, old] of Map.groupBy(previous, ({ category }) => category)) {
    const missing = old.filter(({ id }) => !currentIds.has(id));
    if (missing.length >= Math.max(3, Math.ceil(old.length / 10))) {
      throw new Error(`Catalog coverage check failed for ${category}: ${missing.length} of ${old.length} story IDs disappeared. ` +
        `Examples: ${missing.slice(0, 5).map(({ id }) => id).join(', ')}`);
    }
  }
}

export function chapterArtwork({ key, category }) {
  if (!['main', 'side', 'vignette'].includes(category) || !/^[a-z0-9_]+$/i.test(key)) return null;
  return {
    source: 'terra-log',
    page: `https://terra-log.org/en/chapters/${key}`,
    url: `https://terra-log.org/images/chapters/${key}.webp`,
    mediaType: 'image/webp',
  };
}
