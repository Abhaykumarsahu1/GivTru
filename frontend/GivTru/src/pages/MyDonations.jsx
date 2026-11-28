import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useWallet } from "../context/WalletContext";
import { useContract } from "../hooks/useContract";
import { useToast } from "../context/ToastContext";
import WorkspaceHeader from "../components/WorkspaceHeader";
import IpfsImage from "../components/IpfsImage";
import SuccessDialog from "../components/SuccessDialog";
import TxLink from "../components/TxLink";
import { queryAll } from "../utils/events";
import {
    campaignState, STATE_META, formatAmount, timeAgo, formatDateTime, shortAddress,
} from "../utils/campaign";

const css = `
.gt-dn-page { min-height: calc(100vh - 69px); background: #f1f5f9; }
.gt-dn-inner { max-width: 1200px; margin: 0 auto; padding: 28px var(--page-gutter) 72px; }
.gt-dn-label { margin: 0 0 14px; font-size: 13px; font-weight: 700; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.06em; }
.gt-dn-list { display: flex; flex-direction: column; gap: 14px; }

.gt-dn {
    position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 20px; align-items: center;
    padding: 18px 22px 18px 28px; background: #ffffff; border: 1px solid var(--border); border-radius: 16px; overflow: hidden;
    transition: box-shadow 0.18s, border-color 0.18s;
}
.gt-dn:hover { box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08); border-color: #cbd5e1; }
.gt-dn-rail { position: absolute; left: 0; top: 0; bottom: 0; width: 6px; background: #22c55e; }
.gt-dn[data-o="refund"] .gt-dn-rail { background: #f59e0b; }
.gt-dn[data-o="stuck"] .gt-dn-rail { background: #ef4444; }
.gt-dn[data-o="refunded"] .gt-dn-rail { background: #94a3b8; }
.gt-dn[data-o="funded"] .gt-dn-rail { background: #0f172a; }

.gt-dn-link { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 18px; align-items: center; min-width: 0; text-decoration: none; color: inherit; border-radius: 12px; }
.gt-dn-link:focus-visible { outline: 3px solid rgba(34, 197, 94, 0.45); outline-offset: 4px; }
.gt-dn-thumb { position: relative; width: 72px; height: 72px; border-radius: 14px; overflow: hidden; background: #f1f5f9; }
.gt-dn-ph { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #dcfce7 0%, #e0e7ff 100%); color: #16a34a; }
.gt-dn-main { min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.gt-dn-titlerow { display: flex; align-items: center; gap: 10px; min-width: 0; }
.gt-dn-title { margin: 0; min-width: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gt-dn-link:hover .gt-dn-title { text-decoration: underline; text-decoration-color: #86efac; }
.gt-dn-meta { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 13px; color: var(--text-muted); }
.gt-dn-note { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }

.gt-dn-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; text-align: right; min-width: 180px; }
.gt-dn-amt span { display: block; font-size: 12px; font-weight: 600; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.05em; }
.gt-dn-amt strong { font-size: 20px; font-weight: 800; letter-spacing: -0.01em; color: var(--primary-ink); }
.gt-dn-chip { font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
.gt-dn-chip.ok { background: #dcfce7; color: #15803d; }
.gt-dn-chip.warn { background: #fef3c7; color: #92400e; }
.gt-dn-chip.danger { background: #fee2e2; color: #b91c1c; }
.gt-dn-chip.muted { background: #f1f5f9; color: #475569; }
.gt-dn-chip.dark { background: #e2e8f0; color: #0f172a; }
.gt-dn-side .gt-btn { padding: 10px 18px; font-size: 14px; border-radius: 10px; }
.gt-dn-claim { background: #f59e0b; color: #1c1100; }
.gt-dn-claim:hover:not(:disabled) { background: #d97706; box-shadow: 0 6px 16px rgba(245, 158, 11, 0.35); transform: translateY(-1px); }
.gt-dn-sub { font-size: 13px; font-weight: 600; color: var(--primary-ink); text-decoration: none; }
.gt-dn-sub:hover { text-decoration: underline; }
@media (max-width: 760px) {
    .gt-dn { grid-template-columns: minmax(0, 1fr); padding: 16px 16px 16px 22px; gap: 14px; }
    .gt-dn-link { grid-template-columns: 56px minmax(0, 1fr); gap: 14px; }
    .gt-dn-thumb { width: 56px; height: 56px; border-radius: 12px; }
    .gt-dn-side { align-items: flex-start; text-align: left; min-width: 0; }
}

.gt-dn-state { max-width: 520px; margin: 56px auto; padding: 40px 28px; text-align: center; background: #ffffff; border: 1px dashed var(--border-strong); border-radius: 20px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.gt-dn-state h2 { margin: 0; font-size: 20px; font-weight: 800; }
.gt-dn-state p { margin: 0; font-size: 14px; line-height: 1.6; color: var(--text-muted); }
.gt-dn-state .gt-btn { margin-top: 10px; }
.gt-dn-warn { margin: 0 0 16px; padding: 12px 16px; border-radius: 12px; background: #fffbeb; border: 1px solid #fde68a; color: #78350f; font-size: 14px; line-height: 1.6; }
.gt-dn-warn button { margin-left: 6px; padding: 0; background: none; border: none; font: inherit; font-weight: 700; color: inherit; text-decoration: underline; cursor: pointer; }
`;

