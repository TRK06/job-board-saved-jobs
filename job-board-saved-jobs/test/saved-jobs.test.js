import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

async function startApp(savedJobsFile) {
  const server = createApp({ savedJobsFile });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

async function withTemporaryStore(run) {
  const directory = await mkdtemp(join(tmpdir(), "job-board-test-"));
  const savedJobsFile = join(directory, "saved-jobs.json");
  try {
    await run(savedJobsFile);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("saving a job is idempotent, returns full jobs, and survives a server restart", async () => {
  await withTemporaryStore(async (savedJobsFile) => {
    let app = await startApp(savedJobsFile);
    const firstResponses = await Promise.all([
      fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      }),
      fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      }),
    ]);
    assert.deepEqual(firstResponses.map((response) => response.status).sort(), [200, 201]);
    await Promise.all(firstResponses.map((response) => response.json()));

    const savedResponse = await fetch(`${app.baseUrl}/api/saved`);
    assert.equal(savedResponse.status, 200);
    assert.deepEqual(await savedResponse.json(), [
      { id: "j1", title: "Data Analyst Intern", company: "Brightlane Retail", location: "Remote", stipend: 12000 },
    ]);
    const storedIds = JSON.parse(await readFile(savedJobsFile, "utf8"));
    assert.deepEqual(storedIds, ["j1"]);
    await app.close();

    app = await startApp(savedJobsFile);
    try {
      const afterRestart = await fetch(`${app.baseUrl}/api/saved`);
      assert.deepEqual((await afterRestart.json()).map((job) => job.id), ["j1"]);
    } finally {
      await app.close();
    }
  });
});

test("unknown job IDs and invalid request bodies receive clear client errors", async () => {
  await withTemporaryStore(async (savedJobsFile) => {
    const app = await startApp(savedJobsFile);
    try {
      const unknown = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "not-a-job" }),
      });
      assert.equal(unknown.status, 404);
      assert.deepEqual(await unknown.json(), { error: "Job not found: not-a-job" });

      const missingId = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(missingId.status, 400);
      assert.match((await missingId.json()).error, /jobId/);

      const invalidJson = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{invalid",
      });
      assert.equal(invalidJson.status, 400);
      assert.deepEqual(await invalidJson.json(), { error: "Request body must be valid JSON" });
    } finally {
      await app.close();
    }
  });
});

test("deleting a saved job removes it and reports unknown or unsaved jobs", async () => {
  await withTemporaryStore(async (savedJobsFile) => {
    const app = await startApp(savedJobsFile);
    try {
      const unsaved = await fetch(`${app.baseUrl}/api/saved/j1`, { method: "DELETE" });
      assert.equal(unsaved.status, 404);
      assert.deepEqual(await unsaved.json(), { error: "Job is not saved: j1" });

      await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      const removed = await fetch(`${app.baseUrl}/api/saved/j1`, { method: "DELETE" });
      assert.equal(removed.status, 200);
      assert.deepEqual(await removed.json(), { removed: true, jobId: "j1" });
      assert.deepEqual(await (await fetch(`${app.baseUrl}/api/saved`)).json(), []);

      const unknown = await fetch(`${app.baseUrl}/api/saved/no-such-job`, { method: "DELETE" });
      assert.equal(unknown.status, 404);
      assert.deepEqual(await unknown.json(), { error: "Job not found: no-such-job" });
    } finally {
      await app.close();
    }
  });
});

test("homepage and stylesheet are served as separate assets", async () => {
  await withTemporaryStore(async (savedJobsFile) => {
    const app = await startApp(savedJobsFile);
    try {
      const page = await fetch(`${app.baseUrl}/`);
      assert.equal(page.status, 200);
      assert.match(page.headers.get("content-type"), /text\/html/);
      assert.match(await page.text(), /Launchpad — find your next opportunity/);

      const stylesheet = await fetch(`${app.baseUrl}/styles.css`);
      assert.equal(stylesheet.status, 200);
      assert.match(stylesheet.headers.get("content-type"), /text\/css/);
      assert.match(await stylesheet.text(), /\.job-card/);
    } finally {
      await app.close();
    }
  });
});
