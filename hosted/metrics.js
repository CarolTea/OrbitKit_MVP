import { createHash, createHmac } from "node:crypto";
import postgres from "npm:postgres@3.4.7";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL"), {
  prepare: false,
  max: 2,
  idle_timeout: 10,
  connect_timeout: 6,
});
const site = "https://orbitkit-stellar.vercel.app";
const headers = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-orbit-key",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const reply = (body, status = 200) => Response.json(body, { headers, status });
const hash = (s) => createHash("sha256").update(s).digest("hex");
const pseudonym = (s) =>
  createHmac("sha256", Deno.env.get("SUPABASE_DB_URL"))
    .update("orbit-metrics:" + s)
    .digest("hex");
const uuid = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    v,
  );
const channels = [
  "whatsapp",
  "x",
  "dorahacks",
  "telegram",
  "linkedin",
  "github",
  "stellar",
  "direct",
  "other",
];
const campaigns = ["stellar", "full-orbit", "builders", "community", "none"];
async function report(days, started) {
  const [period] =
    await sql`select greatest(${started}::timestamptz, ((now() at time zone 'America/Sao_Paulo')::date - (${days}::int-1))::timestamp at time zone 'America/Sao_Paulo') as since`;
  const since = period.since;
  const totals = await sql`
 with events as (
 select *, (created_at at time zone 'America/Sao_Paulo')::date as day
 from orbit.metric_events where created_at >= ${since}
 )
 select to_char(day,'YYYY-MM-DD') as day, channel,campaign,network,model,
 count(distinct visitor)::int visitors,
 count(distinct page)::int visits,
 count(distinct visitor) filter(where kind in ('start','finish'))::int starters,
 count(distinct visitor) filter(where kind='finish')::int testers,
 count(distinct (visitor,event_id)) filter(where kind in ('start','finish'))::int starts,
 count(*) filter(where kind='finish')::int finishes,
 count(*) filter(where kind='github')::int github,
 count(*) filter(where kind='npm')::int npm,
 count(*) filter(where kind='console')::int console
 from events group by grouping sets ((),(day),(channel,campaign),(network,model))
 having grouping(network)=1 or network is not null
 order by day desc nulls last, testers desc, visitors desc`;
  const [cloud] = await sql`
 select (select count(*)::int from orbit.workspaces where created_at>=${since}) workspaces,
 count(distinct d.owner)::int active,
 count(c.id) filter(where d.body->>'mode'='Sandbox')::int sandbox,
 count(c.id) filter(where d.body->>'mode'='Testnet')::int testnet
 from orbit.deposits d join orbit.workspaces w on d.owner=w.id
 join orbit.credits c on c.id=d.id
 where c.created_at>=${since} and w.created_at>=${started} and d.created_at>=${started}`;
  return reply({ since, started, totals, cloud });
}
Deno.serve(async (req) => {
  try {
    if (req.headers.get("origin") !== site) return reply({}, 403);
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply({}, 405);
    const admin = req.headers.has("x-orbit-key");
    const ip = (req.headers.get("x-forwarded-for") || "unknown")
      .split(",")
      .at(-1)
      .trim();
    const bucket = pseudonym(
      (admin ? "admin" : "events") + Math.floor(Date.now() / 60000) + ":" + ip,
    );
    const [rate] =
      await sql`insert into orbit.metric_limits values(${bucket},1,now()+interval '2 minutes')
 on conflict(bucket) do update set hits=orbit.metric_limits.hits+1 returning hits`;
    if (rate.hits > (admin ? 20 : 240)) return reply({}, 429);
    if (admin) {
      const key = req.headers.get("x-orbit-key");
      if (!/^[0-9a-f]{64}$/.test(key)) return reply({}, 401);
      const [access] =
        await sql`select started_at from orbit.metric_access where key_hash=${hash(key)}`;
      if (!access) return reply({}, 401);
      const days = Number(new URL(req.url).searchParams.get("days") || 7);
      if (![1, 7, 30].includes(days)) return reply({}, 400);
      return await report(days, access.started_at);
    }
    if (Number(req.headers.get("content-length")) > 768) return reply({}, 413);
    const raw = await req.text();
    if (raw.length > 768) return reply({}, 413);
    let e;
    try {
      e = JSON.parse(raw);
    } catch {
      return reply({}, 400);
    }
    if (
      !e ||
      !uuid(e.visitor) ||
      !uuid(e.page) ||
      !uuid(e.id) ||
      !channels.includes(e.channel) ||
      !campaigns.includes(e.campaign) ||
      !["visit", "start", "finish", "github", "npm", "console"].includes(e.kind)
    )
      return reply({}, 400);
    const demo = ["start", "finish"].includes(e.kind);
    if (
      demo &&
      (!["classic", "direct", "smart"].includes(e.model) ||
        !["arc", "ethereum", "solana"].includes(e.network))
    )
      return reply({}, 400);
    if (
      /bot\b|crawler|spider|headless|facebookexternalhit|preview/i.test(
        req.headers.get("user-agent") || "",
      )
    )
      return reply({}, 202);
    await sql`insert into orbit.metric_events(visitor,page,event_id,kind,channel,campaign,network,model)
 values(${pseudonym(e.visitor)},${e.page},${e.id},${e.kind},${e.channel},${e.campaign},${demo ? e.network : null},${demo ? e.model : null})
 on conflict do nothing`;
    return reply({}, 202);
  } catch {
    return reply({}, 503);
  }
});
