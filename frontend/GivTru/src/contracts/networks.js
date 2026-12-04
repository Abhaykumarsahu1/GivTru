// `factory` is the CURRENT factory the app creates campaigns on and reads from.
// `indexed: true` means that factory emits BoardMemberAdded / DonationRecorded (v2), so roles
// can be found with event queries starting at `deployBlock` instead of scanning every campaign.
// `legacyFactories` are older v1 deployments kept for reference; their campaigns still exist
// on-chain but are not listed by the app.
export const NETWORKS = {
    421614: {
        chainId: 421614,
        name: "Arbitrum Sepolia",
        symbol: "ETH",
        rpc: "https://sepolia-rollup.arbitrum.io/rpc",
        explorer: "https://sepolia.arbiscan.io",
        factory: "0xE836bE3cdafA72e1A499dF33De3505A1f4959548", // v2
        deployBlock: 334161046,
        indexed: true,
        legacyFactories: ["0xe949072287326873587CC7996a56ed2C1e42f460"], // v1
    },
    91562037: {
        chainId: 91562037,
        name: "MST Testnet",
        symbol: "tMSTC",
        rpc: "https://testnetrpc.mstblockchain.com",
        explorer: "https://testnet.mstscan.com",
        factory: "0xD7AE608c9E3cEFa533Dc48073DD50C3393ca37DE", // v1 (not redeployed)
        deployBlock: 0,
        indexed: false,
        legacyFactories: [],
    },
    4646: {
        chainId: 4646,
        name: "MST Mainnet",
        symbol: "MSTC",
        rpc: "https://mariorpc.mstblockchain.com/",
        explorer: "https://mstscan.com",
        factory: "0x1565efF66ed51176901B8a2A227359d31B9A0763", // v1 (not redeployed)
        deployBlock: 0,
        indexed: false,
        legacyFactories: [],
    },
};

export const DEFAULT_CHAIN_ID = 421614; // chain used if the wallet is on an unsupported network
export const toHex = (id) => "0x" + Number(id).toString(16);
export const getNetwork = (id) => NETWORKS[Number(id)] || null;