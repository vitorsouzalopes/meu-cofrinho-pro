const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const marker = "synthetic-private-detail";
const env = {
  SUPABASE_URL: "https://supabase.example.test",
  SUPABASE_ANON_KEY: "synthetic-public-key",
  SUPABASE_SERVICE_ROLE_KEY: "synthetic-server-credential",
  FCM_SERVICE_ACCOUNT_JSON: `{"private_key": ${marker}}`,
};

function loadHandler(name, overrides = {}, quota = async () => ({ data: true, error: null })) {
  const file = path.join(__dirname, "..", "functions", name, "index.ts");
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const logs = [];
  let handler;
  vm.runInNewContext(outputText, {
    exports: {},
    require: (id) => {
      if (id.includes("@supabase/supabase-js")) {
        return { createClient: () => ({
          auth: { getUser: async () => ({ data: { user: { id: "test-user" } } }) },
          rpc: quota,
        }) };
      }
      if (id.includes("firebase-admin")) return {};
      throw new Error("Unexpected dependency");
    },
    Deno: { env: { get: key => env[key] }, serve: fn => { handler = fn; } },
    console: { log: (...args) => logs.push(args), error: (...args) => logs.push(args) },
    Request,
    Response,
    atob,
    ...overrides,
  }, { filename: file });
  return { handler, logs };
}

function request(body, token = env.SUPABASE_SERVICE_ROLE_KEY) {
  return new Request("https://edge.example.test", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

async function assertSanitized(response, logs, status, error) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.error, error);
  assert.equal(body.details, undefined);
  assert.ok(!JSON.stringify(body).includes(marker));
  assert.ok(!logs.flat().map(String).join(" ").includes(marker));
}

test("send-fcm rejects a regular session before reading the request body", async () => {
  const { handler, logs } = loadHandler("send-fcm");
  const input = request({ user_id: "test-user", title: "Test", body: "Test", force: true }, "synthetic-user-session");
  const response = await handler(input);
  assert.equal(response.status, 401);
  assert.equal(input.bodyUsed, false);
  assert.deepEqual(logs, []);
});

test("notify-event forwards a regular session through the server credential", async () => {
  let forwarded;
  const { handler } = loadHandler("notify-event", {
    crypto,
    fetch: async (url, options) => {
      forwarded = { url, headers: options.headers, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({ ok: true }));
    },
  });
  const response = await handler(request({ event: "salary", payload: {}, force: true }, "synthetic-user-session"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).fcm, true);
  assert.equal(forwarded.headers.Authorization, `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  assert.equal(forwarded.body.user_id, "test-user");
  assert.equal(forwarded.body.force, undefined);
});

test("notify-event rejects above-quota requests before sending push", async () => {
  let sent = false;
  const { handler } = loadHandler("notify-event", {
    fetch: async () => { sent = true; return new Response(); },
  }, async (name, args) => {
    assert.equal(name, "consume_notification_event_quota");
    assert.equal(args.p_user_id, "test-user");
    return { data: false, error: null };
  });
  const response = await handler(request({ event: "salary", payload: {} }, "synthetic-user-session"));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(sent, false);
});

test("notify-event server calls do not consume the client quota", async () => {
  let quotaCalls = 0;
  const { handler } = loadHandler("notify-event", {
    crypto,
    fetch: async () => new Response(JSON.stringify({ ok: true })),
  }, async () => {
    quotaCalls++;
    return { data: false, error: null };
  });
  const response = await handler(request({ user_id: "test-user", event: "salary", payload: {} }));
  assert.equal(response.status, 200);
  assert.equal(quotaCalls, 0);
});

test("send-fcm hides malformed Firebase credential details", async () => {
  const { handler, logs } = loadHandler("send-fcm");
  const response = await handler(request({ user_id: "test-user", title: "Test", body: "Test" }));
  await assertSanitized(response, logs, 500, "Serviço de notificações indisponível.");
});

test("notify-event hides failures returned by send-fcm", async () => {
  const { handler, logs } = loadHandler("notify-event", {
    fetch: async () => new Response(JSON.stringify({ error: marker }), { status: 500 }),
  });
  const response = await handler(request({ user_id: "test-user", event: "salary", payload: {} }));
  await assertSanitized(response, logs, 502, "Não foi possível entregar a notificação.");
});
