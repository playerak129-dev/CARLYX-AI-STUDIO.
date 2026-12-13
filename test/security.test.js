const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function startApp(token) {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), QWEN_API_KEY: "" };
  if (token) env.APP_ACCESS_TOKEN = token;
  else delete env.APP_ACCESS_TOKEN;
  const child = spawn(process.execPath, ["server.js"], { env, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (child.exitCode !== null) throw new Error("Le serveur s'est arrêté pendant le démarrage.");
      try {
        const response = await fetch(base + "/api/health");
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, "Le serveur doit démarrer et répondre au health check.");
    return { child, base, stop: () => child.kill("SIGTERM") };
  } catch (error) {
    child.kill("SIGTERM");
    throw error;
  }
}

test("l'API bloque les requêtes si le jeton n'est pas configuré", async () => {
  const app = await startApp("");
  try {
    const health = await (await fetch(app.base + "/api/health")).json();
    assert.equal(health.accessConfigured, false);
    const response = await fetch(app.base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "test" }] })
    });
    assert.equal(response.status, 503);
  } finally {
    app.stop();
  }
});

test("l'API refuse les jetons absents ou incorrects et laisse passer le jeton valide", async () => {
  const token = "test-only-secret-token-with-more-than-32-characters";
  const app = await startApp(token);
  const body = JSON.stringify({ messages: [{ role: "user", content: "test" }] });
  try {
    const missing = await fetch(app.base + "/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, body
    });
    assert.equal(missing.status, 401);

    const wrong = await fetch(app.base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer wrong-token" },
      body
    });
    assert.equal(wrong.status, 401);

    const valid = await fetch(app.base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body
    });
    assert.equal(valid.status, 503);
    const result = await valid.json();
    assert.match(result.error, /Qwen n'est pas configuré/);
  } finally {
    app.stop();
  }
});
