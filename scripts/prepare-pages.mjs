import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite } from './sources.mjs';
import { catalogDirectory, pagesState, previousCatalog, readCatalog } from './pages-catalog.mjs';

const previous = await previousCatalog();
const { manifest, records } = await readCatalog();
const artwork = await readFile(path.join(catalogDirectory, 'artwork/index.json'), 'utf8');
delete manifest.publication;
const fingerprint = createHash('sha256').update(JSON.stringify(manifest)).update(artwork).digest('hex');
const updatedAt = previous.fingerprint === fingerprint ? previous.manifest.publication?.updatedAt : undefined;
const repo = process.env.GITHUB_REPOSITORY;
if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('GITHUB_REPOSITORY must specify the Pages repository');
const workflows = new URL(`${repo}/actions/workflows/pages.yml`, 'https://github.com/');
manifest.publication = { updatedAt: updatedAt ?? new Date().toISOString(), workflow: workflows.href };

await mkdir(pagesState, { recursive: true });
await atomicWrite(path.join(pagesState, 'candidate.json'), JSON.stringify({ manifest, records, fingerprint }));
await atomicWrite(path.join(catalogDirectory, 'index.json'), JSON.stringify(manifest, null, 2) + '\n');

const thumbnailCount = Object.keys(JSON.parse(artwork).thumbnails).length;
const summary = `### Catalog update\n\n- CN revision: \`${manifest.sources.cn.sha}\`\n` +
  `- EN revision: \`${manifest.sources.en?.sha ?? 'unavailable'}\`\n` +
  `- Stories: ${records.length}\n- Artwork thumbnails: ${thumbnailCount}\n- Catalog warnings: ${manifest.warnings.length}\n`;
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
