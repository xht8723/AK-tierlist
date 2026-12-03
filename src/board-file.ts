import { defaultTierName, grades, initialTiers } from './model.ts';
import type { RankingLevel, Tier, TierLabel } from './model.ts';

export const boardKey = 'ak-tierlist.board';
export const maxBoardBytes = 4 * 1024 * 1024;
const schema = 'arknights-story-tier-list';

export type SavedBoard = {
  format: typeof schema;
  version: 1;
  tiers: Tier[];
  newStoryIds: string[];
  categories: string[];
  level: RankingLevel;
  exportPreferences: { showDates: boolean };
};

export function newBoard(defaultCategories: string[]): SavedBoard {
  return {
    format: schema,
    version: 1,
    tiers: initialTiers(),
    newStoryIds: [],
    categories: [...defaultCategories],
    level: 'collection',
    exportPreferences: { showDates: true },
  };
}

export class BoardFileError extends Error {
  readonly kind: 'invalid' | 'version';

  constructor(kind: 'invalid' | 'version') {
    super('Board file is ' + kind);
    this.kind = kind;
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !/\s/.test(value);
}

function uniqueIds(list: unknown): string[] {
  if (!Array.isArray(list) || !list.every(validId) || new Set(list).size !== list.length) {
    throw new BoardFileError('invalid');
  }
  return list;
}

function validDefaultLabel(value: unknown): value is TierLabel {
  return (typeof value === 'string' && grades.some(grade => grade === value)) ||
    (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);
}

export function decodeBoard(text: string): SavedBoard {
  if (text.length > maxBoardBytes) throw new BoardFileError('invalid');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BoardFileError('invalid');
  }
  if (!object(raw) || raw.format !== schema || !Number.isInteger(raw.version)) throw new BoardFileError('invalid');
  // When a new version is introduced, migrate older versions before validating today's shape.
  if (raw.version !== 1) throw new BoardFileError('version');
  const { categories, level, exportPreferences, newStoryIds } = raw;
  if (!Array.isArray(raw.tiers) || (level !== 'collection' && level !== 'individual') ||
      !object(exportPreferences) || typeof exportPreferences.showDates !== 'boolean') throw new BoardFileError('invalid');
  const tierIds = new Set<string>();
  const storyIds = new Set<string>();
  const tiers: Tier[] = raw.tiers.map((tier: unknown) => {
    if (!object(tier)) throw new BoardFileError('invalid');
    const { id, name, color, defaultLabel } = tier;
    if (!validId(id) || id === 'pool' || tierIds.has(id) || typeof name !== 'string' || !name.trim() ||
        name.length > 48 || typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) throw new BoardFileError('invalid');
    tierIds.add(id);
    const stories = uniqueIds(tier.stories);
    for (const storyId of stories) {
      if (storyIds.has(storyId)) throw new BoardFileError('invalid');
      storyIds.add(storyId);
    }
    const clean = { id, name, color, stories };
    if (defaultLabel === undefined) return clean;
    if (!validDefaultLabel(defaultLabel) || name !== defaultTierName(defaultLabel, 'en')) throw new BoardFileError('invalid');
    return { ...clean, defaultLabel };
  });
  const chosen = uniqueIds(categories);
  if (chosen.length === 0) throw new BoardFileError('invalid');
  return {
    format: schema, version: 1, tiers, categories: chosen, level,
    newStoryIds: newStoryIds === undefined ? [] : uniqueIds(newStoryIds),
    exportPreferences: { showDates: exportPreferences.showDates },
  };
}

export function encodeBoard(board: SavedBoard) {
  return JSON.stringify(board, null, 2) + '\n';
}
