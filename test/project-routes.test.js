const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { readConfig } = require("../src/config");

test("project API requires the shared access token and creates a validated project", async () => {
  const token = "phase-c-test-token-with-at-least-32-characters";
  const config = readConfig({ PORT: "3000", APP_ACCESS_TOKEN: token, QWEN_API_KEY: "" });
  const server = createApp({ config });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  try {
    const denied = await fetch(base + "/api/projects");
    assert.equal(denied.status, 401);

    const invalid = await fetch(base + "/api/projects", {
      method: "POST", headers, body: JSON.stringify({ title: "X", brief: "short" })
    });
    assert.equal(invalid.status, 400);

    const created = await fetch(base + "/api/projects", {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: "Projet de test",
        brief: "Une histoire de test assez longue pour satisfaire les règles de validation.",
        language: "fr",
        aspectRatio: "9:16",
        visualStyle: "cinéma réaliste",
        continuity: "strict",
        durationSeconds: 60
      })
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    assert.equal(project.status, "draft");
    assert.equal(project.scenes.length, 0);

    const listed = await fetch(base + "/api/projects", { headers });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).projects.length, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
