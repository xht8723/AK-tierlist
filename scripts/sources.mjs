import { execFile } from 'node:child_process';
import { access, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const cache = path.join(root, '.catalog-cache');
const sources = {
  cn: ['Kengxxiao/ArknightsGameData', 'master', 'zh_CN'],
  en: ['ArknightsAssets/ArknightsGamedata', 'master', 'en'],
};
const shared = ['story_review', 'activity', 'character', 'roguelike_topic', 'sandbox_perm',
  'story_review_meta', 'roguelike', 'sandbox', 'uniequip'];
const tables = {cn: [...shared, 'zone', 'stage', 'story', 'handbook_info'], en: shared};
const git = promisify(execFile);

export async function atomicWrite(file, body) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, body);
    await rename(temp, file);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

function revisionHash(sha, source) {
  if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha)) throw new Error('Invalid source revision for ' + source);
  return sha;
}

async function branchRevision(repo, branch) {
  const { stdout } = await git('git', ['-c', 'credential.helper=', 'ls-remote', '--exit-code',
    `https://github.com/${repo}.git`, `refs/heads/${branch}`], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 30000, windowsHide: true,
  });
  return stdout.split(/\s+/, 1)[0];
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`${response.status} while fetching ${url}`);
  return response;
}

export async function sync(pins, { allowMissingEnglish = false } = {}) {
  await mkdir(cache, { recursive: true });
  const revisions = {};
  for (const [lang, [repo, branch, locale]] of Object.entries(sources)) {
    try {
      const sha = revisionHash(pins ? pins[lang]?.sha : await branchRevision(repo, branch), repo);
      const dir = path.join(cache, sha);
      await mkdir(dir, { recursive: true });
      for (const table of tables[lang]) {
        const filename = table + '_table.json';
        const file = path.join(dir, filename);
        try { await access(file); continue; } catch (error) { if (error.code !== 'ENOENT') throw error; }
        const url = `https://raw.githubusercontent.com/${repo}/${sha}/${locale}/gamedata/excel/${filename}`;
        const body = await (await download(url)).text();
        JSON.parse(body);
        await atomicWrite(file, body);
      }
      revisions[lang] = { repo, sha, locale };
    } catch (error) {
      if (lang !== 'en' || pins || !allowMissingEnglish) throw error;
      console.warn('English update unavailable. Keeping translations from the previous catalog. ' + error.message);
      revisions.en = null;
    }
  }
  await atomicWrite(path.join(cache, 'sources.json'), JSON.stringify(revisions));
  return revisions;
}

export async function load(revision, lang) {
  const sha = revisionHash(revision?.sha, lang);
  const data = {};
  for (const name of tables[lang]) {
    const file = path.join(cache, sha, name + '_table.json');
    data[name] = JSON.parse(await readFile(file, 'utf8'));
  }
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await sync();
