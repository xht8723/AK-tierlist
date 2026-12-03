import { copy } from './locale.ts';
import type { Language } from './locale.ts';

export type Period = {
  kind: 'original' | 'rerun' | 'permanent' | 'release';
  start: number | null;
  end: number | null;
  source: string;
};

export type Story = {
  id: string;
  category: string;
  parentId: string | null;
  title: { zh: string; en: string | null };
  periods: Period[];
  image: string;
  cover?: string;
};

export type Category = {
  id: string;
  title: { zh: string; en: string };
  file: string;
  collections: number;
  children: number;
};

export type Manifest = {
  timeZone: string;
  defaultCategories: string[];
  categories: Category[];
  sources: { cn: { repo: string; sha: string; locale: string } };
  publication?: { updatedAt: string; workflow: string };
};

export const grades = ['S', 'A', 'B', 'C', 'D', 'E'] as const;
export type TierLabel = typeof grades[number] | number;
export type Tier = { id: string; name: string; defaultLabel?: TierLabel; color: string; stories: string[] };
export type RankingLevel = 'collection' | 'individual';
export type Drop = { tierId: string; anchor?: string; after?: boolean };

export const tierColors = ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f', '#222831'];
export const categoryColors: Record<string, string> = {
  main: '#dd976c', side: '#dfbd79', vignette: '#b5a0d9', operator: '#70bea9',
  module: '#83b5d9', integrated: '#c3a077', reclamation: '#a8c577', archive: '#d891a6', special: '#a6b4d6',
};

export function tierInk(hex: string) {
  const channels = hex.slice(1).match(/../g) ?? [];
  const luminance = channels.reduce((value, channel, index) => {
    const sample = parseInt(channel, 16) / 255;
    const linear = sample <= .04045 ? sample / 12.92 : ((sample + .055) / 1.055) ** 2.4;
    return value + linear * [.2126, .7152, .0722][index];
  }, 0);
  return luminance > .179 ? '#11151a' : '#ffffff';
}

export function initialTiers(): Tier[] {
  return grades.map((name, index) => ({
    id: 'tier-' + name, name, defaultLabel: name, color: tierColors[index], stories: [],
  }));
}

export function defaultTierName(label: TierLabel, language: Language) {
  if (typeof label === 'number') return language === 'zh' ? `档位 ${label}` : `Tier ${label}`;
  return label;
}

export function tierName(tier: Tier, language: Language) {
  return tier.defaultLabel === undefined ? tier.name : defaultTierName(tier.defaultLabel, language);
}

export function nextTierNumber(tiers: Tier[]) {
  const labels = new Set(tiers.map(tier => tier.defaultLabel));
  let number = tiers.length + 1;
  while (labels.has(number)) number++;
  return number;
}

export function moveStory(tiers: Tier[], storyId: string, target: Drop): Tier[] {
  if (target.anchor === storyId) return tiers;
  const origin = tiers.find(tier => tier.stories.includes(storyId));
  const destination = tiers.find(tier => tier.id === target.tierId);
  if (!destination) {
    if (target.tierId !== 'pool' || !origin) return tiers;
    return tiers.map(tier => tier === origin ? { ...tier, stories: tier.stories.filter(id => id !== storyId) } : tier);
  }

  const from = origin === destination ? destination.stories.indexOf(storyId) : -1;
  const anchor = target.anchor ? destination.stories.indexOf(target.anchor) : -1;
  const to = anchor < 0 ? destination.stories.length - Number(from >= 0) :
    anchor + Number(Boolean(target.after)) - Number(from >= 0 && from < anchor);
  if (from === to) return tiers;

  const stories = destination.stories.filter(id => id !== storyId);
  stories.splice(to, 0, storyId);
  return tiers.map(tier => {
    if (tier === destination) return { ...tier, stories };
    if (tier === origin) return { ...tier, stories: tier.stories.filter(id => id !== storyId) };
    return tier;
  });
}

