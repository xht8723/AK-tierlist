import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterArtwork, checkCatalogCoverage } from './pages-catalog.mjs';
import pages from './deploy-pages.cjs';

const context = { repo: { owner: 'owner', repo: 'repo' }, sha: 'version' };
const core = { getIDToken: async () => 'test', info() {} };

test('Pages deploys the exact upload ID and retries only until creation is accepted', async () => {
  const waits = [];
  let attempts = 0;
  const github = { async request(route, payload) {
    assert.equal(route, 'POST /repos/{owner}/{repo}/pages/deployments');
    assert.deepEqual(payload, { ...context.repo, artifact_id: 123, pages_build_version: 'version', oidc_token: 'test' });
    if (++attempts < 3) throw Object.assign(new Error('Artifact not found'), { status: 422 });
    return { data: { status_url: 'https://api.github.com/deployments/12', page_url: 'https://example.org/' } };
  } };
  const created = await pages.createDeployment(github, context, core, '123', ms => waits.push(ms));
  assert.deepEqual(created, { id: '12', page_url: 'https://example.org/' });
  assert.deepEqual(waits, [1000, 2000]);
});

test('Pages preserves ambiguous creation errors and bounds missing-artifact retries', async () => {
  const error = Object.assign(new Error('Server error'), { status: 503 });
  const github = { request() { throw error; } };
  await assert.rejects(pages.createDeployment(github, context, core, '123', assert.fail), error);
  error.message = 'Artifact not found';
  error.status = 404;
  let waited = 0;
  await assert.rejects(pages.createDeployment(github, context, core, '123', ms => { waited += ms; }), error);
  assert.equal(waited, 60000);
});

test('Pages waits for successful publication and propagates terminal failures', async () => {
  const states = ['deployment_queued', 'deployment_in_progress', 'succeed', 'deployment_content_failed'];
  const github = { request(route, target) {
    assert.equal(route, 'GET /repos/{owner}/{repo}/pages/deployments/{id}');
    assert.deepEqual(target, { ...context.repo, id: '12' });
    return { data: { status: states.shift() } };
  } };
  await pages.waitForDeployment(github, context.repo, '12', () => {});
  await assert.rejects(pages.waitForDeployment(github, context.repo, '12', () => {}), /deployment_content_failed/);
  assert.deepEqual(states, []);
});

test('daily coverage allows new stories but catches large drops in any category', () => {
  const catalog = Array.from({ length: 30 }, (_, id) => ({ id: `side:event${id}`, category: 'side' }));
  assert.doesNotThrow(() => checkCatalogCoverage(catalog, [...catalog, { id: 'side:new', category: 'side' }]));
  assert.doesNotThrow(() => checkCatalogCoverage(catalog, catalog.slice(2)));
  assert.throws(() => checkCatalogCoverage(catalog, catalog.slice(3)), /3 of 30 story IDs disappeared/);
});

test('cover discovery uses only exact default-category story keys', () => {
  assert.equal(chapterArtwork({ key: 'act99side', category: 'side' }).url,
    'https://terra-log.org/images/chapters/act99side.webp');
  assert.equal(chapterArtwork({ key: '../other', category: 'side' }), null);
  assert.equal(chapterArtwork({ key: 'theme', category: 'integrated' }), null);
});
