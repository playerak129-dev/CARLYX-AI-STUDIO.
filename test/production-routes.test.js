const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { readConfig } = require("../src/config");

test("production provider readiness endpoint is protected and reports disabled providers", async () => {
  const token = "phase-d-route-test-token-with-more-than-32-chars";
  const server = createApp({ config: readConfig({ PORT: "3000", APP_ACCESS_TOKEN: token }) });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const denied = await fetch(base + "/api/production/providers");
    assert.equal(denied.status, 401);

    const allowed = await fetch(base + "/api/production/providers", {
      headers: { Authorization: "Bearer " + token }
    });
    assert.equal(allowed.status, 200);
    const data = await allowed.json();
    assert.equal(data.video.configured, false);
    assert.equal(data.voice.configured, false);
    assert.equal(data.persistence.configured, false);
    assert.equal(data.persistence.provider, "temporary memory");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
