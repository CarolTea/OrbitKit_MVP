// Marketing page only. Never forward a referrer, raw URL, address or free-form tag.
(() => {
  const endpoint =
    "https://vfatxnfouxeqgashzvqr.supabase.co/functions/v1/orbit-metrics";
  const origin = "https://orbitkit-stellar.vercel.app";
  const search = new URLSearchParams(location.search);
  const privacy = document.querySelector("#metrics-choice");
  const blocked =
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === "1" ||
    navigator.webdriver;
  const off = "orbit-metrics-off",
    saved = "orbit-metrics-browser";
  function choice() {
    privacy.textContent = blocked
      ? "Metrics disabled by browser"
      : localStorage.getItem(off)
        ? "Enable usage metrics"
        : "Disable usage metrics";
    privacy.disabled = !!blocked;
  }
  try {
    if (search.get("internal") === "1") localStorage.setItem(off, "1");
    if (blocked || localStorage.getItem(off)) localStorage.removeItem(saved);
    choice();
    privacy.onclick = () => {
      if (localStorage.getItem(off)) localStorage.removeItem(off);
      else {
        localStorage.setItem(off, "1");
        localStorage.removeItem(saved);
      }
      location.reload();
    };
    if (blocked || localStorage.getItem(off) || location.origin !== origin)
      return;
    const uuid = () => crypto.randomUUID();
    let stored;
    try {
      stored = JSON.parse(localStorage.getItem(saved));
    } catch {}
    if (!stored?.id || !stored.until || Date.now() >= stored.until) {
      stored = { id: uuid(), until: Date.now() + 30 * 86400000 };
      localStorage.setItem(saved, JSON.stringify(stored));
    }
    const allowed = [
      "whatsapp",
      "x",
      "telegram",
      "dorahacks",
      "github",
      "linkedin",
      "stellar",
    ];
    let source = (search.get("utm_source") || "").toLowerCase();
    if (!source && document.referrer) {
      const host = new URL(document.referrer).hostname;
      for (const [name, domain] of Object.entries({
        github: "github.com",
        x: "x.com",
        twitter: "t.co",
        dorahacks: "dorahacks.io",
        linkedin: "linkedin.com",
        telegram: "t.me",
        whatsapp: "whatsapp.com",
        stellar: "stellar.org",
      })) {
        if (host === domain || host.endsWith("." + domain)) source = name;
      }
      if (!source && host !== location.hostname) source = "other";
    }
    if (source === "twitter") source = "x";
    const channel = !source
      ? "direct"
      : allowed.includes(source)
        ? source
        : "other";
    const tag = search.get("utm_campaign");
    const campaign = [
      "stellar",
      "full-orbit",
      "builders",
      "community",
    ].includes(tag)
      ? tag
      : "none";
    const page = uuid();
    function send(kind, id = uuid(), details = {}) {
      if (localStorage.getItem(off)) return;
      fetch(endpoint, {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        body: JSON.stringify({
          visitor: stored.id,
          page,
          id,
          kind,
          channel,
          campaign,
          ...details,
        }),
      }).catch(() => {});
    }
    if (document.visibilityState === "visible") send("visit", page);
    else
      document.addEventListener("visibilitychange", function show() {
        if (document.visibilityState === "visible") {
          document.removeEventListener("visibilitychange", show);
          send("visit", page);
        }
      });
    let run;
    window.addEventListener("orbit-demo", ({ detail }) => {
      if (detail === "start") {
        const network = ["arc", "ethereum", "solana"][
          document.querySelector("#source").selectedIndex
        ];
        run = {
          id: uuid(),
          details: { network, model: document.querySelector("#type").value },
        };
        send("start", run.id, run.details);
      } else if (run) {
        send("finish", run.id, run.details);
        run = null;
      }
    });
    function outbound(e) {
      const link = e.target.closest("a[href]");
      if (!link) return;
      const host = new URL(link.href).hostname;
      if (host === "github.com") send("github");
      if (host === "www.npmjs.com") send("npm");
      if (host === "orbitkitweb3.vercel.app") send("console");
    }
    document.addEventListener("click", outbound);
    document.addEventListener("auxclick", (e) => {
      if (e.button === 1) outbound(e);
    });
  } catch {
    /* Analytics must never block the sandbox or navigation. */
  }
})();
