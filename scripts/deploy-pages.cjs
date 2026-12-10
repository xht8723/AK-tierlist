const { setTimeout: sleep } = require('node:timers/promises');

const deployments = '/repos/{owner}/{repo}/pages/deployments';

async function createDeployment(github, context, core, uploadId, delay = sleep) {
  const artifactId = Number(uploadId);
  if (!Number.isSafeInteger(artifactId) || artifactId <= 0) throw new Error('Missing or invalid Pages upload ID.');
  const payload = { ...context.repo, artifact_id: artifactId, pages_build_version: context.sha, oidc_token: await core.getIDToken() };
  const backoff = [1000, 2000, 4000, 8000, 15000, 30000];
  for (let attempt = 0; ; attempt++) {
    let data;
    try {
      ({ data } = await github.request(`POST ${deployments}`, payload));
    } catch (error) {
      // Retry only an explicit rejection of this upload. An ambiguous POST may already have created a deployment.
      const details = [error.message, JSON.stringify(error.response?.data?.errors)].join(' ');
      const missingArtifact = [400, 404, 422].includes(error.status) &&
        /artifact/i.test(details) && /not found|could not (?:be found|find)|not yet available|does not exist|no artifacts/i.test(details);
      if (!missingArtifact || attempt === backoff.length) throw error;
      core.info(`Pages cannot see upload ${artifactId} yet. Retrying in ${backoff[attempt] / 1000}s.`);
      await delay(backoff[attempt]);
      continue;
    }
    const id = data.id || data.status_url?.split('/').pop();
    if (!id) throw new Error('GitHub accepted the deployment but returned no status ID.');
    core.info(`Created Pages deployment ${id} from upload ${artifactId}.`);
    return { id, page_url: data.page_url };
  }
}

async function waitForDeployment(github, repo, id, delay = sleep) {
  const target = { ...repo, id };
  for (let poll = 0; poll < 60; poll++) {
    await delay(10000);
    let data;
    try {
      ({ data } = await github.request(`GET ${deployments}/{id}`, target));
    } catch (error) {
      if ([404, 429].includes(error.status) || error.status >= 500) continue;
      throw error;
    }
    if (data.status === 'succeed') return;
    if (['deployment_failed', 'deployment_perms_error', 'deployment_content_failed',
      'deployment_cancelled', 'deployment_lost'].includes(data.status)) {
      throw new Error(`Pages deployment ${id} ended with ${data.status}.`);
    }
  }
  await github.request(`POST ${deployments}/{id}/cancel`, target);
  throw new Error(`Timed out waiting for Pages deployment ${id} to finish.`);
}

module.exports = { createDeployment, waitForDeployment };
