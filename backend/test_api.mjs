import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEST_PORT = 8099;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function waitForHealth(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/health`);
      if (res.ok) return await res.json();
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Timed out waiting for test server /health");
}

async function apiJson(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, options);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, headers: res.headers, data };
}

async function createSamplePng(width, height, color) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

async function runTests() {
  const serverProc = spawn(process.execPath, [path.join(__dirname, "server.js")], {
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderrBuf = "";
  serverProc.stderr.on("data", (chunk) => {
    stderrBuf += chunk.toString();
  });

  try {
    // 1. Health check
    const health = await waitForHealth();
    assert.equal(health.status, "ok");
    assert.equal(health.database, "SQLite (node:sqlite)");
    console.log("PASS: GET /health");

    // 2. Register temp user
    const tempEmail = `test_${Date.now()}@stego.local`;
    const regRes = await apiJson("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: tempEmail,
        password: "Password123",
      }),
    });
    assert.equal(regRes.status, 201);
    assert.ok(regRes.data.token);
    assert.equal(regRes.data.user.role, "user");
    const tempUserId = regRes.data.user.id;
    let userToken = regRes.data.token;
    console.log("PASS: POST /api/auth/register");

    // 3. Duplicate email -> 409
    const dupRes = await apiJson("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        email: tempEmail,
        password: "Password123",
      }),
    });
    assert.equal(dupRes.status, 409);
    console.log("PASS: POST /api/auth/register duplicate -> 409");

    // 4. Login as temp user & seeded admin
    const userLogin = await apiJson("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: tempEmail, password: "Password123" }),
    });
    assert.equal(userLogin.status, 200);
    userToken = userLogin.data.token;

    const adminLogin = await apiJson("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "admin@stego.local",
        password: "Admin@123",
      }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, "admin");
    const adminToken = adminLogin.data.token;
    console.log("PASS: POST /api/auth/login (user & admin)");

    // 5. Auth /me
    const meRes = await apiJson("/api/auth/me", {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, tempEmail);
    assert.ok(meRes.data.settings.max_upload_mb);
    console.log("PASS: GET /api/auth/me");

    // 6. RBAC: regular user blocked from admin endpoint -> 403
    const rbacRes = await apiJson("/api/admin/overview", {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(rbacRes.status, 403);
    console.log("PASS: RBAC 403 for non-admin on /api/admin/overview");

    // 7. Admin overview & users list
    const overviewRes = await apiJson("/api/admin/overview", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.data.stats.totalUsers >= 3);
    assert.ok(Array.isArray(overviewRes.data.recentLogs));

    const usersRes = await apiJson("/api/admin/users", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(usersRes.status, 200);
    assert.ok(usersRes.data.users.every((u) => u.password_hash === undefined));
    console.log("PASS: GET /api/admin/overview & /api/admin/users");

    // 8. Admin PATCH user (suspend -> 403 on /me -> reactivate -> 200 on /me)
    const suspendRes = await apiJson(`/api/admin/users/${tempUserId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: "suspended" }),
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.data.user.status, "suspended");

    const blockedMe = await apiJson("/api/auth/me", {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(blockedMe.status, 403);

    const reactivateRes = await apiJson(`/api/admin/users/${tempUserId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: "active" }),
    });
    assert.equal(reactivateRes.status, 200);
    assert.equal(reactivateRes.data.user.status, "active");
    console.log("PASS: PATCH /api/admin/users/:id (suspend & reactivate)");

    // 9. Admin PUT settings (update & restore)
    const setRes = await apiJson("/api/admin/settings", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ max_upload_mb: 12 }),
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.data.settings.max_upload_mb, "12");

    await apiJson("/api/admin/settings", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ max_upload_mb: 10 }),
    });
    console.log("PASS: PUT /api/admin/settings");

    // 10. Encode & Decode round-trip + DB persistence
    const coverBuf = await createSamplePng(256, 256, { r: 24, g: 82, b: 140 });
    const secretBuf = await createSamplePng(64, 64, { r: 220, g: 70, b: 40 });

    const encodeForm = new FormData();
    encodeForm.append(
      "cover",
      new Blob([coverBuf], { type: "image/png" }),
      "test_cover.png"
    );
    encodeForm.append(
      "secret",
      new Blob([secretBuf], { type: "image/png" }),
      "test_secret.png"
    );

    const encRes = await fetch(`${BASE_URL}/encode`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken}` },
      body: encodeForm,
    });
    assert.equal(encRes.status, 200);
    assert.ok(encRes.headers.get("X-Stego-Bits"));
    assert.ok(encRes.headers.get("X-Stego-PSNR"));
    const encodeRecordId = encRes.headers.get("X-Record-Id");
    assert.ok(encodeRecordId);
    const stegoBuf = Buffer.from(await encRes.arrayBuffer());

    const decodeForm = new FormData();
    decodeForm.append(
      "stego",
      new Blob([stegoBuf], { type: "image/png" }),
      "test_stego.png"
    );

    const decRes = await fetch(`${BASE_URL}/decode`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken}` },
      body: decodeForm,
    });
    assert.equal(decRes.status, 200);
    assert.ok(decRes.headers.get("X-Decode-Mode"));
    const decodeRecordId = decRes.headers.get("X-Record-Id");
    assert.ok(decodeRecordId);
    const recoveredBuf = Buffer.from(await decRes.arrayBuffer());
    const recoveredMeta = await sharp(recoveredBuf).metadata();
    assert.equal(recoveredMeta.width, 64);
    assert.equal(recoveredMeta.height, 64);
    console.log("PASS: POST /encode & POST /decode round-trip");

    // 11. User records search & delete
    const recSearch = await apiJson(
      "/api/records?search=test_cover&operation=encode",
      { headers: { Authorization: `Bearer ${userToken}` } }
    );
    assert.equal(recSearch.status, 200);
    assert.equal(recSearch.data.records.length, 1);

    const delEnc = await apiJson(`/api/records/${encodeRecordId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delEnc.status, 200);
    assert.equal(delEnc.data.deleted, true);

    const delDec = await apiJson(`/api/records/${decodeRecordId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(delDec.status, 200);
    console.log("PASS: GET /api/records & DELETE /api/records/:id");

    // 12. External API integration
    const extList = await apiJson("/api/external/sample-covers", {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(extList.status, 200);
    assert.equal(extList.data.items.length, 6);
    assert.ok(extList.data.items[0].proxyUrl.startsWith("/api/external/sample-cover/"));

    const extImg = await fetch(
      `${BASE_URL}${extList.data.items[0].proxyUrl}`,
      { headers: { Authorization: `Bearer ${userToken}` } }
    );
    assert.equal(extImg.status, 200);
    const extBuf = Buffer.from(await extImg.arrayBuffer());
    assert.ok(extBuf.length > 100);
    console.log("PASS: GET /api/external/sample-covers & proxy");

    // 13. Admin records & audit logs
    const adminRecs = await apiJson("/api/admin/records", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminRecs.status, 200);
    assert.ok(adminRecs.data.records.length >= 3);

    const adminLogs = await apiJson("/api/admin/audit-logs", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminLogs.status, 200);
    assert.ok(adminLogs.data.logs.length >= 3);
    console.log("PASS: GET /api/admin/records & /api/admin/audit-logs");

    // 14. Clean up temp user
    const delUser = await apiJson(`/api/admin/users/${tempUserId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delUser.status, 200);
    assert.equal(delUser.data.deleted, true);
    console.log("PASS: DELETE /api/admin/users/:id (cleanup)");

    console.log("\nALL BACKEND API TESTS PASSED.");
  } finally {
    serverProc.kill();
    if (stderrBuf.trim()) {
      console.error("Server stderr:", stderrBuf.trim());
    }
  }
}

runTests().catch((err) => {
  console.error("TEST FAILURE:", err);
  process.exit(1);
});
