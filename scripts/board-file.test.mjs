import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeBoard, encodeBoard, newBoard } from '../src/board-file.ts';
import { cardDate, moveStory, tierName, title, visibleStory } from '../src/model.ts';
import { browserLanguage } from '../src/locale.ts';

const defaults = ['main', 'side', 'vignette'];

test('a JSON transfer preserves optional scope, hidden ranks, custom labels, new marks, and preferences', () => {
  const board = newBoard(defaults);
  board.categories.push('integrated', 'future-category');
  board.level = 'individual';
  board.exportPreferences.showDates = false;
  board.newStoryIds = ['side:unranked', 'future-category:missing'];
  board.tiers[0] = { ...board.tiers[0], name: '  我的 Tier  ', defaultLabel: undefined, color: '#abcdef' };
  board.tiers = moveStory(board.tiers, 'integrated:rogue_1', {tierId: 'tier-S'});
  board.tiers = moveStory(board.tiers, 'integrated:rogue_1/ending/ro_ending_1', {tierId: 'tier-A'});
  board.tiers = moveStory(board.tiers, 'future-category:missing', {tierId: 'tier-A'});
  const serialized = encodeBoard(board);
  const restored = decodeBoard(serialized);
  assert.deepEqual(JSON.parse(encodeBoard(restored)), JSON.parse(serialized));
  assert.equal(tierName(restored.tiers[0], 'en'), '  我的 Tier  ');
  assert.equal(tierName(restored.tiers[0], 'zh'), '  我的 Tier  ');
  assert.equal(tierName(restored.tiers[1], 'zh'), 'A');
  assert.deepEqual(restored.tiers[1].stories, ['integrated:rogue_1/ending/ro_ending_1', 'future-category:missing']);
  assert.equal(restored.exportPreferences.showDates, false);
  assert.deepEqual(restored.newStoryIds, ['side:unranked', 'future-category:missing']);
});

test('older boards start with no new marks and malformed mark lists are rejected', () => {
  const { newStoryIds, ...older } = newBoard(defaults);
  assert.deepEqual(decodeBoard(JSON.stringify(older)).newStoryIds, []);
  assert.throws(() => decodeBoard(JSON.stringify({ ...older, newStoryIds: ['side:same', 'side:same'] })), {kind: 'invalid'});
  assert.throws(() => decodeBoard(JSON.stringify({ ...older, newStoryIds: null })), {kind: 'invalid'});
});

test('unsupported versions, invalid tier properties and repeated placements are rejected', () => {
  const encode = value => JSON.stringify(value);
  const valid = newBoard(defaults);
  assert.throws(() => decodeBoard('{"malformed"'), {kind: 'invalid'});
  assert.throws(() => decodeBoard(encode({ ...valid, version: 2 })), {kind: 'version'});
  valid.tiers[0].color = 'red';
  assert.throws(() => decodeBoard(encode(valid)), {kind: 'invalid'});
  valid.tiers[0].color = '#eeeeee';
  valid.tiers[0].stories = ['side:repeat'];
  valid.tiers[1].stories = ['side:repeat'];
  assert.throws(() => decodeBoard(encode(valid)), {kind: 'invalid'});
});

test('a new EN title and a new CN story leave saved placements keyed to the original ID', () => {
  const existing = { id: 'side:original', category: 'side', parentId: null, title: { zh: '剧情', en: null } };
  const fresh = { id: 'side:new', category: 'side', parentId: null, title: { zh: '新活动', en: null } };
  const updated = { ...existing, title: { ...existing.title, en: 'Official title' } };
  const board = newBoard(defaults);
  board.tiers = moveStory(board.tiers, existing.id, {tierId: 'tier-S'});
  const restored = decodeBoard(encodeBoard(board));
  assert.equal(title(existing, 'en'), '剧情');
  assert.equal(title(updated, 'en'), 'Official title');
  assert.equal(title(updated, 'zh'), '剧情');
  assert.equal(restored.tiers[0].stories[0], updated.id);
  assert.ok(visibleStory(fresh, new Set(restored.categories), defaults, restored.level));
  assert.ok(!restored.tiers.flatMap(tier => tier.stories).includes(fresh.id));
});

test('language preference falls back to Chinese and date translation keeps China time', () => {
  assert.equal(browserLanguage(['ja-JP', 'en-CA']), 'en');
  assert.equal(browserLanguage(['zh-Hans-CN']), 'zh');
  assert.equal(browserLanguage(['ja']), 'zh');
  const date = { kind: 'permanent', start: Date.parse('2026-05-01T12:00:00+08:00') / 1000, end: null };
  assert.equal(cardDate(date, 'zh'), '2026年5月1日起常驻');
  assert.equal(cardDate(date, 'en'), 'Since May 1, 2026');
});
