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
import { arcTestnet as chain } from "viem/chains";
export const token: Address = "0x3600000000000000000000000000000000000000";
export const messenger: Address = "0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa";
const abi = parseAbi([
  "function depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes)",
]);
export async function pay(
  session: { target: Hex; hook: Hex; units: number },
  provider: any,
  notify: (s: string) => void,
  accountOverride?: any,
) {
  const client = createPublicClient({ chain, transport: http() });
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
  const account = accountOverride ?? (await wallet.getAddresses())[0];
  const address = accountOverride?.address ?? account;
  const value = BigInt(session.units);
  const confirm = async (hash: Hex) => {
    const r = await client.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw Error("Arc transaction reverted");
  };
  if (
    (await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address],
    })) <= value
  )
    throw Error(
      "Get Arc Testnet USDC from faucet.circle.com. Leave some USDC for gas.",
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
  notify("Confirm the Arc Testnet burn");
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
