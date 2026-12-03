import { copy } from './locale.ts';
import type { Language } from './locale.ts';
import { storyDate, title } from './model.ts';
import type { Story, Tier } from './model.ts';

export type ShareTier = { tier: Tier; stories: Story[] };
export type ShareCard = { story: Story; column: number; span: 1 | 2 };
export type ShareRow = { cards: ShareCard[]; y: number; height: number };
export type ShareGroup = {
  tier: Tier; y: number; height: number; rows: ShareRow[];
};
export type ShareLayout = { height: number; groups: ShareGroup[] };

export const layout = {
  width: 1200, margin: 32, headerHeight: 102,
  labelWidth: 158, gap: 12, columns: 4, tierPadding: 8,
};

export const tierContentX = layout.margin + layout.labelWidth + layout.gap;
export const tierContentWidth = layout.width - layout.margin - tierContentX;
export const cardX = tierContentX + layout.tierPadding;
export const cardWidth = (tierContentWidth - 2 * layout.tierPadding - (layout.columns - 1) * layout.gap) / layout.columns;
export const cardSpanWidth = (span: 1 | 2) => span * (cardWidth + layout.gap) - layout.gap;
export const cardArtHeight = Math.round(cardWidth * 3 / 8);
export const captionPadding = 12;
export const captionGap = 4;

export const shareColors = {
  background: '#111617', surface: '#252e2d', inset: '#19252a', line: '#40504e',
  heading: '#f0f4ee', headerLine: '#394743', text: '#eef1ee', muted: '#b1bfba',
  tierSurface: '#151a1b', tierLine: '#333d3d', shade: '#101716',
};

const fontFamily = 'Inter, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif';
const wordSegments = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : undefined;
const glyphs = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined;

type CaptionStyle = { color: string; size: number; weight: number; lineHeight: number };
type CaptionBlock = CaptionStyle & { wrapped: string[] };
export type ShareCaption = { blocks: CaptionBlock[]; height: number };
const titleStyle = { color: shareColors.text, size: 24, weight: 650, lineHeight: 29 };
const detailStyle = { color: shareColors.muted, size: 18, weight: 400, lineHeight: 23 };

export function textStyle(ctx: CanvasRenderingContext2D, color: string, size: number, weight: number, align: CanvasTextAlign = 'left') {
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  ctx.textAlign = align;
}

function segments(value: string, segmenter?: Intl.Segmenter) {
  return segmenter ? Array.from(segmenter.segment(value), item => item.segment) : Array.from(value);
}

export function lines(ctx: CanvasRenderingContext2D, value: string, maxWidth: number, limit: number) {
  if (limit < 1 || maxWidth <= 0) return [];
  const result: string[] = [];
  let current = '';
  const fits = (value: string) => ctx.measureText(value).width <= maxWidth;
  for (const word of segments(value.replace(/\s+/g, ' ').trim(), wordSegments)) {
    const parts = fits(word) ? [word] : segments(word, glyphs);
    for (const part of parts) {
      if (!current || fits(current + part)) {
        current = (current + part).trimStart();
        continue;
      }
      result.push(current.trimEnd());
      if (result.length === limit) {
        if (fits('…')) {
          const tail = segments(result[limit - 1], glyphs);
          while (tail.length && !fits(tail.join('') + '…')) tail.pop();
          result[limit - 1] = tail.join('').trimEnd() + '…';
        }
        return result;
      }
      current = part.trimStart();
    }
  }
  if (current) result.push(current.trimEnd());
  return result;
}

export function measureCaption(ctx: CanvasRenderingContext2D, story: Story, parent: Story | undefined, language: Language,
  showDates: boolean, width = cardWidth): ShareCaption {
  const blocks: CaptionBlock[] = [];
  let height = 2 * captionPadding;
  function add(value: string, style: CaptionStyle, maxLines: number) {
    const { color, size, weight, lineHeight } = style;
    textStyle(ctx, color, size, weight);
    const wrapped = lines(ctx, value, width - 2 * captionPadding, maxLines);
    if (!wrapped.length) return;
    height += wrapped.length * lineHeight + (blocks.length ? captionGap : 0);
    blocks.push({ ...style, wrapped });
  }
  add(title(story, language), titleStyle, 3);
  if (parent) add(title(parent, language), detailStyle, 1);
  if (showDates) {
    const { inherited, date } = storyDate(story, parent, language);
    add((inherited ? copy[language].collection + ' · ' : '') + date, detailStyle, 2);
  }
  return { blocks, height };
}

function packRows(stories: Story[], newStoryIds: ReadonlySet<string>) {
  const rows: { cards: ShareCard[]; occupied: boolean[] }[] = [];
  const nextCell = { 1: 0, 2: 0 };

  // Like a dense CSS grid, each size uses its first available slot.
  for (const story of stories) {
    const span = newStoryIds.has(story.id) ? 2 : 1;
    for (let cell = nextCell[span]; ; cell++) {
      const row = Math.floor(cell / layout.columns);
      const column = cell % layout.columns;
      if (column + span > layout.columns) continue;
      while (rows.length < row + span) {
        rows.push({ cards: [], occupied: Array<boolean>(layout.columns).fill(false) });
      }
      const area = rows.slice(row, row + span);
      if (area.some(line => line.occupied.slice(column, column + span).some(Boolean))) continue;
      for (const line of area) line.occupied.fill(true, column, column + span);
      rows[row].cards.push({ story, column, span });
      nextCell[span] = cell + span;
      break;
    }
  }
  return rows.length ? rows.map(row => row.cards.sort((a, b) => a.column - b.column)) : [[]];
}

export function shareLayout(tiers: ShareTier[], showDates: boolean, captionHeight: (story: Story) => number,
  newStoryIds: ReadonlySet<string> = new Set()): ShareLayout {
  const groups: ShareGroup[] = [];
  let y = layout.headerHeight;
  let tallestCaption = 2 * captionPadding + titleStyle.lineHeight + (showDates ? captionGap + detailStyle.lineHeight : 0);
  for (const { stories } of tiers) {
    for (const story of stories) {
      if (!newStoryIds.has(story.id)) tallestCaption = Math.max(tallestCaption, captionHeight(story));
    }
  }
  const cardHeight = cardArtHeight + tallestCaption;
  const rowPitch = cardHeight + layout.gap;

  for (const { tier, stories } of tiers) {
    const groupY = y + (groups.length ? layout.gap : 0);
    const rows = packRows(stories, newStoryIds);
    const height = 2 * layout.tierPadding + rows.length * rowPitch - layout.gap;
    groups.push({
      tier, y: groupY, height,
      rows: rows.map((cards, index) => ({
        cards, y: groupY + layout.tierPadding + index * rowPitch, height: cardHeight,
      })),
    });
    y = groupY + height;
  }
  return { height: y + layout.margin, groups };
}

export function jpgDimensions(height: number, maxEdge: number, maxPixels: number) {
  const scale = Math.min(1, maxEdge / Math.max(layout.width, height), Math.sqrt(maxPixels / (layout.width * height)));
  return {
    width: Math.max(1, Math.floor(layout.width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}
