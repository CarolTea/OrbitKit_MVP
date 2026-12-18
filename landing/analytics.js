const endpoint =
  "https://vfatxnfouxeqgashzvqr.supabase.co/functions/v1/orbit-metrics";
const el = (id) => document.getElementById(id);
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const pct = (r) =>
  r.visitors
    ? (r.testers / r.visitors).toLocaleString("pt-BR", {
        style: "percent",
        maximumFractionDigits: 1,
      })
    : "—";
const names = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  x: "X",
  dorahacks: "DoraHacks",
  linkedin: "LinkedIn",
  github: "GitHub",
  stellar: "Stellar",
  other: "Outros",
  direct: "Direto / sem origem",
};
const networks = { arc: "Arc", ethereum: "Ethereum", solana: "Solana" };
const destinations = {
  classic: "Standard",
  smart: "Smart Treasury",
  direct: "Direct",
};
const zone = "America/Sao_Paulo";
const day = (d) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(d));
const br = (d) => d.split("-").reverse().join("/");
function cards(id, values) {
  el(id).replaceChildren(
    ...Object.entries(values).map(([label, value]) => {
      const item = make("div", label, "card");
      item.append(make("strong", value.toLocaleString("pt-BR")));
      return item;
    }),
  );
}
function table(id, columns, rows) {
  const wrap = make("div", null, "wrap"),
    t = make("table");
  const tr = make("tr");
  for (const c of columns) tr.append(make("th", c));
  t.append(tr);
  for (const row of rows) {
    const line = make("tr");
    for (const v of row) line.append(make("td", v));
    t.append(line);
  }
  wrap.append(t);
  el(id).replaceChildren(
    rows.length ? wrap : make("p", "Ainda não há dados neste período."),
  );
}
function render({ totals, cloud, since }) {
  const total = totals.find((r) => !r.day && !r.channel && !r.network);
  const today = day(new Date());
  el("dates").textContent =
    br(day(since)) +
    " a " +
    br(today) +
    " · Horário de Brasília · Atualizado às " +
    new Date().toLocaleTimeString("pt-BR", { timeZone: zone });
  cards("funnel", {
    "Testadores únicos": total.testers,
    "Visitantes estimados": total.visitors,
    "Iniciaram a demo": total.starters,
    Conversão: pct(total),
  });
  el("summary").textContent =
    total.visits +
    " visitas · " +
    total.starts +
    " simulações iniciadas · " +
    total.finishes +
    " concluídas";
  const days = [];
  for (
    let d = day(since);
    d <= today && days.length < 31;
    d = new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)
  ) {
    const r = totals.find((v) => v.day === d) || {
      visitors: 0,
      starts: 0,
      finishes: 0,
      testers: 0,
    };
    days.push([br(d), r.visitors, r.starts, r.finishes, r.testers, pct(r)]);
  }
  const graph = make("div", null, "graph");
  const peak = Math.max(1, ...days.map((d) => d[4]));
  for (const d of days) {
    const b = make("div", null, "bar");
    b.style.height = (100 * d[4]) / peak + "%";
    b.title = d[0] + " · " + d[4];
    graph.append(b);
  }
  table(
    "daily",
    ["Data", "Visitantes", "Inícios", "Conclusões", "Testadores", "Conversão"],
    days.reverse(),
  );
  if (peak > 1 || total.testers) el("daily").prepend(graph);
  table(
    "channels",
    [
      "Origem / campanha",
      "Visitantes",
      "Testadores",
      "Conversão",
      "Console",
      "GitHub",
      "npm",
    ],
    totals
      .filter((r) => r.channel)
      .map((r) => [
        names[r.channel] + (r.campaign === "none" ? "" : " / " + r.campaign),
        r.visitors,
        r.testers,
        pct(r),
        r.console,
        r.github,
        r.npm,
      ]),
  );
  table(
    "models",
    ["Rede e destino", "Inícios", "Conclusões", "Testadores"],
    totals
      .filter((r) => r.network)
      .map((r) => [
        networks[r.network] + " → " + destinations[r.model],
        r.starts,
        r.finishes,
        r.testers,
      ]),
  );
  cards("clicks", {
    Console: total.console,
    GitHub: total.github,
    npm: total.npm,
  });
  cards("cloud", {
    "Novos workspaces": cloud.workspaces,
    "Com liquidação": cloud.active,
    "Depósitos Sandbox": cloud.sandbox,
    "Depósitos Testnet": cloud.testnet,
  });
}
for (const source of ["whatsapp", "telegram", "x", "linkedin", "dorahacks"]) {
  const url =
    location.origin + "/?utm_source=" + source + "&utm_campaign=stellar#demo";
  const line = make("div", null, "line"),
    a = make("a", names[source]),
    button = make("button", "Copiar link");
  a.href = url;
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = "Copiado";
      setTimeout(() => (button.textContent = "Copiar link"), 1600);
    } catch {
      prompt("Copie o link", url);
    }
  };
  line.append(a, button);
  el("links").append(line);
}
let secret = "";
async function loadReport() {
  el("status").textContent = "Carregando…";
  el("update").disabled =
    el("period").disabled =
    el("access").querySelector("button").disabled =
      true;
  try {
    const res = await fetch(endpoint + "?days=" + el("period").value, {
      method: "POST",
      headers: { "x-orbit-key": secret },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) throw Error(String(res.status));
    render(await res.json());
    el("status").textContent = "";
    el("access").hidden = true;
    el("dashboard").hidden = false;
  } catch (e) {
    el("status").textContent =
      e.message === "401"
        ? "Chave inválida."
        : e.message === "429"
          ? "Aguarde um minuto e tente novamente."
          : "Não foi possível carregar os dados. Tente de novo.";
    el("dashboard").hidden = true;
    el("access").hidden = false;
    secret = "";
  } finally {
    el("update").disabled =
      el("period").disabled =
      el("access").querySelector("button").disabled =
        false;
  }
}
el("access").onsubmit = (e) => {
  e.preventDefault();
  secret = el("token").value.trim();
  el("token").value = "";
  loadReport();
};
el("update").onclick = el("period").onchange = loadReport;
el("logout").onclick = () => location.reload();
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
