import { setTimeout as sleep } from 'node:timers/promises';

export async function waitForPagesArtifact(name, id, listArtifacts, delay = sleep) {
  if (!name || !/^\d+$/.test(id)) throw new Error('Missing Pages artifact name or upload ID.');

  // deploy-pages uses the same run-scoped list. Upload completion can precede visibility here.
  for (const waitMs of [0, 1000, 2000, 4000, 8000, 15000, 30000]) {
    if (waitMs) {
      console.info(`Waiting ${waitMs / 1000}s for Pages artifact ${id} to appear.`);
      await delay(waitMs);
    }
    const { artifacts } = await listArtifacts();
    const matches = artifacts.filter(artifact => artifact.name === name);
    if (!matches.length) continue;
    if (matches.length !== 1 || String(matches[0].id) !== id) {
      throw new Error(`Unexpected artifact listed for ${name}. Expected upload ID ${id}.`);
    }
    console.info(`Pages artifact ${name} is visible (ID ${id}).`);
    return;
  }
  throw new Error(`Pages artifact ${name} (ID ${id}) is still missing after 60s of backoff.`);
}

if (import.meta.main) {
  const { default: client } = await import('@actions/artifact');
  await waitForPagesArtifact(process.env.PAGES_ARTIFACT_NAME, process.env.PAGES_ARTIFACT_ID,
    () => client.listArtifacts());
}
