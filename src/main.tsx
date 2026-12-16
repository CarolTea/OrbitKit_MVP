import { routes } from "../sdk/routes.js";
import type { Source } from "../sdk";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Orbit,
  LayoutGrid,
  ArrowDownLeft,
  Users,
  Code2,
  ArrowRight,
  Copy,
  Check,
  Plus,
  X,
  ChevronRight,
  ArrowUpRight,
  Wallet,
  Radio,
  Globe,
  RefreshCw,
} from "lucide-react";
import QRCode from "qrcode";
import { orbit, type Session } from "../sdk";
import "./style.css";
const hosted = import.meta.env.VITE_HOSTED === "1";
const currentKey = sessionStorage.getItem("orbitKey") || "";
const api = orbit(
  "",
  new URLSearchParams(location.search).has("pay") ? "" : currentKey,
);
const fmt = (v: number) =>
  (v / 1e6).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
const samples = ["Ana", "João", "Maria"];
const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-6);
const direct = new URLSearchParams(location.search).get("pay");
function CopyText({ value }: { value: string }) {
  const [ok, set] = useState(false);
  return (
    <button
      title="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set(true);
          setTimeout(() => set(false), 1500);
        } catch {
          prompt("Copy", value);
        }
      }}
    >
      {ok ? <Check /> : <Copy />}
    </button>
  );
}
function Mark() {
  return (
    <div className="brand">
      <Orbit size={30} />
      OrbitKit
    </div>
  );
}
function Avatar({ name }: { name: string }) {
  return (
    <b className={"avatar p" + Math.max(0, samples.indexOf(name))}>{name[0]}</b>
  );
}
function Art() {
  return (
    <svg className="art" viewBox="0 0 460 220" aria-hidden="true">
      <defs>
        <radialGradient id="a" cx=".3" cy=".25" r=".78">
          <stop stopColor="#f3ffdb" />
          <stop offset=".4" stopColor="#b2fac1" />
          <stop offset="1" stopColor="#1a9b7b" />
        </radialGradient>
      </defs>
      <g
        transform="rotate(-25 235 110)"
        fill="none"
        stroke="#bbf6cf"
        strokeWidth=".8"
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
          <ellipse
            key={i}
            cx="235"
            cy="110"
            rx={102 + i * 15}
            ry={40 + i * 8}
            opacity={0.65 - i * 0.045}
          />
        ))}
      </g>
      <circle cx="238" cy="112" r="61" fill="url(#a)" />
      <path
        d="M70 210Q170 212 361 37"
        stroke="white"
        fill="none"
        opacity=".8"
      />
      <circle cx="360" cy="37" r="9" fill="#ddffac" />
      <circle cx="122" cy="195" r="6" fill="#fff" />
    </svg>
  );
}
function Checkout({
  row,
  refresh,
}: {
  row: Session;
  refresh: () => Promise<void>;
}) {
  const [qr, Q] = useState(""),
    [note, N] = useState(""),
    [busy, B] = useState(false);
  const url = location.origin + "/?pay=" + row.id;
  const demo = row.mode === "Sandbox",
    done = row.status === "Settled";
  const pending = "orbit:pending:" + row.id;
  const saved = localStorage.getItem(pending);
  const legacy = localStorage.getItem("arc:" + row.id);
  const [choice, choose] = useState<Source>(() =>
    saved ? JSON.parse(saved).source : "arc",
  );
  const source = row.source ?? (legacy ? "arc" : choice);
  const route = routes[source];
  const hash = row.sourceTx ?? row.arc;
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 160 }).then(Q);
  }, [url]);
  async function run() {
    B(true);
    try {
      if (demo) {
        const r = await api.simulate(row.id, source);
        N(
          r.fresh
            ? "Simulated credit recorded."
            : "Duplicate ignored. Balance unchanged.",
        );
      } else {
        let h: string | undefined = saved ? JSON.parse(saved).hash : legacy;
        if (!h) {
          const wallet = window as any;
          if (source === "solana" && !(wallet.phantom?.solana ?? wallet.solana))
            throw Error("Open in Phantom with Solana Devnet enabled.");
          if (source !== "solana" && !wallet.ethereum)
            throw Error("Open in an EVM wallet browser.");
          N("Checking Stellar and Circle fees…");
          await api.preflight(row.id, source);
          N("Connect your wallet");
          if (source === "solana") {
            wallet.Buffer ??= (await import("buffer")).Buffer;
            h = await (
              await import("../sdk/solana")
            ).pay(row, wallet.phantom?.solana ?? wallet.solana, N);
          } else {
            h = await (
              await import("../sdk/arc")
            ).pay(row, wallet.ethereum, N, undefined, source);
          }
          localStorage.setItem(pending, JSON.stringify({ source, hash: h }));
        }
        await api.track(row.id, h, source);
        localStorage.removeItem(pending);
        localStorage.removeItem("arc:" + row.id);
        N("");
      }
      await refresh();
    } catch (e: any) {
      N(
        String(e.shortMessage || e.message || "Wallet request failed").slice(
          0,
          220,
        ),
      );
    } finally {
      B(false);
    }
  }
  return (
    <div className="checkout">
      <small>
        {row.mode} · {demo ? "No funds move" : "Test assets only"}
      </small>
      {row.treasury === "smart" && (
        <p>
          Smart Treasury · Experimental
          <br />
          Shared test vault · No withdrawals in this demo
        </p>
      )}
      <h2>{done ? "Deposit settled" : "Deposit for " + row.customer}</h2>
      <h1>
        {fmt(row.units)} <em>USDC</em>
      </h1>
      {row.status === "Awaiting" && !saved && !legacy && (
        <fieldset className="sources" disabled={busy}>
          <legend>Pay from</legend>
          {(Object.keys(routes) as Source[]).map((x) => (
            <label key={x}>
              <input
                type="radio"
                name="source"
                value={x}
                checked={x === source}
                onChange={() => {
                  choose(x);
                  N("");
                }}
              />
              <span>{routes[x].label}</span>
              <small>{routes[x].gas} gas</small>
            </label>
          ))}
        </fieldset>
      )}
      <div className="route">
        <Globe /> {route.label} <ArrowRight /> Stellar Testnet
      </div>
      {window.top !== window.self && (
        <a href={url} target="_blank">
          Open in wallet browser ↗
        </a>
      )}
      <p>
        {row.treasury === "direct" ? (
          <strong style={{ overflowWrap: "anywhere" }}>
            Direct · Verify the receiving wallet before paying
            <br />
            {row.address}
          </strong>
        ) : (
          <>
            Recipient #{row.mux} · {short(row.address)}
          </>
        )}{" "}
        <CopyText value={row.address} />
      </p>
      {!done && row.status === "Awaiting" && !direct && (
        <div className="share">
          <img src={qr} />
          <div>
            <strong>
              Payment link <CopyText value={url} />
            </strong>
            <p>Open on a device that can reach this server.</p>
            <a href={url} target="_blank">
              Open checkout ↗
            </a>
          </div>
        </div>
      )}
      {!demo && (
        <p>
          Standard CCTP · zero bridge fee required. Allow {route.gas} for
          network costs.{" "}
          {source === "solana"
            ? "Use Devnet and allow SOL for account rent."
            : source === "ethereum"
              ? "Sepolia finality may take several minutes."
              : ""}{" "}
          <a target="_blank" href="https://faucet.circle.com/">
            Get test USDC ↗
          </a>
        </p>
      )}
      {hash && (
        <p>
          <a
            href={
              route.explorer +
              hash +
              (source === "solana" ? "?cluster=devnet" : "")
            }
            target="_blank"
          >
            {route.label} burn ↗
          </a>{" "}
          · {row.status}
        </p>
      )}
      {row.stellar && (
        <p>
          <a
            href={"https://stellar.expert/explorer/testnet/tx/" + row.stellar}
            target="_blank"
          >
            Stellar transaction ↗
          </a>
        </p>
      )}
      {(demo || row.status === "Awaiting") && (
        <button disabled={busy} className="primary wide" onClick={run}>
          {busy
            ? "Processing…"
            : demo
              ? done
                ? "Replay event"
                : "Simulate deposit"
              : saved || legacy
                ? "Resume tracking"
                : "Connect wallet & pay"}
          <ArrowRight />
        </button>
      )}
      {note && <p role="status">{note}</p>}
      {row.error && <p role="alert">{row.error}</p>}
    </div>
  );
}
function Welcome() {
  const [key, setKey] = useState(""),
    [fresh, show] = useState(false),
    [error, setError] = useState(""),
    [waiting, wait] = useState(false);
  async function connect(create: boolean) {
    wait(true);
    setError("");
    try {
      if (create) {
        const { key } = await orbit().workspace();
        setKey(key);
        show(true);
        return;
      }
      const value = key.trim();
      await orbit("", value).config();
      sessionStorage.setItem("orbitKey", value);
      location.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="gate">
      <Mark />
      <section>
        <small>DEVELOPER CONSOLE · TEST NETWORKS</small>
        <h2>{fresh ? "Save your workspace key" : "Receive USDC on Stellar"}</h2>
        {fresh ? (
          <>
            <p>
              Store this key in your password manager. It grants full workspace
              access and is only shown once. Use it on your backend.
            </p>
            <code>{key}</code>
            <CopyText value={key} />
            <button
              className="primary wide"
              disabled={waiting}
              onClick={() => connect(false)}
            >
              Open console <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <p>
              Create one deposit link for Arc, Ethereum or Solana. Try Sandbox
              without a wallet, or send test assets to an individual wallet,
              shared account or Soroban vault.
            </p>
            <button
              disabled={waiting}
              className="primary wide"
              onClick={() => connect(true)}
            >
              Create free workspace <ArrowRight />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                connect(false);
              }}
            >
              <label>
                Already have a workspace key?
                <input
                  required
                  type="password"
                  autoComplete="off"
                  placeholder="ok_test_…"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
              </label>
              <button className="wide" disabled={waiting}>
                Open existing workspace <ArrowRight />
              </button>
            </form>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <a href="https://github.com/CarolTea/OrbitKit_MVP#integrate">
        Read the SDK guide ↗
      </a>
    </div>
  );
}

function Webhooks() {
  const [data, setData] = useState<import("../sdk").WebhookStatus>();
  const [url, setUrl] = useState(""),
    [secret, setSecret] = useState(""),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    setData(await api.webhook());
  }
  useEffect(() => {
    let active = true;
    const read = () =>
      api
        .webhook()
        .then((r) => {
          if (active) setData(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    read();
    const timer = setInterval(read, 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function run(
    action: "configure" | "test" | "disable" | "refresh",
    target = "",
  ) {
    if (
      data?.host &&
      (action === "disable" || action === "configure") &&
      !confirm(
        "Retire the current signing secret and cancel pending deliveries?",
      )
    )
      return;
    setBusy(true);
    setNote("");
    setError("");
    try {
      if (action === "configure") {
        const result = await api.configureWebhook(target);
        setSecret(result.secret);
        setUrl("");
        setNote(
          "Endpoint saved. Copy the signing secret before leaving this page.",
        );
      } else if (action === "test") {
        await api.testWebhook();
        setNote("Test queued. Delivery history updates automatically.");
      } else if (action === "disable") {
        await api.disableWebhook();
        setSecret("");
        setNote("Webhook disabled.");
      }
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hooks">
      <h3>
        Settlement webhooks <span>{data?.host ?? "Not connected"}</span>
      </h3>
      <p>
        Receive a signed POST when a Standard, Direct or Smart Treasury deposit
        settles. Both Sandbox and Testnet events go to this endpoint. Use the
        demo receiver to try it without a server.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run("configure", url.trim());
        }}
      >
        <label>
          HTTPS endpoint
          <input
            required
            type="url"
            autoComplete="off"
            value={url}
            placeholder="https://your-app.vercel.app/api/deposits"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <p>
          Use a path on vercel.app, netlify.app or supabase.co. No query strings
          or redirects.
        </p>
        <div className="hookbuttons">
          <button className="primary" disabled={!data || busy}>
            {data?.host ? "Replace endpoint" : "Save endpoint"}
          </button>
          {data?.host !== "Demo receiver" && (
            <button
              type="button"
              disabled={!data || busy}
              onClick={() => run("configure", "demo")}
            >
              Use demo receiver
            </button>
          )}
          {data?.host && (
            <>
              <button type="button" disabled={busy} onClick={() => run("test")}>
                Send test event
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => run("disable")}
              >
                Disable
              </button>
            </>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <p role="status">{note}</p>
      {secret && (
        <div className="newsecret">
          <b>Signing secret · shown once</b>
          <code>{secret}</code>
          <div className="hookbuttons">
            <CopyText value={secret} />
            <button onClick={() => setSecret("")}>Hide secret</button>
          </div>
        </div>
      )}
      <h3>
        Delivery history{" "}
        <button
          aria-label="Refresh deliveries"
          disabled={busy}
          onClick={() => run("refresh")}
        >
          <RefreshCw />
        </button>
      </h3>
      {!data?.deliveries.length && (
        <p>Send a test event or settle a deposit to see deliveries here.</p>
      )}
      <div className="deliveries">
        {data?.deliveries.map((d) => (
          <div className="delivery" key={d.id}>
            <div>
              <b>{d.type}</b> · {d.mode}{" "}
              {d.source && " · " + routes[d.source].label}{" "}
              {d.treasury &&
                (d.treasury === "direct"
                  ? " · Direct"
                  : d.treasury === "smart"
                    ? " · Smart Treasury"
                    : " · Standard")}
              <div>
                {new Date(d.created_at).toLocaleString()} ·{" "}
                <code title={d.id}>{short(d.id)}</code>
              </div>
            </div>
            <div>
              <b>{d.status}</b>
              {!!d.code && " · HTTP " + d.code} · {d.attempts}{" "}
              {d.attempts === 1 ? "attempt" : "attempts"}
              {d.status === "retrying" && d.due && (
                <div>
                  Next attempt after {new Date(d.due).toLocaleTimeString()}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <a href="https://github.com/CarolTea/OrbitKit_MVP#hosted-webhooks">
        Verify signatures on your server ↗
      </a>
    </div>
  );
}

function App() {
  const [model, setModel] =
      useState<NonNullable<Session["treasury"]>>("classic"),
    [recipient, setRecipient] = useState("");
  const smart = model === "smart";
  const [mode, M] = useState<Session["mode"]>("Sandbox"),
    [rows, R] = useState<Session[]>([]),
    [page, P] = useState(0),
    [id, I] = useState(direct || ""),
    [name, A] = useState("Ana"),
    [val, V] = useState("1.00"),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [config, C] = useState<any>({});
  async function refresh() {
    try {
      R(direct ? [await api.get(direct)] : await api.list());
    } catch (e: any) {
      E(e.message);
    }
  }
  useEffect(() => {
    if (!direct)
      api
        .config()
        .then((c) => {
          C(c);
          if (!c.base) M("Sandbox");
        })
        .catch((e) => E(e.message));
    refresh();
    const t = setInterval(
      () => {
        if (!document.hidden) refresh();
      },
      hosted ? (direct ? 5000 : 15000) : 4000,
    );
    return () => clearInterval(t);
  }, []);
  const row = rows.find((d) => d.id === id),
    all = rows
      .filter((d) => d.mode === mode)
      .sort((a, b) => b.created - a.created),
    paid = all.filter((d) => d.status === "Settled");
  const sum = (who?: string) =>
    paid.reduce((n, d) => n + (!who || d.customer === who ? d.units : 0), 0);
  const [proof, setProof] = useState<Session[]>([]);
  async function verify() {
    try {
      const r = await fetch("/v1/proof");
      if (!r.ok) throw Error("Evidence verification failed");
      setProof(await r.json());
    } catch (e: any) {
      E(e.message);
    }
  }
  const title = ["Overview", "Deposits", "Customers", "Developers"];
  async function create() {
    B(true);
    E("");
    try {
      if (!/^\d+(\.\d{1,6})?$/.test(val))
        throw Error("Use up to six decimal places.");
      const d = await api.create(
        name,
        Math.round(Number(val) * 1e6),
        mode,
        model,
        model === "direct" ? recipient.trim() : undefined,
      );
      if (
        model === "direct" &&
        (d.treasury !== "direct" || d.address !== recipient.trim())
      )
        throw Error("The checkout did not confirm this wallet.");
      await refresh();
      C(await api.config());
      I(d.id);
    } catch (e: any) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const people = Object.keys(config.customers ?? {});
  const [issued, setIssued] = useState("");
  const start = (x = people[0] ?? "") => {
    setModel("classic");
    setRecipient("");
    A(x);
    I("new");
    E("");
  };
  const clients = (
    <section>
      <h3>Deposits by customer</h3>
      <button
        className="primary"
        onClick={async () => {
          const value = prompt("Customer ID (use an internal reference)");
          if (!value?.trim()) return;
          try {
            await api.customer(value.trim());
            C(await api.config());
            E("");
          } catch (e: any) {
            E(e.message);
          }
        }}
      >
        + Add customer
      </button>
      {people.map((x) => (
        <button key={x} className="person" onClick={() => start(x)}>
          <Avatar name={x} />
          <span>
            {x}
            <small>Muxed ID · {config.customers[x]}</small>
          </span>
          <strong>{fmt(sum(x))}</strong>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
  if (direct)
    return (
      <div className="solo">
        <Mark />
        <section>
          {row ? <Checkout row={row} refresh={refresh} /> : err || "Loading…"}
        </section>
      </div>
    );
  return (
    <>
      <aside>
        <Mark />
        <small>WORKSPACE</small>
        {[LayoutGrid, ArrowDownLeft, Users, Code2].map((Icon, i) => (
          <button
            key={i}
            className={i === page ? "active" : ""}
            onClick={() => P(i)}
          >
            <Icon />
            {title[i]}
          </button>
        ))}
        <div className="foot">
          <Radio /> Test networks only
        </div>
      </aside>
      <main>
        <header>
          <b>{hosted ? "OrbitKit Cloud" : "Luna Finance"}</b>
          <ChevronRight />
          {title[page]}
          <a
            className="download"
            href="https://github.com/CarolTea/OrbitKit_MVP/archive/refs/tags/v0.7.0.zip"
          >
            Download source ↓
          </a>
          <div className="switch">
            {(["Sandbox", "Testnet"] as const).map((x) => (
              <button
                key={x}
                onClick={() => M(x)}
                className={mode === x ? "on" : ""}
              >
                {x}
              </button>
            ))}
          </div>
        </header>
        <div className="wrap">
          <div className="top">
            <div>
              <h1>{title[page]}</h1>
              <p>
                {mode === "Sandbox"
                  ? "Arc, Ethereum or Solana → Stellar · Simulated"
                  : "Arc, Ethereum or Solana → Stellar · Test USDC only"}
              </p>
            </div>
            <button className="primary" onClick={() => start()}>
              <Plus /> New deposit
            </button>
          </div>
          {err && !id && <p role="alert">{err}</p>}
          {hosted && (
            <button
              className="leave"
              onClick={() => {
                sessionStorage.removeItem("orbitKey");
                location.reload();
              }}
            >
              Sign out
            </button>
          )}
          {page === 0 && (
            <>
              <div className="hero">
                <Art />
                <div>
                  <span>
                    <Wallet /> Total settled
                  </span>
                  <h1>
                    {fmt(sum())} <em>USDC</em>
                  </h1>
                  <span>
                    {paid.some(
                      (d) => d.treasury === "smart" || d.treasury === "direct",
                    )
                      ? "All destinations"
                      : mode === "Sandbox"
                        ? "Sandbox treasury"
                        : config.base
                          ? short(config.base)
                          : "Run orbitkit setup"}{" "}
                    {mode === "Testnet" &&
                      config.base &&
                      !paid.some(
                        (d) =>
                          d.treasury === "smart" || d.treasury === "direct",
                      ) && <CopyText value={config.base} />}
                  </span>
                </div>
              </div>
              <div className="stats">
                {["Settled deposits", "In progress", "Customers"].map(
                  (x, i) => (
                    <div key={x}>
                      <small>{x}</small>
                      <b>
                        {
                          [
                            paid.length,
                            all.length - paid.length,
                            people.length,
                          ][i]
                        }
                      </b>
                    </div>
                  ),
                )}
              </div>
            </>
          )}
          {page === 2 ? (
            clients
          ) : page === 3 ? (
            <section>
              {hosted && <Webhooks />}
              <h3>Developer quickstart</h3>
              <p>
                Create a session server-side. Send the hosted link to your
                customer.
              </p>
              <p>
                For Direct, set <code>treasury: &quot;direct&quot;</code> and
                pass a verified Stellar G address as{" "}
                <code>destinationAddress</code>. For Smart Treasury, add{" "}
                <code>treasury: &quot;smart&quot;</code> to createDeposit.
              </p>
              <pre>
                npm install
                https://raw.githubusercontent.com/CarolTea/OrbitKit_MVP/v0.7.0/packages/sdk.tgz
              </pre>
              <pre>{`import { OrbitKit } from '@orbitkitweb3/sdk'
const kit = new OrbitKit({ baseUrl: '${location.origin}', apiKey: process.env.ORBIT_API_KEY })
const deposit = await kit.createDeposit({ customerId: 'order-42', amount: '1.00', mode: '${mode}' })
console.log(deposit.checkoutUrl)`}</pre>
              {config.admin && (
                <button
                  className="primary"
                  onClick={async () => {
                    try {
                      setIssued((await api.workspace()).key);
                    } catch (e: any) {
                      E(e.message);
                    }
                  }}
                >
                  Create workspace key
                </button>
              )}
              {issued && (
                <>
                  <p>
                    Save this key now. Set it on your backend and use Set
                    console key to switch workspaces.
                  </p>
                  <pre>{issued}</pre>
                  <CopyText value={issued} />
                </>
              )}
              <p>
                <a href="https://github.com/CarolTea/OrbitKit_MVP/archive/refs/tags/v0.7.0.zip">
                  Download SDK, source and evidence ↓
                </a>
              </p>
              {hosted ? (
                <>
                  <p>
                    Use kit.getDeposit(deposit.id) to reconcile missed events.
                    Use opaque customer IDs. Checkout links grant access to one
                    deposit.
                  </p>
                  <button
                    onClick={async () => {
                      if (
                        !confirm(
                          "Revoke this key permanently? You will lose workspace access.",
                        )
                      )
                        return;
                      const r = await fetch("/v1/revoke", {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          Authorization: "Bearer " + currentKey,
                        },
                        body: "{}",
                      });
                      if (!r.ok) {
                        E("Revocation failed");
                        return;
                      }
                      sessionStorage.removeItem("orbitKey");
                      location.reload();
                    }}
                  >
                    Revoke workspace key
                  </button>
                </>
              ) : (
                <>
                  {" "}
                  <p>
                    Signed webhooks ·{" "}
                    {config.webhook
                      ? "Configured"
                      : "Set WEBHOOK_URL and WEBHOOK_SECRET"}
                  </p>
                  <button
                    className="primary"
                    onClick={() => {
                      sessionStorage.setItem(
                        "orbitKey",
                        prompt("Local API key") || "",
                      );
                      location.reload();
                    }}
                  >
                    Set console key
                  </button>
                </>
              )}{" "}
            </section>
          ) : (
            <div className={page === 0 ? "grid" : ""}>
              <section>
                <h3>
                  {page === 0 ? "Recent deposits" : "All deposits"}
                  <button onClick={refresh} aria-label="Refresh">
                    <RefreshCw />
                  </button>
                </h3>
                {!all.length ? (
                  <div className="empty">
                    <ArrowDownLeft />
                    <b>No deposits yet</b>
                    <p>Create a payment link to get started.</p>
                    <button onClick={() => start()}>
                      Create link <ArrowUpRight />
                    </button>
                  </div>
                ) : (
                  all.slice(0, page ? undefined : 5).map((d) => (
                    <button
                      key={d.id}
                      className="person"
                      onClick={() => I(d.id)}
                    >
                      <Avatar name={d.customer} />
                      <span>
                        {d.customer}
                        {d.treasury === "direct"
                          ? " · Direct"
                          : d.treasury === "smart"
                            ? " · Smart"
                            : ""}
                        <small>
                          {d.source
                            ? routes[d.source].label
                            : d.arc
                              ? "Arc Testnet"
                              : "Choose at checkout"}{" "}
                          ·{" "}
                          {new Date(d.created).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </small>
                      </span>
                      <i className={d.status}>{d.status}</i>
                      <strong>{fmt(d.units)}</strong>
                      <ChevronRight />
                    </button>
                  ))
                )}
              </section>
              {!page && clients}
            </div>
          )}
          {page === 0 && (
            <section className="proof">
              <h3>Stellar Testnet receipts</h3>
              <p>
                Compare Standard, Direct and Smart Treasury receipts. Verify
                recorded Circle messages and Stellar events in an isolated
                ledger.
              </p>
              <button onClick={verify} className="primary">
                Verify recorded deposits <Check />
              </button>
              {proof.map((p) => (
                <div className="record" key={p.id}>
                  <b>
                    {p.treasury === "direct"
                      ? "Direct"
                      : p.treasury === "smart"
                        ? "Smart Treasury"
                        : "Account"}{" "}
                    · {p.customer} · #{p.mux}
                  </b>{" "}
                  · {fmt(p.units)} USDC · Unique nonce ·{" "}
                  <a
                    target="_blank"
                    href={
                      routes[p.source ?? "arc"].explorer +
                      (p.sourceTx ?? p.arc) +
                      (p.source === "solana" ? "?cluster=devnet" : "")
                    }
                  >
                    {routes[p.source ?? "arc"].label} ↗
                  </a>{" "}
                  ·{" "}
                  <a
                    target="_blank"
                    href={
                      "https://stellar.expert/explorer/testnet/tx/" + p.stellar
                    }
                  >
                    Stellar ↗
                  </a>
                </div>
              ))}
            </section>
          )}
        </div>
      </main>
      {id && (
        <div
          className="shade"
          onClick={() => {
            I("");
            E("");
          }}
        >
          <section className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="close"
              aria-label="Close"
              onClick={() => {
                I("");
                E("");
              }}
            >
              <X />
            </button>
            {row ? (
              <Checkout key={row.id} row={row} refresh={refresh} />
            ) : (
              <>
                <small>{mode} · Arc, Ethereum or Solana → Stellar</small>
                <h2>New deposit</h2>
                <label>
                  Customer
                  {!people.length ? (
                    <input
                      placeholder="Customer ID"
                      value={name}
                      onChange={(e) => A(e.target.value)}
                    />
                  ) : (
                    <select value={name} onChange={(e) => A(e.target.value)}>
                      {people.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                </label>
                <label>
                  Destination
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value as typeof model)}
                  >
                    <option value="classic">Stellar account</option>
                    <option value="direct">Direct · Individual wallet</option>
                    <option value="smart">Smart Treasury (experimental)</option>
                  </select>
                </label>
                {model === "direct" && (
                  <>
                    <label>
                      Recipient wallet
                      <input
                        autoComplete="off"
                        placeholder="G…"
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                      />
                    </label>
                    {mode === "Sandbox" && (
                      <button
                        type="button"
                        onClick={() =>
                          setRecipient(
                            "GCR62IQJN2GGCTIBYGDLWDU2KLH6N2JOOBCX6XDAH42L7D3QH5QWYC3I",
                          )
                        }
                      >
                        Use sample wallet
                      </button>
                    )}
                    <p>
                      Verify the full address with the customer. Testnet
                      requires an active Stellar account with a USDC trustline.
                    </p>
                  </>
                )}
                {smart && <p>Shared test vault · No withdrawals</p>}
                <label>
                  Amount in USDC
                  <input
                    value={val}
                    inputMode="decimal"
                    onChange={(e) => V(e.target.value)}
                  />
                </label>
                <p>
                  0.001 – 100 USDC ·{" "}
                  {mode === "Sandbox" ? "Simulation only" : "Test tokens only"}
                </p>
                <button
                  disabled={busy}
                  className="primary wide"
                  onClick={create}
                >
                  {busy ? "Checking…" : "Create payment link"}
                  <ArrowRight />
                </button>
                {err && <p role="alert">{err}</p>}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  hosted && !direct && !currentKey ? <Welcome /> : <App />,
);
