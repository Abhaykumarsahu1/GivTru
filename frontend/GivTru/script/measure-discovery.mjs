// Measures role discovery: full scan (1 + 2N reads) vs the v2 event index (3 queries).
// Output goes straight into the paper's discovery table.
//
// Run from the frontend folder (needs ethers, already a dependency):
//   node scripts/measure-discovery.mjs <accountAddress> [runs]
// Example:
//   node scripts/measure-discovery.mjs 0x4aE3016B...e7f0F 5

import { readFileSync } from "node:fs";
import { ethers } from "ethers";

const FACTORY  = "0xE836bE3cdafA72e1A499dF33De3505A1f4959548";
const RPC      = "https://sepolia-rollup.arbitrum.io/rpc";
const FROM     = 334161046; // deploy block

const factoryAbi  = JSON.parse(readFileSync(new URL("../src/contracts/CampaignFactory.json", import.meta.url))).abi;
const campaignAbi = JSON.parse(readFileSync(new URL("../src/contracts/Campaign.json", import.meta.url))).abi;

const account = process.argv[2];
const runs = Number(process.argv[3] || 5);
if (!account || !ethers.isAddress(account)) {
    console.error("usage: node scripts/measure-discovery.mjs <accountAddress> [runs]");
    process.exit(1);
}

const provider = new ethers.JsonRpcProvider(RPC, 421614, { staticNetwork: true });
const factory = new ethers.Contract(FACTORY, factoryAbi, provider);

async function scan() {
    let calls = 0;
    const [mine, all] = await Promise.all([factory.getCampaignsByCampaigner(account), factory.getAllCampaigns()]);
    calls += 2;
    let board = false, donor = false;
    await Promise.all(all.map(async (addr) => {
        const c = new ethers.Contract(addr, campaignAbi, provider);
        const [m, d] = await Promise.all([c.isBoardMember(account), c.donations(account)]);
        calls += 2;
        if (m) board = true;
        if (d > 0n) donor = true;
    }));
    return { n: all.length, calls, board, donor, campaigner: mine.length > 0 };
}

async function indexed() {
    const [mine, b, d] = await Promise.all([
        factory.getCampaignsByCampaigner(account),
        factory.queryFilter(factory.filters.BoardMemberAdded(null, account), FROM, "latest"),
        factory.queryFilter(factory.filters.DonationRecorded(null, account), FROM, "latest"),
    ]);
    return { calls: 3, board: b.length > 0, donor: d.length > 0, campaigner: mine.length > 0 };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const quart = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * q)]; };

async function time(fn) {
    const t0 = performance.now();
    const r = await fn();
    return { ms: performance.now() - t0, r };
}

const scanMs = [], idxMs = [];
let scanR, idxR;
await scan(); await indexed(); // warm up connections
for (let i = 0; i < runs; i++) {
    const s = await time(scan);    scanMs.push(s.ms); scanR = s.r;
    const x = await time(indexed); idxMs.push(x.ms);  idxR = x.r;
}

console.log(`account            ${account}`);
console.log(`campaigns (N)      ${scanR.n}`);
console.log(`roles (scan)       campaigner=${scanR.campaigner} board=${scanR.board} donor=${scanR.donor}`);
console.log(`roles (index)      campaigner=${idxR.campaigner} board=${idxR.board} donor=${idxR.donor}`);
console.log(`results agree      ${JSON.stringify([scanR.campaigner, scanR.board, scanR.donor]) === JSON.stringify([idxR.campaigner, idxR.board, idxR.donor])}`);
console.log(`runs               ${runs}`);
console.log(`scan   calls=${scanR.calls}  median=${median(scanMs).toFixed(0)} ms  IQR=${quart(scanMs, 0.25).toFixed(0)}-${quart(scanMs, 0.75).toFixed(0)} ms`);
console.log(`index  calls=${idxR.calls}  median=${median(idxMs).toFixed(0)} ms  IQR=${quart(idxMs, 0.25).toFixed(0)}-${quart(idxMs, 0.75).toFixed(0)} ms`);