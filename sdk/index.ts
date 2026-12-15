export type Session = {
  id: string;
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
  arc?: string;
  stellar?: string;
  error?: string;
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
    ): Promise<Session> => api("deposits", { customer, units, mode }),
    get: (id: string): Promise<Session> =>
      api("deposits/" + encodeURIComponent(id)),
    list: (): Promise<Session[]> => api("deposits"),
    simulate: (id: string) =>
      api("deposits/" + encodeURIComponent(id) + "/simulate", {}),
    track: (id: string, hash: string) =>
      api("deposits/" + encodeURIComponent(id) + "/track", { hash }),
    customer: (customer: string): Promise<{ customer: string; mux: number }> =>
      api("customers", { customer }),
    workspace: (): Promise<{ workspaceId: string; key: string }> =>
      api("workspaces", {}),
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
  }: {
    customerId: string;
    amount: string;
    mode?: Session["mode"];
  }) {
    if (typeof amount !== "string" || !/^\d{1,3}(\.\d{1,6})?$/.test(amount))
      throw Error("Use a decimal USDC string with up to six decimals");
    const [whole, fraction = ""] = amount.split(".");
    const units = Number(whole) * 1e6 + Number(fraction.padEnd(6, "0"));
    const session = await this.api.create(customerId, units, mode);
    return { ...session, checkoutUrl: this.origin + "/?pay=" + session.id };
  }
}
