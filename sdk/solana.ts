import { Buffer } from "buffer";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { routes } from "./routes.js";
import type { Session } from "./index";
const messenger = new PublicKey(routes.solana.messenger);
const transmitter = new PublicKey(
  "CCTPV2Sm4AdWt5296sk4P66VBZ7bEhcARwFaaS9YPbeC",
);
const mint = new PublicKey(routes.solana.token);
const token = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const associated = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
function pda(program: PublicKey, ...seeds: (string | PublicKey)[]) {
  return PublicKey.findProgramAddressSync(
    seeds.map((x) => (typeof x === "string" ? Buffer.from(x) : x.toBuffer())),
    program,
  )[0];
}
// Circle's TokenMessengerMinterV2 DepositForBurnContext, including Anchor event CPI.
export function burnInstruction(
  row: Pick<Session, "target" | "hook" | "units">,
  owner: PublicKey,
  event: PublicKey,
) {
  const account = (
    pubkey: PublicKey,
    isWritable = false,
    isSigner = false,
  ) => ({ pubkey, isWritable, isSigner });
  const keys = [
    account(owner, false, true),
    account(owner, true, true),
    account(pda(messenger, "sender_authority")),
    account(pda(associated, owner, token, mint), true),
    account(pda(messenger, "denylist_account", owner)),
    account(pda(transmitter, "message_transmitter"), true),
    account(pda(messenger, "token_messenger")),
    account(pda(messenger, "remote_token_messenger", "27")),
    account(pda(messenger, "token_minter")),
    account(pda(messenger, "local_token", mint), true),
    account(mint, true),
    account(event, true, true),
    account(transmitter),
    account(messenger),
    account(token),
    account(SystemProgram.programId),
    account(pda(messenger, "__event_authority")),
    account(messenger),
  ];
  const target = Buffer.from(row.target.slice(2), "hex"),
    hook = Buffer.from(row.hook.slice(2), "hex");
  const data = Buffer.alloc(100 + hook.length);
  // Anchor discriminator sha256("global:deposit_for_burn_with_hook")[0:8], Borsh LE.
  data.set(Buffer.from("6ff53e83cc6cdf9b", "hex"));
  data.writeBigUInt64LE(BigInt(row.units), 8);
  data.writeUInt32LE(27, 16);
  data.set(target, 20);
  data.set(target, 52);
  data.writeBigUInt64LE(0n, 84);
  data.writeUInt32LE(2000, 92);
  data.writeUInt32LE(hook.length, 96);
  data.set(hook, 100);
  return new TransactionInstruction({ programId: messenger, keys, data });
}
type Wallet = {
  connect(): Promise<{ publicKey: PublicKey }>;
  signTransaction(tx: Transaction): Promise<Transaction>;
};
export async function pay(
  row: Session,
  wallet: Wallet,
  notify: (message: string) => void,
) {
  if (!wallet?.signTransaction)
    throw Error("Open in a Solana wallet such as Phantom and select Devnet.");
  const rpc = new Connection("https://api.devnet.solana.com", "confirmed");
  const owner = new PublicKey((await wallet.connect()).publicKey);
  const event = Keypair.generate();
  const instruction = burnInstruction(row, owner, event.publicKey);
  if (
    (await rpc.getGenesisHash()) !==
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
  )
    throw Error("Expected Solana Devnet");
  const balance = await rpc
    .getTokenAccountBalance(instruction.keys[3].pubkey)
    .catch(() => null);
  if (!balance || BigInt(balance.value.amount) < BigInt(row.units))
    throw Error(
      "Check Devnet USDC in your associated token account and your RPC connection.",
    );
  const { blockhash } = await rpc.getLatestBlockhash();
  const tx = new Transaction({
    feePayer: owner,
    recentBlockhash: blockhash,
  }).add(instruction);
  tx.partialSign(event);
  notify("Confirm the Solana Devnet burn in your wallet");
  const signed = await wallet.signTransaction(tx);
  return rpc.sendRawTransaction(signed.serialize(), {
    preflightCommitment: "confirmed",
  });
}