const Svg = ({ children, size = 26 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
    </svg>
);
const IHeart = () => <Svg><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></Svg>;

const useNow = (ms = 60000) => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), ms);
        return () => clearInterval(id);
    }, [ms]);
    return now;
};

/**
 * Finds the campaigns the connected wallet has donated to.
 * The contract has no per-donor index, so every campaign is asked about this wallet:
 *   phase 1  donations(wallet) + the wallet's DonationReceived events, for every campaign
 *   phase 2  full details only for campaigns the wallet actually donated to
 */
function useMyDonations() {
    const { account, chainId, provider } = useWallet();
    const { getFactoryContractReadOnly, getCampaignContractReadOnly } = useContract();
    const [state, setState] = useState({ status: "loading", rows: [], failed: 0, approx: false });
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!account) { setState({ status: "nowallet", rows: [], failed: 0, approx: false }); return; }
            setState((s) => ({ ...s, status: "loading" }));
            try {
                const factory = getFactoryContractReadOnly();
                if (!factory) { setState({ status: "unsupported", rows: [], failed: 0, approx: false }); return; }

                const all = [...(await factory.getAllCampaigns())];
                let approx = false;

                // phase 1: did this wallet ever give to this campaign?
                const probes = await Promise.all(all.map(async (address, index) => {
                    try {
                        const c = getCampaignContractReadOnly(address);
                        const mine = await c.donations(account);
                        let events = null;
                        try {
                            events = (await queryAll(c, c.filters.DonationReceived(account), provider)).events.filter((e) => e.args);
                        } catch { approx = true; }
                        return { address, index, c, mine, events };
                    } catch (err) {
                        console.error("Could not check campaign", address, err);
                        return null;
                    }
                }));
                const checked = probes.filter(Boolean);
                const hits = checked.filter((p) => (p.events && p.events.length > 0) || p.mine > 0n);

                // phase 2: details for the campaigns that matter
                const rows = await Promise.all(hits.map(async (p) => {
                    try {
                        const c = p.c;
                        const [title, ipfsHash, goal, raised, deadline, balance] = await Promise.all([
                            c.title(), c.ipfsHash(), c.goalAmount(), c.totalDonated(), c.deadline(), c.getContractBalance(),
                        ]);
                        const evs = [...(p.events || [])].sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index);
                        const given = evs.length ? evs.reduce((s, e) => s + e.args.amount, 0n) : p.mine;
                        const count = evs.length || (p.mine > 0n ? 1 : 0);

                        let lastTs = null;
                        if (evs.length) {
                            try { lastTs = (await provider.getBlock(evs[0].blockNumber))?.timestamp ?? null; } catch { /* no time */ }
                        }

                        const deadlineN = Number(deadline);
                        const failedNow = Date.now() >= deadlineN * 1000 && !(goal > 0n && raised >= goal);

                        // donations[] is only ever zeroed by claimRefund, so given > 0 and mine == 0 means it was refunded
                        let refundTx = null;
                        if (p.mine === 0n && given > 0n && failedNow) {
                            try {
                                const r = await queryAll(c, c.filters.RefundClaimed(account), provider);
                                const ev = r.events.find((e) => e.args);
                                if (ev) refundTx = ev.transactionHash;
                            } catch { /* link is optional */ }
                        }

                        return {
                            address: p.address, index: p.index, title, ipfsHash, goal, raised, balance,
                            deadline: deadlineN, mine: p.mine, given, count, lastTs, refundTx,
                        };
                    } catch (err) {
                        console.error("Could not load campaign", p.address, err);
                        return null;
                    }
                }));

                if (cancelled) return;
                const ok = rows.filter(Boolean);
                setState({ status: "ready", rows: ok, failed: rows.length - ok.length, approx });
            } catch (err) {
                console.error("Could not load donations", err);
                if (!cancelled) setState({ status: "error", rows: [], failed: 0, approx: false });
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [account, chainId, provider, reloadKey]);

    return { ...state, reload: () => setReloadKey((k) => k + 1) };
}

