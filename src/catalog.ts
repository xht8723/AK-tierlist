import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Manifest, Story } from './model';

const catalogURL = new URL(import.meta.env.BASE_URL + 'catalog/', document.baseURI);
export const storyImage = (story: Story, useTitleCard = false) =>
  new URL(story.cover && !useTitleCard ? 'artwork/' + story.cover : story.image, catalogURL).href;

async function getJSON<T>(file: string, signal: AbortSignal): Promise<T> {
  const cache = file.endsWith('index.json') ? 'no-cache' : 'default';
  const response = await fetch(new URL(file, catalogURL), { cache, signal });
  if (!response.ok) throw new Error('Catalog request returned ' + response.status);
  return response.json() as Promise<T>;
}

export function useCatalog() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [categories, setCategories] = useState<Record<string, Story[]>>({});
  const loadedFiles = useRef(new Set<string>());
  const [covers, setCovers] = useState(new Map<string, string>());
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    getJSON<{ thumbnails: Record<string, { file: string }> }>('artwork/index.json', request.signal).then(artwork => {
      const files = new Map(Object.entries(artwork.thumbnails)
        .filter(([, entry]) => typeof entry?.file === 'string' && /^[a-f0-9]{20}\.webp$/.test(entry.file))
        .map(([id, entry]) => [id, entry.file]));
      if (!request.signal.aborted) setCovers(files);
    }).catch(() => {
      if (!request.signal.aborted) setCovers(new Map());
    });

    getJSON<Manifest>('index.json', request.signal).then(async index => {
      const defaults = index.categories.filter(category => index.defaultCategories.includes(category.id));
      const entries = await Promise.all(defaults
        .map(async category => [category.id, await getJSON<Story[]>(category.file, request.signal)] as const));
      if (request.signal.aborted) return;
      loadedFiles.current = new Set(defaults.map(category => category.file));
      setCategories(Object.fromEntries(entries));
      setManifest(index);
    }).catch(() => {
      if (!request.signal.aborted) setError(true);
    });
    return () => request.abort();
  }, [attempt]);

  function retry() {
    setError(false);
    setAttempt(value => value + 1);
  }

  const loadScope = useCallback(async (ids: Set<string>, signal: AbortSignal) => {
    if (!manifest || signal.aborted) return;
    const files = loadedFiles.current;
    await Promise.all(manifest.categories.filter(({ id, file }) => ids.has(id) && !files.has(file))
      .map(async ({ id, file }) => {
        const stories = await getJSON<Story[]>(file, signal);
        if (signal.aborted || files.has(file)) return;
        files.add(file);
        setCategories(previous => ({ ...previous, [id]: stories }));
      }));
  }, [manifest]);

  const illustrated = useMemo(() => Object.fromEntries(Object.entries(categories).map(([id, stories]) => [
    id, stories.map(story => covers.has(story.id) ? { ...story, cover: covers.get(story.id) } : story),
  ])), [categories, covers]);
  return { manifest, categories: illustrated, error, retry, loadScope };
}
