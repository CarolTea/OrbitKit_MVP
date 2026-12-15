import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseAbi,
  erc20Abi,
  type Address,
  type Hex,
} from "viem";
import { arcTestnet, sepolia } from "viem/chains";
import { routes } from "./routes.js";
const abi = parseAbi([
  "function depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes)",
]);
export async function pay(
  session: { target: Hex; hook: Hex; units: number },
  provider: any,
  notify: (s: string) => void,
  accountOverride?: any,
  source: "arc" | "ethereum" = "arc",
) {
  const chain = source === "arc" ? arcTestnet : sepolia;
  const { token, messenger } = routes[source] as {
    token: Address;
    messenger: Address;
  };
  const client = createPublicClient({
    chain,
    transport: provider ? custom(provider) : http(),
  });
  const wallet = createWalletClient({
    chain,
    transport: provider ? custom(provider) : http(),
  });
  if (!accountOverride) {
    await wallet.requestAddresses();
    try {
      await wallet.switchChain({ id: chain.id });
    } catch (e: any) {
      if (e.code !== 4902) throw e;
      await wallet.addChain({ chain });
      await wallet.switchChain({ id: chain.id });
    }
  }
  if (!accountOverride && (await wallet.getChainId()) !== chain.id)
    throw Error("Switch wallet to " + routes[source].label);
  const account = accountOverride ?? (await wallet.getAddresses())[0];
  const address = accountOverride?.address ?? account;
  const value = BigInt(session.units);
  const confirm = async (hash: Hex) => {
    const r = await client.waitForTransactionReceipt({ hash });
    if (r.status !== "success")
      throw Error(routes[source].label + " transaction reverted");
  };
  if (
    (await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address],
    })) <
    value + (source === "arc" ? 1n : 0n)
  )
    throw Error(
      "Get test USDC from faucet.circle.com and leave " +
        routes[source].gas +
        " for gas.",
    );
  const allowance = await client.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address, messenger],
  });
  if (allowance < value) {
    notify("Approve test USDC in your wallet");
    await confirm(
      await wallet.writeContract({
        account,
        address: token,
        abi: erc20Abi,
        functionName: "approve",
        args: [messenger, value],
      }),
    );
  }
  notify("Confirm the " + routes[source].label + " burn");
  const { request } = await client.simulateContract({
    account,
    address: messenger,
    abi,
    functionName: "depositForBurnWithHook",
    args: [
      value,
      27,
      session.target,
      token,
      session.target,
      0n,
      2000,
      session.hook,
    ],
  });
  return wallet.writeContract({ ...request, account, chain });
}
