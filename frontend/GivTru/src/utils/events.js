// Contract event queries.
// Some RPCs refuse very wide block ranges (e.g. "query spans 334167483 blocks"), so we:
//   1. start at the network's deploy block instead of block 0 (nothing exists before it), and
//   2. if the whole range is still refused, walk back from the chain head in windows
//      until we reach that start block, and report `partial: true` only if we had to stop early.
import { getNetwork } from "../contracts/networks";

const WINDOW = 50000;
const MAX_WINDOWS = 60;

export async function queryAll(contract, filter, provider, fromBlock = 0) {
    let start = fromBlock;
    try {
        const net = await provider.getNetwork();
        start = Math.max(fromBlock, getNetwork(net.chainId)?.deployBlock || 0);
    } catch { /* keep the caller's fromBlock */ }

    try {
        return { events: await contract.queryFilter(filter, start, "latest"), partial: false };
    } catch {
        const latest = await provider.getBlockNumber();
        const needed = Math.ceil((latest - start + 1) / WINDOW);
        const count = Math.min(needed, MAX_WINDOWS);
        const jobs = Array.from({ length: count }, (_, i) => {
            const to = latest - i * WINDOW;
            if (to < start) return Promise.resolve([]);
            return contract.queryFilter(filter, Math.max(start, to - WINDOW + 1), to);
        });
        return { events: (await Promise.all(jobs)).flat(), partial: needed > count };
    }
}