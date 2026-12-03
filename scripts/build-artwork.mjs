import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, root } from './sources.mjs';
import { chapterArtwork, readCatalog } from './pages-catalog.mjs';
import { completeWebp } from './webp.mjs';

const output = path.join(root, 'public/catalog/artwork');
const manifestPath = path.join(output, 'index.json');
const catalog = JSON.parse(await readFile(path.join(root, 'data/artwork-sources.json'), 'utf8'));
const discover = process.argv.includes('--discover');
const layoutVersion = 2;
const maximumSourceBytes = 8 * 1024 * 1024;
const resize = "scale=w='min(720,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease,setsar=1";
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const isThumbnailName = name => typeof name === 'string' && /^[a-f0-9]{20}\.webp$/.test(name);

async function readPrevious() {
  try {
    const data = JSON.parse(await readFile(manifestPath, 'utf8'));
    return data?.layoutVersion === layoutVersion ? data.thumbnails ?? {} : {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

async function download(source) {
  const url = new URL(source.url);
  if (url.protocol !== 'https:') throw new Error('An HTTPS image URL is required');
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!source.sha256 && (response.url !== url.href || response.headers.get('content-type')?.split(';')[0] !== source.mediaType)) {
    throw new Error('Exact image file not available');
  }
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    let chunk;
    while (!(chunk = await reader.read()).done) {
      total += chunk.value.byteLength;
      if (total > maximumSourceBytes) throw new Error('Image exceeds the source size limit');
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = Buffer.concat(chunks, total);
  if (source.sha256 && hash(bytes) !== source.sha256) throw new Error('Source content changed since verification');
  return bytes;
}

function thumbnail(bytes) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1',
      '-i', 'pipe:0', '-map', '0:v:0', '-vf', resize, '-frames:v', '1',
      '-an', '-c:v', 'libwebp', '-quality', '82', '-f', 'webp', 'pipe:1',
    ], { windowsHide: true, timeout: 30000 });
    const result = [];
    const errors = [];
    ffmpeg.stdout.on('data', bytes => result.push(bytes));
    ffmpeg.stderr.on('data', bytes => errors.push(bytes));
    ffmpeg.stdin.on('error', () => {}); // The subprocess supplies the meaningful error below.
    ffmpeg.on('error', reject);
    ffmpeg.on('close', status => {
      const image = status === 0 ? completeWebp(Buffer.concat(result)) : null;
      if (image) resolve(image);
      else reject(new Error(Buffer.concat(errors).toString().trim() || 'FFmpeg did not return a complete WebP image'));
    });
    ffmpeg.stdin.end(bytes);
  });
}

async function prepare(entry, previous) {
  const sources = [entry.preferred, ...(entry.alternates ?? [])].filter(Boolean);
  const cachedSource = previous && sources.find(source => source.sha256 ? source.sha256 === previous.sourceHash : source.url === previous.url);
  if (cachedSource && isThumbnailName(previous.file)) {
    try {
      const bytes = await readFile(path.join(output, previous.file));
      if (hash(bytes).slice(0, 20) + '.webp' === previous.file) {
        const image = completeWebp(bytes);
        if (image) {
          const file = image === bytes ? previous.file : hash(image).slice(0, 20) + '.webp';
          if (file !== previous.file) await atomicWrite(path.join(output, file), image);
          return { file, source: cachedSource.source, sourceHash: previous.sourceHash, url: cachedSource.url, page: cachedSource.page };
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  for (const source of sources) {
    try {
      const bytes = await download(source);
      const image = await thumbnail(bytes);
      const file = hash(image).slice(0, 20) + '.webp';
      await atomicWrite(path.join(output, file), image);
      return { file, source: source.source, sourceHash: source.sha256 ?? hash(bytes), url: source.url, page: source.page };
    } catch (error) {
      if (error.code === 'ENOENT') throw error;
      console.warn(entry.id + ' (' + source.source + '): ' + error.message);
    }
  }
  return null;
}

await mkdir(output, { recursive: true });
const previous = await readPrevious();
let entries = catalog.entries;
if (discover) {
  const curated = new Map(entries.map(entry => [entry.id, entry]));
  const { records } = await readCatalog();
  entries = records.flatMap(record => {
    if (curated.has(record.id)) return [curated.get(record.id)];
    const preferred = chapterArtwork(record);
    return preferred ? [{ id: record.id, preferred }] : [];
  });
}
const ready = new Map();
let cursor = 0;
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let entry = entries[cursor++]; entry; entry = entries[cursor++]) {
    const result = await prepare(entry, previous[entry.id]);
    if (result) ready.set(entry.id, result);
  }
}));
const thumbnails = Object.fromEntries(entries.filter(entry => ready.has(entry.id))
  .map(entry => [entry.id, ready.get(entry.id)]));
await atomicWrite(manifestPath, JSON.stringify({ layoutVersion, thumbnails }, null, 2) + '\n');
console.log(`${ready.size} of ${entries.length} story thumbnails prepared.`);
if (ready.size < entries.length && !discover) process.exitCode = 1;
