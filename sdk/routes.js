// Circle CCTP V2 test environments only. Stellar is always domain 27.
const evmMessenger = "0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa";
export const routes = {
  arc: {
    domain: 26,
    label: "Arc Testnet",
    gas: "USDC",
    token: "0x3600000000000000000000000000000000000000",
    messenger: evmMessenger,
    explorer: "https://explorer.testnet.arc.io/tx/",
  },
  ethereum: {
    domain: 0,
    label: "Ethereum Sepolia",
    gas: "ETH",
    token: "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238",
    messenger: evmMessenger,
    explorer: "https://sepolia.etherscan.io/tx/",
  },
  solana: {
    domain: 5,
    label: "Solana Devnet",
    gas: "SOL",
    token: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
    messenger: "CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe",
    explorer: "https://explorer.solana.com/tx/",
  },
};
