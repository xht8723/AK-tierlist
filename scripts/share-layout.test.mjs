import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { initialTiers, visibleStory } from '../src/model.ts';
import { cardArtHeight, captionGap, captionPadding, jpgDimensions, layout, lines, measureCaption, shareLayout } from '../src/share-layout.ts';

const dir = new URL('../public/catalog/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('index.json', dir)));
const catalog = (await Promise.all(manifest.categories.map(async category =>
  JSON.parse(await readFile(new URL(category.file, dir)))))).flat();
const storiesById = new Map(catalog.map(story => [story.id, story]));
const ctx = {
  measureText(text) {
    return { width: Array.from(text).length * Number.parseInt(this.font.split(' ')[1], 10) * .6 };
  },
};
const measure = (story, showDates = true) => measureCaption(ctx, story, storiesById.get(story.parentId), 'en', showDates);

test('a long unbroken title is clipped at the JPG line limit', () => {
  const fixedWidth = { measureText: value => ({ width: [...value].length }) };
  assert.deepEqual(lines(fixedWidth, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 5, 2), ['ABCDE', 'FGHI…']);
  assert.deepEqual(lines(fixedWidth, 'ABCDE FGHIJ', 5, 2), ['ABCDE', 'FGHIJ']);
  assert.deepEqual(lines(fixedWidth, 'ABCDE FGHIJ', 5, 0), []);
});

test('a full default board is one long image and preserves tier and card order', () => {
  const defaults = new Set(manifest.defaultCategories);
  const stories = catalog.filter(story => defaults.has(story.category));
  const tiers = initialTiers().map((tier, index) => ({
    tier, stories: index === 0 ? stories.slice(0, -6) : index === 2 ? stories.slice(-6) : [],
  }));
  const board = shareLayout(tiers, true, story => measure(story).height);
  const { groups } = board;
  assert.ok(board.height > 2160);
  assert.deepEqual(groups.map(group => group.tier.id), tiers.map(({ tier }) => tier.id));
  assert.deepEqual(jpgDimensions(board.height, 32767, 16_000_000), { width: layout.width, height: board.height });
  assert.deepEqual(groups.flatMap(group => group.rows.flatMap(row => row.cards.map(card => card.story))), stories);
  assert.ok(groups.find(group => group.tier.id === 'tier-A').rows.every(row => !row.cards.length));
  assert.equal(groups.at(-1).tier.id, 'tier-E');
  const topTierRows = groups.filter(group => group.tier.id === 'tier-S').flatMap(group => group.rows);
  assert.equal(new Set(topTierRows.map(row => row.height)).size, 1);
});

test('a large all-types board scales to the canvas budget as a single image', () => {
  const all = new Set(manifest.categories.map(category => category.id));
  const stories = catalog.filter(story => visibleStory(story, all, manifest.defaultCategories, 'individual'));
  const wanted = [{ tier: initialTiers()[0], stories }];
  const withDates = shareLayout(wanted, true, story => measure(story).height);
  const withoutDates = shareLayout(wanted, false, story => measure(story, false).height);
  assert.ok(stories.length > 1000);
  assert.ok(withoutDates.height < withDates.height);
  for (const board of [withDates, withoutDates]) {
    const [group] = board.groups;
    assert.equal(board.groups.length, 1);
    assert.deepEqual(group.rows.flatMap(row => row.cards.map(card => card.story.id)), stories.map(story => story.id));
    assert.ok(group.y + group.height <= board.height - layout.margin);
    for (const row of group.rows) assert.ok(row.cards.length <= layout.columns);
    for (const [edge, pixels] of [[32767, 16_000_000], [4096, 8_000_000]]) {
      const dimensions = jpgDimensions(board.height, edge, pixels);
      assert.ok(dimensions.height <= edge && dimensions.width <= edge);
      assert.ok(dimensions.height * dimensions.width <= pixels);
      assert.ok(Math.abs(dimensions.width / layout.width - dimensions.height / board.height) <= 1 / layout.width);
    }
  }
});

test('an empty tier fits in the JPG without adding placeholder cards', () => {
  const board = shareLayout([{ tier: initialTiers()[0], stories: [] }], false, () => assert.fail('An empty tier has no captions'));
  assert.equal(board.groups.length, 1);
  assert.deepEqual(board.groups[0].rows[0].cards, []);
});

test('normal cards share a height across tiers, even with wrapped captions and incomplete rows', () => {
  const short = { ...catalog[0], id: 'short', title: { en: 'Ash', zh: '灰' } };
  const long = { ...short, id: 'long', title: { en: 'A Long Story Told Across Several Chapters', zh: '长故事' } };
  const shortCaption = measure(short);
  const longCaption = measure(long);
  const undated = measure(short, false);
  assert.equal(shortCaption.blocks[0].wrapped.length, 1);
  assert.ok(longCaption.blocks[0].wrapped.length > 1);
  assert.equal(shortCaption.height, 2 * captionPadding + captionGap + shortCaption.blocks.reduce(
    (height, block) => height + block.lineHeight * block.wrapped.length, 0));
  assert.equal(undated.blocks.length, 1);
  assert.ok(undated.height < shortCaption.height);
  const [s, a] = initialTiers();
  const shortRow = Array.from({ length: layout.columns }, (_, index) => ({ ...short, id: `short-${index}` }));
  const board = shareLayout([{ tier: s, stories: [...shortRow, long] }, { tier: a, stories: [short] }], true,
    story => measure(story).height);
  const tallRowHeight = cardArtHeight + longCaption.height;
  assert.deepEqual(board.groups[0].rows.map(row => row.height), [tallRowHeight, tallRowHeight]);
  assert.equal(board.groups[1].rows[0].height, tallRowHeight);
});

test('normal cards fill gaps around two-by-two cards throughout the continuous layout', () => {
  const stories = catalog.slice(0, 80);
  const marked = new Set(stories.filter((_, index) => index % 5 === 3).map(story => story.id));
  const board = shareLayout([{ tier: initialTiers()[0], stories }], false, () => 145, marked);
  assert.ok(board.height > 2160);
  const [group] = board.groups;
  assert.deepEqual(group.rows[0].cards.map(card => card.story), [...stories.slice(0, 3), stories[4]]);
  assert.deepEqual(group.rows[1].cards[0], { story: stories[3], column: 0, span: 2 });
  const placed = [];
  const occupied = new Set();
  for (const [rowIndex, row] of group.rows.entries()) {
    for (const { story, column, span } of row.cards) {
      placed.push(story);
      assert.equal(span, marked.has(story.id) ? 2 : 1);
      assert.ok(column + span <= layout.columns);
      assert.ok(rowIndex + span <= group.rows.length);
      assert.ok(row.y + span * row.height + (span - 1) * layout.gap <= group.y + group.height - layout.tierPadding);
      for (let y = rowIndex; y < rowIndex + span; y++) {
        for (let x = column; x < column + span; x++) {
          const cell = y * layout.columns + x;
          assert.ok(!occupied.has(cell), 'Expected a free cell');
          occupied.add(cell);
        }
      }
    }
  }
  assert.equal(placed.length, stories.length);
  assert.deepEqual(new Set(placed), new Set(stories));
});

test('an empty tier reserves one short card with or without dates', () => {
  const short = { ...catalog[0], title: { en: 'Ash', zh: '灰' }, periods: [] };
  const [s, a] = initialTiers();
  for (const showDates of [true, false]) {
    const board = shareLayout([{ tier: s, stories: [] }, { tier: a, stories: [short] }], showDates,
      story => measure(story, showDates).height);
    assert.equal(board.groups[0].height, board.groups[1].height);
  }
});
