import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { Buffer } from "node:buffer";

// The public demo only posts to platform-managed HTTPS origins. No wildcards
// over customer DNS zones, arbitrary ports, IP literals or redirect following.
export function endpoint(value) {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    /[\\\s#?@]/.test(value)
  )
    return null;
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      u.pathname === "/"
    )
      return null;
    if (
      !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.(vercel\.app|netlify\.app|supabase\.co)$/.test(
        u.hostname,
      )
    )
      return null;
    return u;
  } catch {
    return null;
  }
}
export function event(d) {
  return {
    id: d.id,
    type: "deposit.settled",
    mode: d.mode,
    customer: d.customer,
    mux: d.mux,
    treasury: d.treasury ?? "classic",
    ...(d.treasury === "direct" ? { destinationAddress: d.address } : {}),
    amount: (d.units / 1e6).toFixed(6),
    units: d.units,
    asset: "USDC",
    source: d.source,
    destination: "stellar",
    ...(d.mode === "Testnet"
      ? { sourceTx: d.sourceTx, stellar: d.stellar }
      : {}),
  };
}
export async function enqueue(t, owner, payload) {
  await t`insert into orbit.deliveries(id,owner,revision,payload)
 select ${payload.id},owner,revision,${t.json(payload)} from orbit.hooks where owner=${owner} for share`;
}
const mac = (secret, time, body) =>
  createHmac("sha256", secret)
    .update(time + "." + body)
    .digest("hex");
export async function sendHook(url, secret, payload, post = fetch) {
  const target = endpoint(url);
  if (!target) return 0;
  const time = String(Math.floor(Date.now() / 1000)),
    body = JSON.stringify(payload);
  try {
    const res = await post(target.href, {
      method: "POST",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(4500),
      headers: {
        "Content-Type": "application/json",
        "X-Orbit-Timestamp": time,
        "X-Orbit-Signature": mac(secret, time, body),
      },
    });
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
}
export async function deliver(sql) {
  const jobs = await sql`with batch as (
 select id from orbit.deliveries where due<=now() order by due limit 6 for update skip locked
 ) update orbit.deliveries j set status='sending',due=now()+interval '2 minutes',attempts=attempts+1
 from batch b where j.id=b.id returning j.id,j.attempts,j.payload,j.revision`;
  await Promise.allSettled(
    jobs.map(async (job) => {
      const [h] =
        await sql`select v.decrypted_secret as config from orbit.hooks h join vault.decrypted_secrets v on v.id=h.vault_id where h.revision=${job.revision}`;
      if (!h) return;
      const { url, secret } = JSON.parse(h.config);
      const code = await sendHook(url, secret, job.payload);
      const status =
        code >= 200 && code < 300
          ? "delivered"
          : job.attempts >= 4
            ? "failed"
            : "retrying";
      const delay = [30, 120, 600][job.attempts - 1] ?? 0;
      await sql`update orbit.deliveries set status=${status},code=${code},due=case when ${status}::text='retrying' then now()+${delay}*interval '1 second' else null end where id=${job.id} and status='sending' and attempts=${job.attempts}`;
    }),
  );
}
export async function disable(t, owner) {
  const [old] =
    await t`delete from orbit.hooks where owner=${owner} returning vault_id`;
  if (old) {
    await t`update orbit.deliveries set status='cancelled',due=null where owner=${owner} and due is not null`;
    await t`delete from vault.secrets where id=${old.vault_id}`;
  }
}
export async function manage(sql, owner, digest, body, fail) {
  if (!body) {
    const [hook] = await sql`select host from orbit.hooks where owner=${owner}`;
    const deliveries =
      await sql`select id,payload->>'type' as type,payload->>'mode' as mode,payload->>'source' as source,payload->>'treasury' as treasury,created_at,status,attempts,code,due from orbit.deliveries where owner=${owner} order by created_at desc limit 20`;
    return { host: hook?.host ?? null, deliveries };
  }
  return sql.begin(async (t) => {
    const [active] =
      await t`select id from orbit.workspaces where id=${owner} and digest=${digest} for update`;
    if (!active) fail(401, "Invalid workspace key");
    if (body.action === "test") {
      const [hook] =
        await t`select owner from orbit.hooks where owner=${owner}`;
      if (!hook) fail(409, "Set up a webhook first");
      const id = randomUUID();
      await enqueue(t, owner, { type: "webhook.test", id, mode: "Sandbox" });
      return { id };
    }
    if (body.action === "disable") {
      await disable(t, owner);
      return { disabled: true };
    }
    if (body.action !== "configure") fail(400, "Unknown action");
    const demo = body.url === "demo";
    const target = endpoint(
      demo
        ? Deno.env.get("SUPABASE_URL") + "/functions/v1/orbit/inbox"
        : body.url,
    );
    if (!target)
      fail(
        400,
        "Use an HTTPS path on a vercel.app, netlify.app or supabase.co subdomain without query parameters.",
      );
    await disable(t, owner);
    const secret = randomBytes(32).toString("hex");
    const data = JSON.stringify({ secret, url: target.href });
    const [{ vault_id }] =
      await t`select vault.create_secret(${data}) as vault_id`;
    const host = demo ? "Demo receiver" : target.hostname;
    await t`insert into orbit.hooks(owner,revision,vault_id,host) values(${owner},${randomUUID()},${vault_id},${host})`;
    return { secret, host };
  });
}
// First-party receiver for developers without a server. Only accepts signed,
// in-flight demo requests. No request data is returned or logged.
export async function receive(sql, req, raw, id) {
  const time = req.headers.get("x-orbit-timestamp") ?? "",
    sig = req.headers.get("x-orbit-signature") ?? "";
  if (
    !/^\d{10}$/.test(time) ||
    Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    return false;
  const [row] =
    await sql`select v.decrypted_secret as config from orbit.deliveries d join orbit.hooks h using(revision) join vault.decrypted_secrets v on v.id=h.vault_id where d.id=${id} and d.status='sending' and h.host='Demo receiver'`;
  return (
    !!row &&
    timingSafeEqual(
      Buffer.from(sig),
      Buffer.from(mac(JSON.parse(row.config).secret, time, raw)),
    )
  );
}
