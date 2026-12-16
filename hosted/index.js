import {
  deliver,
  disable,
  manage,
  enqueue,
  event,
  receive,
} from "./webhooks.js";
import { Buffer } from "node:buffer";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "npm:postgres@3.4.7";
import * as S from "@stellar/stellar-sdk";
import {
  destination,
  checkSmart,
  checkDirect,
  target,
  request,
  issuer,
  asset,
  prepare,
  send,
  balance,
  wait,
} from "../server/chain.js";
import {
  check,
  checkFee,
  advance,
  validate,
  verifyEvents,
} from "../server/bridge.js";
import { transaction, route } from "../server/routes.js";
import { routes } from "../sdk/routes.js";
import proof from "./receipts.json" with { type: "json" };
const sql = postgres(Deno.env.get("SUPABASE_DB_URL"), {
  prepare: false,
  max: 2,
  idle_timeout: 15,
  connect_timeout: 8,
});
const digest = (s) => createHash("sha256").update(s).digest("hex");
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
const fail = (status, error) => {
  throw json({ error }, status);
};
async function limit(name, max, minutes = 1) {
  const [row] =
    await sql`insert into orbit.limits(bucket,expires) values(${name},now()+${minutes}*interval '1 minute')
 on conflict(bucket) do update set hits=case when orbit.limits.expires<=now() then 1 else orbit.limits.hits+1 end,expires=case when orbit.limits.expires<=now() then excluded.expires else orbit.limits.expires end returning hits`;
  if (row.hits > max) fail(429, "Demo quota reached. Try again later.");
}
async function setup() {
  const seed = await sql.begin(async (t) => {
    await t`select id from orbit.worker for update`;
    const [old] =
      await t`select decrypted_secret as value from vault.decrypted_secrets where name='orbit_testnet'`;
    if (old) return old.value;
    const value = S.Keypair.random().secret();
    await t`select vault.create_secret(${value},'orbit_testnet')`;
    return value;
  });
  const signer = S.Keypair.fromSecret(seed),
    base = signer.publicKey();
  let a;
  try {
    a = await balance(base);
  } catch (e) {
    if (e.status !== 404) throw e;
    await request("https://friendbot.stellar.org/?addr=" + base, {
      signal: AbortSignal.timeout(45000),
    });
    a = await balance(base);
  }
  if (
    !a.balances.some(
      (b) => b.asset_code === "USDC" && b.asset_issuer === issuer,
    )
  )
    await wait(
      await send(
        await prepare(signer, S.Operation.changeTrust({ asset }), false),
      ),
    );
  await check(signer);
  await sql`update orbit.worker set public_key=${base}`;
  return signer;
}
async function settle(d) {
  return sql.begin(async (t) => {
    const [credit] =
      await t`insert into orbit.credits(id,nonce) values(${d.id},${d.nonce}) on conflict do nothing returning id`;
    if (!credit) return false;
    const [{ owner }] =
      await t`update orbit.deposits set body=${t.json({ ...d, status: "Settled", error: null })} where id=${d.id} returning owner`;
    await enqueue(t, owner, event(d));
    return true;
  });
}
async function worker(ticket) {
  if (!/^[0-9a-f-]{36}$/.test(ticket)) fail(401, "Worker only");
  const [lock] =
    await sql`update orbit.worker set ticket=null,lease_until=now()+interval '100 seconds' where ticket=${ticket}::uuid and (lease_until is null or lease_until<now()) returning public_key`;
  if (!lock) fail(403, "Expired ticket");
  try {
    if (!lock.public_key) {
      await setup();
      return json({ ready: true });
    }
    await deliver(sql).catch(() => console.error("Webhook worker failed"));
    const [secret] =
      await sql`select decrypted_secret as value from vault.decrypted_secrets where name='orbit_testnet'`;
    const signer = S.Keypair.fromSecret(secret.value);
    if (signer.publicKey() !== lock.public_key)
      throw Error("Treasury mismatch");
    const [row] =
      await sql`update orbit.deposits set next_attempt=now()+interval '12 seconds',attempts=attempts+1 where id=(select id from orbit.deposits where body->>'status' in ('Attesting','Minting') and next_attempt<=now() and attempts<240 order by next_attempt limit 1) returning body,attempts`;
    if (row) {
      const d = row.body;
      const save = async (x) => {
        await sql`update orbit.deposits set body=${sql.json(x)} where id=${x.id} and body->>'status'<>'Settled'`;
      };
      try {
        await advance(d, save, settle, signer);
      } catch (e) {
        const mismatch = e.message === "Message does not match deposit";
        await save({
          ...d,
          error: mismatch
            ? "Payment details do not match. Contact support."
            : "Verification pending. Do not pay again.",
          ...(mismatch ? { status: "Review" } : {}),
        });
      }
      if (row.attempts >= 240)
        await sql`update orbit.deposits set body=body||'{"status":"Review","error":"Manual review needed. Do not pay again."}'::jsonb where id=${d.id} and body->>'status'<>'Settled'`;
    }
    return json({ processed: !!row });
  } finally {
    await sql`update orbit.worker set lease_until=null`;
  }
}
async function handle(req) {
  const path = new URL(req.url).pathname.split("/").filter(Boolean);
  const [resource, id, action, extra] = path.slice(
    path.lastIndexOf("orbit") + 1,
  );
  const post = req.method === "POST";
  if (extra || (!post && req.method !== "GET"))
    fail(405, "Unsupported request");
  if (resource === "tick" && post)
    return worker(req.headers.get("x-orbit-ticket") ?? "");
  if (resource === "health" && !post) {
    const [w] = await sql`select public_key from orbit.worker`;
    return json({
      service: "OrbitKit",
      network: "Stellar Testnet",
      sources: Object.keys(routes),
      sandbox: true,
      testnet: !!w.public_key,
    });
  }
  if (resource === "proof" && !post) {
    const seen = new Set();
    for (const { row, message, events } of proof) {
      if (validate(message, row) !== row.nonce || seen.has(row.nonce))
        throw Error("Evidence mismatch");
      verifyEvents(events, row);
      seen.add(row.nonce);
    }
    return json(proof.map((p) => p.row));
  }
  let body = {};
  if (post) {
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      fail(415, "Expected JSON");
    const raw = await req.text();
    if (raw.length > 2048) fail(413, "Too large");
    try {
      body = JSON.parse(raw);
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw Error();
    } catch {
      fail(400, "Invalid JSON");
    }
    if (resource === "inbox" && !id) {
      if (!(await receive(sql, req, raw, body.id)))
        fail(403, "Invalid delivery");
      return json({ received: true });
    }
  }
  if (resource === "workspaces" && !id && post) {
    const ip = (req.headers.get("x-forwarded-for") ?? "unknown")
      .split(",")
      .at(-1)
      .trim();
    await limit("create", 60, 60);
    await limit("ip:" + digest(ip), 12, 30);
    const key = "ok_test_" + randomBytes(32).toString("hex");
    const [w] =
      await sql`insert into orbit.workspaces(digest) values(${digest(key)}) returning id`;
    return json({ workspaceId: w.id, key }, 201);
  }
  if (resource === "deposits" && id) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        id,
      )
    )
      fail(404, "Unknown session");
    const [row] = await sql`select body from orbit.deposits where id=${id}`;
    if (!row) fail(404, "Unknown session");
    const d = row.body;
    if (!post && !action) return json(d);
    if (!post) fail(405, "POST required");
    const source = body.source ?? "arc";
    try {
      route(source);
    } catch {
      fail(400, "Unknown network");
    }
    if (action === "simulate" && d.mode === "Sandbox")
      return json({
        fresh: await settle({ ...d, source, nonce: "demo-" + id }),
      });
    if (d.mode !== "Testnet") fail(400, "Unsupported action");
    if (action === "preflight" && d.status === "Awaiting") {
      await limit("pre:" + id, 6);
      await Promise.all([
        checkFee(source),
        d.treasury === "direct"
          ? checkDirect(d.address, d.units).catch(() =>
              fail(400, "Check the receiving wallet and USDC trustline"),
            )
          : d.treasury === "smart"
            ? checkSmart()
            : check(S.Keypair.fromPublicKey(d.base)),
      ]);
      return json({ source, bridgeFee: 0 });
    }
    if (action === "track") {
      let sourceTx;
      try {
        sourceTx = transaction(source, body.hash);
      } catch {
        fail(400, "Invalid transaction");
      }
      if (d.sourceTx === sourceTx && d.source === source)
        return json({ source, sourceTx });
      const info = {
        source,
        sourceTx,
        status: "Attesting",
        trackedAt: Date.now(),
        ...(source === "arc" ? { arc: sourceTx } : {}),
      };
      const [saved] =
        await sql`update orbit.deposits set body=body || ${sql.json(info)}::jsonb,next_attempt=now() where id=${id} and body->>'status'='Awaiting' returning id`;
      if (!saved) fail(409, "Already tracking");
      return json({ source, sourceTx });
    }
    fail(400, "Unsupported action");
  }
  if (
    id ||
    !["customers", "chains", "deposits", "revoke", "webhook"].includes(resource)
  )
    fail(404, "Not found");
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer ok_test_[0-9a-f]{64}$/.test(auth))
    fail(401, "Workspace key required");
  const [workspace] =
    await sql`select id from orbit.workspaces where digest=${digest(auth.slice(7))}`;
  if (!workspace) fail(401, "Invalid workspace key");
  const owner = workspace.id;
  if (resource === "webhook") {
    if (post) {
      await limit("hook:" + owner, 10);
      await limit("hooks-total:" + owner, 60, 1440);
    }
    return json(
      await manage(
        sql,
        owner,
        digest(auth.slice(7)),
        post ? body : undefined,
        fail,
      ),
    );
  }
  if (!post && resource === "deposits") {
    const rows =
      await sql`select body from orbit.deposits where owner=${owner} order by created_at desc`;
    return json(rows.map((r) => r.body));
  }
  if (resource === "revoke" && post) {
    await sql.begin(async (t) => {
      await t`update orbit.workspaces set digest=${digest(randomUUID())} where id=${owner}`;
      await disable(t, owner);
    });
    return json({ revoked: true });
  }
  const [{ public_key: base }] = await sql`select public_key from orbit.worker`;
  if (!post && resource === "chains") {
    const names =
      await sql`select name,mux from orbit.customers where owner=${owner} order by mux`;
    return json({
      base,
      hosted: true,
      destination: "stellar",
      sources: Object.keys(routes),
      customers: Object.fromEntries(names.map((x) => [x.name, x.mux])),
    });
  }
  if (!post || !["customers", "deposits"].includes(resource))
    fail(405, "Unsupported request");
  const { customer, units, mode } = body;
  if (
    body.treasury !== undefined &&
    !["classic", "smart", "direct"].includes(body.treasury)
  )
    fail(400, "Invalid treasury");
  if (
    typeof customer !== "string" ||
    !/^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,63}$/u.test(customer) ||
    customer.trim() !== customer
  )
    fail(400, "Invalid customer ID");
  if (resource === "deposits") {
    if (
      !["Sandbox", "Testnet"].includes(mode) ||
      !Number.isInteger(units) ||
      units < 1000 ||
      units > 100000000
    )
      fail(400, "Check mode and amount");
    if (mode === "Testnet" && !base) fail(503, "Testnet setup pending");
  }
  await limit("write:" + owner, 30);
  await limit("total:" + owner, 300, 1440);
  const [c] =
    await sql`insert into orbit.customers(owner,name) values(${owner},${customer}) on conflict(owner,name) do update set name=excluded.name returning mux`;
  if (resource === "customers") return json({ customer, mux: c.mux });
  const treasury =
    mode === "Testnet"
      ? base
      : S.Keypair.fromRawEd25519Seed(Buffer.alloc(32, 8)).publicKey();

  const sessionId = randomUUID();
  let dest;
  try {
    dest = destination(
      treasury,
      c.mux,
      body.treasury,
      body.destinationAddress,
      sessionId,
    );
    if (mode === "Testnet" && body.treasury === "direct")
      await checkDirect(dest.address, units);
  } catch {
    fail(
      400,
      "Check the treasury model, Stellar G address and Testnet USDC trustline",
    );
  }
  const d = {
    id: sessionId,
    customer,
    units,
    mode,
    ...dest,
    mux: c.mux,

    target: "0x" + target,

    status: "Awaiting",
    created: Date.now(),
  };
  await sql`insert into orbit.deposits(id,owner,body) values(${d.id},${owner},${sql.json(d)})`;
  return json(d, 201);
}
Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    if (err instanceof Response) return err;
    if (err.code === "23505") return json({ error: "Already tracked" }, 409);
    console.error("Orbit request failed", err.name, err.code, err.status);
    return json({ error: "Service unavailable. Please retry." }, 503);
  }
});
