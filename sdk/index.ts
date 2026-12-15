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
    get: (id: string): Promise<Session> => api("deposits/" + id),
    list: (): Promise<Session[]> => api("deposits"),
    simulate: (id: string) => api("deposits/" + id + "/simulate", {}),
    track: (id: string, hash: string) =>
      api("deposits/" + id + "/track", { hash }),
    config: () => api("chains"),
  };
}
