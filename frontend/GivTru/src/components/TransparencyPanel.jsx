import { useEffect, useState } from "react";
import { useWallet } from "../context/WalletContext";
import { useContract } from "../hooks/useContract";
import { formatAmount } from "../utils/campaign";

const LOW_ACTIVITY_TXS = 5;   // fewer transactions than this = new or low-activity wallet
const SELF_FUND_PCT = 20;     // campaigner funding more than this share of the total gets flagged
const MAX_OTHER = 10;         // how many of the campaigner's other campaigns we compare boards against

const css = `
.gt-tp { margin-top: 28px; background: #ffffff; border: 1px solid var(--border); border-radius: 16px; padding: 22px 24px; }
.gt-tp h2 { margin: 0 0 4px; font-size: 18px; font-weight: 800; }
.gt-tp-note { margin: 0 0 16px; font-size: 13px; color: var(--text-muted); line-height: 1.55; }
.gt-tp-flags { list-style: none; margin: 0 0 18px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.gt-tp-flag { padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.5; background: #fffbeb; border: 1px solid #fde68a; color: #78350f; }
.gt-tp-flag.is-ok { background: #f0fdf4; border-color: #bbf7d0; color: #14532d; }
.gt-tp-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.gt-tp-table th { text-align: left; font-size: 12px; font-weight: 700; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.04em; padding: 6px 8px; border-bottom: 1px solid var(--border); }
.gt-tp-table td { padding: 10px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
.gt-tp-table tr:last-child td { border-bottom: none; }
.gt-tp-addr { font-family: var(--font-mono); font-size: 13px; color: var(--text); }
.gt-tp-addr a { color: inherit; text-decoration: underline; text-decoration-color: var(--border-strong); }
.gt-tp-tag { display: inline-block; margin: 2px 4px 0 0; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--surface-alt); color: var(--text-muted); }
.gt-tp-tag.is-warn { background: #fef3c7; color: #92400e; }
.gt-tp-wrap { overflow-x: auto; }
`;

const short = (a) => `${a.slice(0, 6)}...${a.slice(-4)}`;

function useTransparency(address) {
    const { readChainId, readProvider } = useWallet();
    const { getFactoryContractReadOnly, getCampaignContractReadOnly } = useContract();
    const [state, setState] = useState({ status: "loading" });

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setState({ status: "loading" });
            try {
                const c = getCampaignContractReadOnly(address);
                if (!c || !readProvider) { if (!cancelled) setState({ status: "error" }); return; }

                const [campaigner, boardRaw, raised] = await Promise.all([
                    c.campaigner(), c.getBoardMembers(), c.totalDonated(),
                ]);
                const board = [...boardRaw];

                const describe = async (addr) => {
                    const [txs, code, donated] = await Promise.all([
                        readProvider.getTransactionCount(addr),
                        readProvider.getCode(addr),
                        c.donations(addr),
                    ]);
                    return { address: addr, txs: Number(txs), isContract: code !== "0x", donated };
                };
                const [who, ...trustees] = await Promise.all([describe(campaigner), ...board.map(describe)]);

                // do the same trustees sit on the boards of this campaigner's other campaigns?
                const overlap = new Set();
                let otherCount = 0;
                const factory = getFactoryContractReadOnly();
                if (factory) {
                    const mine = await factory.getCampaignsByCampaigner(campaigner);
                    const others = mine.filter((a) => a.toLowerCase() !== address.toLowerCase());
                    otherCount = others.length;
                    await Promise.all(others.slice(-MAX_OTHER).map(async (other) => {
                        try {
                            const oc = getCampaignContractReadOnly(other);
                            const flags = await Promise.all(board.map((b) => oc.isBoardMember(b)));
                            flags.forEach((f, i) => { if (f) overlap.add(board[i].toLowerCase()); });
                        } catch { /* skip a campaign we can't read */ }
                    }));
                }

                if (!cancelled) setState({ status: "ready", who, trustees, raised, otherCount, overlap });
            } catch (err) {
                console.error("Transparency panel failed", err);
                if (!cancelled) setState({ status: "error" });
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [address, readChainId, readProvider]);

    return state;
}

