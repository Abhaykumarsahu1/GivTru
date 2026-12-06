import { useWallet } from "../context/WalletContext";
import { useNavigate, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import { NETWORKS } from "../contracts/networks";
import GivTru from "../assets/GivTru.png";
import GtSelect from "./GtSelect";

const css = `
/* logo (left) | links (centered in the free space) | wallet controls (right) */

/* force the page behind the navbar to be light (removes the dark strip) */
html, body, #root { background-color: #f8fbf9 !important; }
html body {
    background-image:
        radial-gradient(640px 420px at 6% 10%,  rgba(34, 197, 94, 0.12), transparent 70%),
        radial-gradient(720px 520px at 96% 28%, rgba(99, 102, 241, 0.10), transparent 70%),
        radial-gradient(620px 460px at 68% 100%, rgba(250, 204, 21, 0.09), transparent 70%),
        radial-gradient(rgba(15, 23, 42, 0.07) 1px, transparent 1.2px);
    background-size: auto, auto, auto, 22px 22px;
    background-attachment: fixed;
}

.gt-nav {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 16px;
    padding: 14px var(--page-gutter);
    background: rgba(255, 255, 255, 0.97);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid rgba(15, 23, 42, 0.07);
    position: sticky;
    top: 0;
    z-index: 100;
    transform: translateZ(0);
    transition: background 0.25s ease, box-shadow 0.25s ease;
}
.gt-nav.is-scrolled {
    background: rgba(255, 255, 255, 0.85);
    box-shadow: 0 6px 24px rgba(15, 23, 42, 0.07);
}

.gt-logo {
    grid-column: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    font-family: var(--font-sans);
    font-size: 24px;
    font-weight: 800;
    color: #16a34a;
    letter-spacing: -0.01em;
    transition: transform 0.2s ease, color 0.2s;
}
.gt-logo img { transition: transform 0.3s ease; }
.gt-logo:hover { transform: translateY(-1px); color: #15803d; }
.gt-logo:hover img { transform: rotate(-10deg) scale(1.1); }
.gt-logo:active { transform: translateY(0); }

.gt-nav-links {
    grid-column: 2;
    justify-self: center;
    display: flex;
    align-items: center;
    gap: 6px;
}
.gt-nav-link {
    position: relative;
    background: transparent;
    border: none;
    border-radius: 10px;
    padding: 8px 14px;
    cursor: pointer;
    font-family: var(--font-sans);
    font-size: 14px;
    font-weight: 600;
    color: var(--text-muted);
    white-space: nowrap;
    transition: color 0.15s, background 0.15s, transform 0.15s;
}
/* underline grows out from the centre */
.gt-nav-link::after {
    content: "";
    position: absolute;
    left: 14%;
    right: 14%;
    bottom: 2px;
    height: 2px;
    border-radius: 2px;
    background: var(--primary);
    transform: scaleX(0);
    transform-origin: center;
    transition: transform 0.22s ease;
}
.gt-nav-link:hover { color: var(--text); background: rgba(34, 197, 94, 0.09); transform: translateY(-1px); }
.gt-nav-link:hover::after { transform: scaleX(1); }
.gt-nav-link:active { transform: translateY(0); }
.gt-nav-link:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.gt-nav-link.is-active { color: var(--primary-ink); }
.gt-nav-link.is-active::after { transform: scaleX(1); }
.gt-nav-link.is-board::after { background: #f59e0b; }
.gt-nav-link.is-board:hover { background: rgba(245, 158, 11, 0.12); }
.gt-nav-link.is-board.is-active { color: #b45309; }

.gt-nav-right {
    grid-column: 3;
    display: flex;
    align-items: center;
    gap: 12px;
}
/* buttons in the navbar lift slightly on hover */
.gt-nav .gt-btn { transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s, border-color 0.15s; }
.gt-nav .gt-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 16px rgba(15, 23, 42, 0.14); }
.gt-nav .gt-btn:active:not(:disabled) { transform: translateY(0); box-shadow: none; }

/* network pill: status dot + chain name (native select inside, so it works everywhere) */
.gt-net {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 8px 0 12px;
    background: rgba(255, 255, 255, 0.85);
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
}
.gt-net:hover { border-color: var(--primary); transform: translateY(-1px); box-shadow: 0 4px 12px rgba(34, 197, 94, 0.15); }
.gt-net:focus-within { box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.25); }
.gt-net-dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; flex-shrink: 0; }
.gt-net.is-bad { border-color: #f59e0b; background: #fffbeb; }
.gt-net.is-bad .gt-net-dot { background: #f59e0b; }
.gt-net select {
    border: none;
    background: transparent;
    color: var(--text);
    font-family: var(--font-sans);
    font-size: 13px;
    font-weight: 600;
    padding: 8px 4px;
    cursor: pointer;
    outline: none;
}

.gt-address {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 13px;
    background: var(--surface-alt);
    padding: 7px 12px;
    border-radius: var(--radius-md);
    transition: background 0.15s, color 0.15s;
}
.gt-address:hover { background: #dcfce7; color: var(--primary-ink); }

@media (max-width: 1320px) {
    .gt-address { display: none; }
    .gt-nav-link { padding: 8px 10px; }
}
@media (max-width: 900px) {
    .gt-nav { display: flex; flex-wrap: wrap; justify-content: space-between; }
    .gt-nav-links { order: 3; width: 100%; justify-content: center; overflow-x: auto; }
}
@media (max-width: 560px) {
    .gt-nav-right { gap: 8px; }
}
@media (prefers-reduced-motion: reduce) {
    .gt-nav, .gt-logo, .gt-logo img, .gt-nav-link, .gt-nav-link::after, .gt-nav .gt-btn, .gt-net { transition: none; }
    .gt-nav-link:hover, .gt-logo:hover, .gt-net:hover, .gt-nav .gt-btn:hover:not(:disabled) { transform: none; }
}
`;

const Navbar = () => {
    const {
        account, connectWallet, disconnectWallet, shortAddress, loading,
        isBoardMember, hasCampaigns, hasDonated, chainId, switchNetwork,
    } = useWallet();
    const navigate = useNavigate();
    const location = useLocation();

    const [scrolled, setScrolled] = useState(false);
useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
}, []);

    // the register page is a focused flow with its own tiny header
    if (location.pathname === "/register") return null;

    const isActive = (path) =>
        location.pathname === path ||
        location.pathname.startsWith(path + "/") ||
        (path === "/donate" && location.pathname.startsWith("/campaign/")) ||
        (path === "/board-home" && location.pathname.startsWith("/board/"));

    // what a connected wallet sees depends on what it has actually done
    const links = [
        { path: "/donate",       label: "Browse Campaigns", show: true },
        { path: "/my-donations", label: "My Donations",     show: hasDonated },
        { path: "/register",     label: "Start Campaign",   show: true },
        { path: "/dashboard",    label: "My Campaigns",     show: hasCampaigns },
    ].filter((l) => l.show);

    const unsupported = account && !NETWORKS[chainId];

    return (
        <>
            <style>{css}</style>
            <nav className={`gt-nav ${scrolled ? "is-scrolled" : ""}`}>
                <button className="gt-logo" onClick={() => navigate("/")} aria-label="GivTru home">
                    <img src={GivTru} alt="" height="34" style={{ display: "block" }} />
                    GivTru
                </button>

                {/* always rendered so the grid keeps its middle column */}
                <div className="gt-nav-links">
                    {account && links.map((l) => (
                        <button
                            key={l.path}
                            className={`gt-nav-link${isActive(l.path) ? " is-active" : ""}`}
                            onClick={() => navigate(l.path)}
                        >
                            {l.label}
                        </button>
                    ))}
                    {account && isBoardMember && (
                        <button
                            className={`gt-nav-link is-board${isActive("/board-home") ? " is-active" : ""}`}
                            onClick={() => navigate("/board-home")}
                        >
                            Board Member
                        </button>
                    )}
                </div>

                <div className="gt-nav-right">
                    {account ? (
                        <>
                           <GtSelect
                                variant="pill"
                                align="right"
                                warn={unsupported}
                                ariaLabel="Network"
                                value={NETWORKS[chainId] ? chainId : ""}
                                onChange={(id) => switchNetwork(id)}
                                options={[
                                    ...(unsupported ? [{ value: "", label: "Unsupported network", disabled: true }] : []),
                                    ...Object.values(NETWORKS).map((n) => ({ value: n.chainId, label: n.name })),
                                ]}
                            />
                            <span className="gt-address">{shortAddress(account)}</span>
                            <button className="gt-btn gt-btn-danger" onClick={disconnectWallet}>
                                Disconnect
                            </button>
                        </>
                    ) : (
                        <button
                            className="gt-btn gt-btn-primary"
                            onClick={connectWallet}
                            disabled={loading}
                        >
                            {loading ? "Connecting..." : "Connect Wallet"}
                        </button>
                    )}
                </div>
            </nav>
        </>
    );
};

export default Navbar;