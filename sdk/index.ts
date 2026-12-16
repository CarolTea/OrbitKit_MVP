export type Source = "arc" | "ethereum" | "solana";
export type Session = {
  id: string;
  treasury?: "classic" | "smart" | "direct";
  router?: string;
  mode: "Testnet" | "Sandbox";
  customer: string;
  units: number;
  address: string;
  mux: number;
  base: string;
  hook: `0x${string}`;
  target: `0x${string}`;
  status: string;
  created: number;
  source?: Source;
  sourceTx?: string;
  arc?: string;
  stellar?: string;
  error?: string;
};
export type CreateDepositInput = {
  customerId: string;
  amount: string;
  mode?: Session["mode"];
} & (
  | { treasury: "direct"; destinationAddress: string }
  | { treasury?: "classic" | "smart"; destinationAddress?: never }
);

/** Verify the wallet and the order embedded in the forwarder's hook, even on an older server. */
function directMatches(d: Session, address: string) {
  if (
    !/^G[A-Z2-7]{55}$/.test(address) ||
    !/^([a-f0-9]{8})-([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(d.id)
  )
    return false;
  const encoded = Array.from(new TextEncoder().encode(address), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return (
    d.treasury === "direct" &&
    d.address === address &&
    d.base === address &&
    d.hook ===
      "0x" +
        address.length.toString(16).padStart(64, "0") +
        encoded +
        d.id.replaceAll("-", "")
  );
}
export type WebhookStatus = {
  host: string | null;
  deliveries: Array<{
    id: string;
    type: "webhook.test" | "deposit.settled";
    mode: Session["mode"];
    source: Source | null;
    treasury: "smart" | "classic" | "direct" | null;
    created_at: string;
    status:
      "queued" | "sending" | "delivered" | "retrying" | "failed" | "cancelled";
    attempts: number;
    code: number | null;
    due: string | null;
  }>;
};
export function orbit(url = "", key = "") {
  async function api(path: string, body?: unknown) {
    const res = await fetch(url + "/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    return data;
  }
  return {
    create: (
      customer: string,
      units: number,
      mode: Session["mode"],
      treasury?: Session["treasury"],
      destinationAddress?: string,
    ): Promise<Session> =>
      api("deposits", { customer, units, mode, treasury, destinationAddress }),
    get: (id: string): Promise<Session> =>
      api("deposits/" + encodeURIComponent(id)),
    list: (): Promise<Session[]> => api("deposits"),
    preflight: (id: string, source: Source) =>
      api("deposits/" + encodeURIComponent(id) + "/preflight", { source }),
    simulate: (id: string, source: Source = "arc") =>
      api("deposits/" + encodeURIComponent(id) + "/simulate", { source }),
    track: (id: string, hash: string, source: Source = "arc") =>
      api("deposits/" + encodeURIComponent(id) + "/track", { hash, source }),
    customer: (customer: string): Promise<{ customer: string; mux: number }> =>
      api("customers", { customer }),
    workspace: (): Promise<{ workspaceId: string; key: string }> =>
      api("workspaces", {}),
    webhook: (): Promise<WebhookStatus> => api("webhook"),
    configureWebhook: (
      url: string,
    ): Promise<{ host: string; secret: string }> =>
      api("webhook", { action: "configure", url }),
    testWebhook: (): Promise<{ id: string }> =>
      api("webhook", { action: "test" }),
    disableWebhook: (): Promise<{ disabled: true }> =>
      api("webhook", { action: "disable" }),
    config: () => api("chains"),
  };
}

export class OrbitKit {
  private api: ReturnType<typeof orbit>;
  private origin: string;
  constructor({ baseUrl = "http://127.0.0.1:4173", apiKey = "" } = {}) {
    this.origin = new URL(baseUrl).origin;
    this.api = orbit(this.origin, apiKey);
  }
  getWebhook() {
    return this.api.webhook();
  }
  configureWebhook(url: string) {
    return this.api.configureWebhook(url);
  }
  testWebhook() {
    return this.api.testWebhook();
  }
  disableWebhook() {
    return this.api.disableWebhook();
  }
  registerCustomer(customerId: string) {
    return this.api.customer(customerId);
  }
  getDeposit(id: string) {
    return this.api.get(id);
  }
  async createDeposit({
    customerId,
    amount,
    mode = "Sandbox",
    treasury,
    destinationAddress,
  }: CreateDepositInput) {
    if (typeof amount !== "string" || !/^\d{1,3}(\.\d{1,6})?$/.test(amount))
      throw Error("Use a decimal USDC string with up to six decimals");
    const [whole, fraction = ""] = amount.split(".");
    const units = Number(whole) * 1e6 + Number(fraction.padEnd(6, "0"));
    if (
      treasury === "direct"
        ? !destinationAddress
        : destinationAddress !== undefined
    )
      throw Error(
        "Direct requires a destination address. Omit it for other models.",
      );
    const session = await this.api.create(
      customerId,
      units,
      mode,
      treasury,
      destinationAddress,
    );
    if (
      treasury === "direct" &&
      (session.mode !== mode ||
        session.customer !== customerId ||
        session.units !== units ||
        !directMatches(session, destinationAddress))
    )
      throw Error("Direct destination mismatch. Do not pay.");
    if (treasury === "smart" && session.treasury !== "smart")
      throw Error("Upgrade your OrbitKit server for Smart Treasury");
    return { ...session, checkoutUrl: this.origin + "/?pay=" + session.id };
  }
}

/** Hosted delivery only. Verify the exact UTF-8 body before parsing JSON. */
export async function verifyWebhook(
  raw: string,
  headers: Pick<Headers, "get">,
  secret: string,
): Promise<boolean> {
  const time = headers.get("x-orbit-timestamp") ?? "",
    sig = headers.get("x-orbit-signature") ?? "";
  if (
    typeof secret !== "string" ||
    !/^[a-f0-9]{64}$/.test(secret) ||
    !/^\d{10}$/.test(time) ||
    Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
    !/^[a-f0-9]{64}$/.test(sig)
  )
    return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(sig.match(/../g)!, (x) => parseInt(x, 16)),
    encoder.encode(time + "." + raw),
  );
}

/** Match a verified webhook to the original Testnet Direct checkout. Does not verify signatures or deduplicate. */
export function matchesDirectSettlement(
  event: unknown,
  expected: Session,
): boolean {
  if (
    !event ||
    typeof event !== "object" ||
    expected.treasury !== "direct" ||
    expected.mode !== "Testnet"
  )
    return false;
  const e = event as Record<string, unknown>;
  return (
    e.type === "deposit.settled" &&
    e.mode === "Testnet" &&
    e.treasury === "direct" &&
    e.destination === "stellar" &&
    e.asset === "USDC" &&
    e.id === expected.id &&
    e.customer === expected.customer &&
    e.units === expected.units &&
    e.destinationAddress === expected.address &&
    typeof e.stellar === "string" &&
    /^[a-f0-9]{64}$/.test(e.stellar) &&
    typeof e.sourceTx === "string" &&
    e.sourceTx.length > 0 &&
    (e.source === "arc" || e.source === "ethereum" || e.source === "solana") &&
    (!expected.source || e.source === expected.source) &&
    (!expected.sourceTx || e.sourceTx === expected.sourceTx) &&
    (!expected.stellar || e.stellar === expected.stellar)
  );
}