// what happened to this donor's money
function outcomeOf(row, stateKey) {
    if (stateKey === "failed") {
        if (row.mine > 0n) return row.balance >= row.mine ? "refund" : "stuck";
        return "refunded";
    }
    if (stateKey === "funded") return "funded";
    return "running";
}

const OUTCOME = {
    running:  { chip: "ok",     label: "Campaign running",   note: "Your donation is held by the smart contract." },
    funded:   { chip: "dark",   label: "Goal reached",       note: "The goal was met. Funds are released only when the board approves a withdrawal." },
    refund:   { chip: "warn",   label: "Refund available",   note: "This campaign ended without reaching its goal. You can claim your donation back." },
    stuck:    { chip: "danger", label: "Refund unavailable", note: "The contract now holds less than you gave, so the refund can't be paid in full right now." },
    refunded: { chip: "muted",  label: "Refunded",           note: "You claimed your refund. It was returned to your wallet." },
};

const MyDonations = () => {
    const navigate = useNavigate();
    const toast = useToast();
    const { symbol, network, explorer, connectWallet, loading: walletLoading } = useWallet();
    const { getCampaignContract } = useContract();
    const { status, rows, failed, approx, reload } = useMyDonations();
    const now = useNow();

    const [claiming, setClaiming] = useState(null);
    const [success, setSuccess] = useState(null);

    const view = useMemo(() => {
        const withState = rows.map((r) => {
            const stateKey = campaignState(r, now);
            return { ...r, stateKey, outcome: outcomeOf(r, stateKey) };
        });
        // refunds first, then most recent donation
        return withState.sort((a, b) => {
            const ra = a.outcome === "refund" ? 1 : 0;
            const rb = b.outcome === "refund" ? 1 : 0;
            if (ra !== rb) return rb - ra;
            return (b.lastTs || 0) - (a.lastTs || 0) || b.index - a.index;
        });
    }, [rows, now]);

    const totals = useMemo(() => {
        const refundable = view.filter((r) => r.outcome === "refund");
        return {
            given: view.reduce((s, r) => s + r.given, 0n),
            refundCount: refundable.length,
            refundSum: refundable.reduce((s, r) => s + r.mine, 0n),
        };
    }, [view]);

    const claim = async (row) => {
        if (claiming) return;
        setClaiming(row.address);
        try {
            const contract = getCampaignContract(row.address);
            if (!contract) { toast.error("Your wallet isn't ready. Reconnect it and try again."); return; }
            const receipt = await toast.track(() => contract.claimRefund(), {
                pending: "Confirm the refund in your wallet...", silent: true,
            });
            if (receipt) {
                setSuccess({ title: row.title, amount: formatAmount(row.mine), hash: receipt.hash });
                reload();
            }
        } finally {
            setClaiming(null);
        }
    };

    const ready = status === "ready";
    const stats = [
        { label: "Total donated", value: ready ? `${formatAmount(totals.given)} ${symbol}` : "-" },
        { label: "Campaigns supported", value: ready ? view.length : "-" },
        {
            label: "Refunds you can claim",
            value: ready ? totals.refundCount : "-",
            hint: ready && totals.refundCount > 0 ? `${formatAmount(totals.refundSum)} ${symbol} waiting for you` : undefined,
        },
    ];

    let body;
    if (status === "nowallet") {
        body = (
            <div className="gt-dn-state">
                <h2>Connect your wallet</h2>
                <p>Connect the wallet you donated from to see your donations.</p>
                <button className="gt-btn gt-btn-primary" onClick={connectWallet} disabled={walletLoading}>
                    {walletLoading ? "Connecting..." : "Connect Wallet"}
                </button>
            </div>
        );
    } else if (status === "unsupported") {
        body = (
            <div className="gt-dn-state">
                <h2>GivTru isn't on this network yet</h2>
                <p>Use the network switcher in the navbar to pick Arbitrum Sepolia or MST.</p>
            </div>
        );
    } else if (status === "error") {
        body = (
            <div className="gt-dn-state">
                <h2>Couldn't load your donations</h2>
                <p>Something went wrong while reading from the blockchain. Check your connection and try again.</p>
                <button className="gt-btn gt-btn-primary" onClick={reload}>Try again</button>
            </div>
        );
    } else if (status === "loading") {
        body = (
            <div className="gt-dn-list">
                {[0, 1, 2].map((i) => <div key={i} className="gt-skeleton" style={{ height: 112, borderRadius: 16 }} />)}
            </div>
        );
    } else if (view.length === 0) {
        body = (
            <div className="gt-dn-state">
                <h2>No donations on {network?.name || "this network"} yet</h2>
                <p>When you donate to a campaign, it shows up here with what happened to your money. If you donated on another network, switch networks from the navbar.</p>
                <button className="gt-btn gt-btn-primary" onClick={() => navigate("/donate")}>Browse campaigns</button>
            </div>
        );
    } else {
        body = (
            <>
                {failed > 0 && (
                    <p className="gt-dn-warn">{failed} campaign{failed === 1 ? "" : "s"} couldn't be loaded.<button onClick={reload}>Retry</button></p>
                )}
                {approx && (
                    <p className="gt-dn-warn">
                        Donation history couldn't be read from this network. Times are missing, and donations you already got refunded may not be listed.
                    </p>
                )}
                <p className="gt-dn-label">Your donations on {network?.name}</p>
                <div className="gt-dn-list">
                    {view.map((r) => {
                        const meta = STATE_META[r.stateKey];
                        const o = OUTCOME[r.outcome];
                        return (
                            <div key={r.address} className="gt-dn" data-o={r.outcome}>
                                <span className="gt-dn-rail" />
                                <Link to={`/campaign/${r.address}`} className="gt-dn-link">
                                    <div className="gt-dn-thumb">
                                        <IpfsImage hash={r.ipfsHash} fallback={<div className="gt-dn-ph"><IHeart /></div>} />
                                    </div>
                                    <div className="gt-dn-main">
                                        <div className="gt-dn-titlerow">
                                            <h3 className="gt-dn-title" title={r.title}>{r.title}</h3>
                                            <span className={meta.badge}>{meta.label}</span>
                                        </div>
                                        <div className="gt-dn-meta">
                                            <span>{r.count} donation{r.count === 1 ? "" : "s"}</span>
                                            {r.lastTs && <span title={formatDateTime(r.lastTs)}>Last gave {timeAgo(r.lastTs, now)}</span>}
                                            <span>Campaign total {formatAmount(r.raised)} of {formatAmount(r.goal)} {symbol}</span>
                                        </div>
                                        <p className="gt-dn-note">{o.note}</p>
                                    </div>
                                </Link>

                                <div className="gt-dn-side">
                                    <div className="gt-dn-amt"><span>You donated</span><strong>{formatAmount(r.given)} {symbol}</strong></div>
                                    <span className={`gt-dn-chip ${o.chip}`}>{o.label}</span>
                                    {r.outcome === "refund" && (
                                        <button className="gt-btn gt-dn-claim" onClick={() => claim(r)} disabled={claiming === r.address}>
                                            {claiming === r.address ? "Processing..." : `Claim ${formatAmount(r.mine)} ${symbol}`}
                                        </button>
                                    )}
                                    {r.outcome === "refunded" && r.refundTx && <TxLink hash={r.refundTx} label="View refund" />}
                                    {r.outcome !== "refund" && !(r.outcome === "refunded" && r.refundTx) && (
                                        <Link to={`/campaign/${r.address}`} className="gt-dn-sub">View campaign</Link>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </>
        );
    }

    return (
        <div className="gt-dn-page">
            <style>{css}</style>

            {success && (
                <SuccessDialog
                    title="Refund claimed"
                    headline={`${success.amount} ${symbol}`}
                    subtitle={`returned to your wallet from ${success.title}`}
                    rows={[
                        { label: "Status", value: "Confirmed" },
                        { label: "Network", value: network?.name || "-" },
                        { label: "Transaction", value: shortAddress(success.hash), mono: true },
                    ]}
                    note="Your refund is recorded on-chain."
                    explorerUrl={explorer ? `${explorer}/tx/${success.hash}` : null}
                    onClose={() => setSuccess(null)}
                />
            )}

            <WorkspaceHeader
                eyebrow="Donor workspace"
                title="My donations"
                subtitle="Every donation you've made, and what became of it."
                actions={<button className="gt-btn gt-btn-primary" onClick={() => navigate("/donate")}>Browse campaigns</button>}
                stats={stats}
            />
            <main className="gt-dn-inner">{body}</main>
        </div>
    );
};

export default MyDonations;