export function reorderTier(tiers: Tier[], id: string, direction: -1 | 1): Tier[] {
  const index = tiers.findIndex(tier => tier.id === id);
  const target = tiers[index + direction];
  return index < 0 || !target ? tiers : moveTier(tiers, id, target.id, direction > 0);
}

export function moveTier(tiers: Tier[], id: string, targetId: string, after = false): Tier[] {
  const from = tiers.findIndex(tier => tier.id === id);
  const target = tiers.findIndex(tier => tier.id === targetId);
  if (from < 0 || target < 0 || from === target) return tiers;
  const to = target + Number(after) - Number(from < target);
  if (from === to) return tiers;
  const reordered = [...tiers];
  const [tier] = reordered.splice(from, 1);
  reordered.splice(to, 0, tier);
  return reordered;
}

export function visibleStory(story: Story, scope: ReadonlySet<string>, standalone: readonly string[], level: RankingLevel) {
  return scope.has(story.category) &&
    (standalone.includes(story.category) || Boolean(story.parentId) === (level === 'individual'));
}

export function title(story: Story, language: Language = 'en') {
  return (language === 'en' && story.title.en) || story.title.zh;
}

function dateFormatters(locale: string) {
  const opts = { timeZone: 'Asia/Shanghai' };
  return {
    date: new Intl.DateTimeFormat(locale, { ...opts, year: 'numeric', month: 'short', day: 'numeric' }),
    time: new Intl.DateTimeFormat(locale, { ...opts, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    short: new Intl.DateTimeFormat(locale, { ...opts, month: 'short', day: 'numeric' }),
    year: new Intl.DateTimeFormat(locale, { ...opts, year: 'numeric' }),
  };
}
const formats = { en: dateFormatters('en'), zh: dateFormatters('zh-CN') };

export function catalogDate(value: string, language: Language) {
  return formats[language].date.format(new Date(value));
}

export function cardDate(period?: Period, language: Language = 'en') {
  const t = copy[language];
  const { date, short, year } = formats[language];
  if (!period || period.start === null) return t.pending;
  const start = period.start * 1000;
  if (period.end === null) {
    if (period.kind === 'permanent') return t.since(date.format(start));
    return date.format(start) + (period.kind === 'original' || period.kind === 'rerun' ? t.endPending : '');
  }
  const end = period.end * 1000;
  const sameYear = year.format(start) === year.format(end);
  return language === 'zh' ? date.format(start) + ' – ' + (sameYear ? short : date).format(end) :
    (sameYear ? short : date).format(start) + ' – ' + date.format(end);
}

export function storyPeriods(story: Story, parent?: Story) {
  const own = story.periods.find(period => period.start !== null);
  if (own) return { periods: story.periods, firstDated: own, inherited: false };
  const inherited = parent?.periods.find(period => period.start !== null);
  if (parent && inherited) return { periods: parent.periods, firstDated: inherited, inherited: true };
  return { periods: story.periods, firstDated: undefined, inherited: false };
}

export function storyDate(story: Story, parent: Story | undefined, language: Language) {
  const { firstDated, inherited } = storyPeriods(story, parent);
  return { inherited, date: cardDate(firstDated, language) };
}

export function detailedDate(period: Period, language: Language = 'en') {
  const t = copy[language];
  const { date, time } = formats[language];
  const exact = (value: number) => t.dateTime(date.format(value * 1000), time.format(value * 1000));
  if (period.start === null) return t.pending;
  return exact(period.start) + (period.end !== null ? ' – ' + exact(period.end) :
    period.kind === 'original' || period.kind === 'rerun' ? t.endPending : '');
}

export function periodSource(period: Period, manifest: Manifest) {
  if (period.source.startsWith('https://')) return period.source;
  const [table] = period.source.split('/');
  const { repo, sha, locale } = manifest.sources.cn;
  return `https://github.com/${repo}/blob/${sha}/${locale}/gamedata/excel/${table}.json`;
}