const TransparencyPanel = ({ address }) => {
    const { readNetwork, readSymbol } = useWallet();
    const d = useTransparency(address);
    const explorer = readNetwork?.explorer || "";

    if (d.status === "loading") {
        return (<section className="gt-tp"><style>{css}</style><h2>Who is behind this campaign</h2><p className="gt-tp-note">Checking on-chain activity...</p></section>);
    }
    if (d.status === "error") return null; // optional info, never block the page

    const { who, trustees, raised, otherCount, overlap } = d;
    const pct = (amount) => (raised > 0n ? Number((amount * 10000n) / raised) / 100 : 0);

    const donatedTrustees = trustees.filter((t) => t.donated > 0n);
    const trusteeShare = pct(donatedTrustees.reduce((s, t) => s + t.donated, 0n));
    const selfShare = pct(who.donated);
    const lowActivity = trustees.filter((t) => !t.isContract && t.txs < LOW_ACTIVITY_TXS);

    const flags = [];
    if (donatedTrustees.length > 0) {
        flags.push(`${donatedTrustees.length} of ${trustees.length} trustees also donated to this campaign (${trusteeShare}% of the total raised).`);
    }
    if (who.donated > 0n && selfShare >= SELF_FUND_PCT) {
        flags.push(`The campaigner's own wallet gave ${selfShare}% of the total raised (${formatAmount(who.donated)} ${readSymbol}).`);
    }
    if (lowActivity.length > 0) {
        flags.push(`${lowActivity.length} of ${trustees.length} trustees use new or low-activity wallets (fewer than ${LOW_ACTIVITY_TXS} transactions).`);
    }
    if (overlap.size > 0) {
        flags.push(`${overlap.size} of ${trustees.length} trustees also sit on the board of another campaign by the same campaigner.`);
    }

    const row = (w, role) => {
        const tags = [];
        if (w.isContract) tags.push(<span key="c" className="gt-tp-tag">Contract wallet</span>);
        else tags.push(<span key="t" className={`gt-tp-tag${w.txs < LOW_ACTIVITY_TXS ? " is-warn" : ""}`}>{w.txs} transactions</span>);
        if (w.donated > 0n) tags.push(<span key="d" className="gt-tp-tag is-warn">Donated {formatAmount(w.donated)} {readSymbol}</span>);
        if (role === "Trustee" && overlap.has(w.address.toLowerCase())) tags.push(<span key="o" className="gt-tp-tag is-warn">Also on another board</span>);
        return (
            <tr key={role + w.address}>
                <td>{role}</td>
                <td className="gt-tp-addr">
                    {explorer ? <a href={`${explorer}/address/${w.address}`} target="_blank" rel="noreferrer">{short(w.address)}</a> : short(w.address)}
                </td>
                <td>{tags}</td>
            </tr>
        );
    };

    return (
        <section className="gt-tp" aria-label="Campaign transparency">
            <style>{css}</style>
            <h2>Who is behind this campaign</h2>
            <p className="gt-tp-note">
                These are signals from public on-chain data, not proof of anything. A careful bad actor can avoid every flag, so check the trustees before you donate.
            </p>

            <ul className="gt-tp-flags">
                {flags.length === 0
                    ? <li className="gt-tp-flag is-ok">No warning signals found.{otherCount === 0 ? " This is the first campaign from this wallet." : ""}</li>
                    : flags.map((f) => <li key={f} className="gt-tp-flag">{f}</li>)}
                {flags.length > 0 && otherCount === 0 && <li className="gt-tp-flag is-ok">This is the first campaign from this wallet.</li>}
            </ul>

            <div className="gt-tp-wrap">
                <table className="gt-tp-table">
                    <thead><tr><th>Role</th><th>Wallet</th><th>Signals</th></tr></thead>
                    <tbody>
                        {row(who, "Campaigner")}
                        {trustees.map((t) => row(t, "Trustee"))}
                    </tbody>
                </table>
            </div>
        </section>
    );
};

export default TransparencyPanel;