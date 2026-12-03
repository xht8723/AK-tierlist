import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardDate, initialTiers, moveStory, moveTier, nextTierNumber, reorderTier, storyPeriods, visibleStory } from '../src/model.ts';

test('reordering around hidden placements preserves their tier and identity', () => {
  let tiers = initialTiers();
  for (const id of ['side:first', 'integrated:theme', 'side:second']) {
    tiers = moveStory(tiers, id, { tierId: 'tier-S' });
  }
  tiers = moveStory(tiers, 'side:second', { tierId: 'tier-S', anchor: 'side:first' });
  assert.deepEqual(tiers[0].stories, ['side:second', 'side:first', 'integrated:theme']);
  tiers = moveStory(tiers, 'side:first', { tierId: 'tier-A' });
  tiers = reorderTier(tiers, 'tier-A', -1);
  assert.deepEqual(tiers.slice(0, 2).map(tier => tier.stories), [
    ['side:first'], ['side:second', 'integrated:theme'],
  ]);
  tiers = moveStory(tiers, 'side:second', { tierId: 'pool' });
  assert.deepEqual(tiers[1].stories, ['integrated:theme']);
});

test('optional collection and child have independent visibility and ranks', () => {
  const defaults = ['main', 'side', 'vignette'];
  const expanded = new Set([...defaults, 'integrated']);
  const collection = { id: 'integrated:theme', parentId: null, category: 'integrated' };
  const child = { id: 'integrated:theme/ending', parentId: collection.id, category: 'integrated' };
  let tiers = moveStory(initialTiers(), collection.id, { tierId: 'tier-S' });
  tiers = moveStory(tiers, child.id, { tierId: 'tier-A' });
  for (let pass = 0; pass < 2; pass++) {
    assert.equal(visibleStory(collection, new Set(defaults), defaults, 'collection'), false);
    assert.equal(visibleStory(child, expanded, defaults, 'collection'), false);
    assert.equal(visibleStory(collection, expanded, defaults, 'individual'), false);
    assert.equal(visibleStory(child, expanded, defaults, 'individual'), true);
    assert.equal(visibleStory(collection, expanded, defaults, 'collection'), true);
    assert.equal(tiers[0].stories[0], collection.id);
    assert.equal(tiers[1].stories[0], child.id);
  }
});

test('moving a tier inserts its intact row before or after the target tier', () => {
  const tiers = moveStory(initialTiers(), 'side:story', { tierId: 'tier-S' });
  const [s, a, b, c, d, e] = tiers;
  assert.deepEqual(moveTier(tiers, s.id, c.id, true), [a, b, c, s, d, e]);
  assert.deepEqual(moveTier(tiers, e.id, a.id), [s, e, a, b, c, d]);
  assert.equal(moveTier(tiers, s.id, a.id), tiers);
  assert.equal(moveTier(tiers, s.id, 'missing'), tiers);
});

test('unchanged story drops preserve board identity', () => {
  const drop = { tierId: 'tier-S' };
  const tiers = moveStory(moveStory(initialTiers(), 'side:first', drop), 'side:second', drop);
  assert.equal(moveStory(tiers, 'side:second', drop), tiers);
  assert.equal(moveStory(tiers, 'side:second', { ...drop, anchor: 'side:first', after: true }), tiers);
  assert.equal(moveStory(tiers, 'side:unranked', { tierId: 'pool' }), tiers);
});

test('adding a tier after a deletion skips a number still in use', () => {
  const tiers = initialTiers();
  const number = tiers.length + 1;
  const remaining = [...tiers.slice(1), { defaultLabel: number }];
  assert.equal(nextTierNumber(remaining), number + 1);
});

test('a verified story date takes priority over an inherited collection date', () => {
  const earliest = { start: null };
  const rerun = { start: 20 };
  const collection = { start: 10 };
  const story = { periods: [earliest, rerun] };
  const parent = { periods: [collection] };
  assert.deepEqual(storyPeriods(story, parent), { periods: story.periods, firstDated: rerun, inherited: false });
  assert.deepEqual(storyPeriods({ periods: [earliest] }, parent), {
    periods: parent.periods, firstDated: collection, inherited: true,
  });
});

test('CN card dates keep the correct calendar date when UTC is still on the previous day', () => {
  const stage = { kind: 'original', start: Date.parse('2020-10-01T08:00Z') / 1000,
    end: Date.parse('2020-10-10T19:59:59Z') / 1000 };
  assert.equal(cardDate(stage), 'Oct 1 – Oct 11, 2020');
});
