import { createContext, useContext, useState, useEffect, useRef } from "react";
import { ethers } from "ethers";
import CampaignFactoryABI from "../contracts/CampaignFactory.json";
import CampaignABI from "../contracts/Campaign.json";
import { NETWORKS, DEFAULT_CHAIN_ID, getNetwork, toHex } from "../contracts/networks";
import { queryAll } from "../utils/events";
import WalletModal from "../components/WalletModal";

const WalletContext = createContext();

// switch the wallet to a supported chain, adding it first if the wallet doesn't know it
const switchChain = async (eth, id) => {
    const net = NETWORKS[id];
    const hexId = toHex(id);
    try {
        await eth.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: hexId }],
        });
    } catch (err) {
        if (err.code === 4902) {
            await eth.request({
                method: "wallet_addEthereumChain",
                params: [{
                    chainId: hexId,
                    chainName: net.name,
                    nativeCurrency: { name: net.symbol, symbol: net.symbol, decimals: 18 },
                    rpcUrls: [net.rpc],
                    blockExplorerUrls: [net.explorer],
                }],
            });
        } else {
            throw err;
        }
    }
};

/**
 * Roles a wallet can have on a network. They only ever grow on-chain (campaigns can't be deleted,
 * boards can't change, a donation can't be un-made), so we union the fresh result with a local cache.
 * That also keeps the "My Donations" link for a donor whose only donation was later refunded.
 */
const EMPTY_ROLES = { board: false, campaigner: false, donor: false };
const cacheKey = (id, acct) => `gt:roles:${id}:${acct.toLowerCase()}`;
const readCache = (id, acct) => {
    try {
        const raw = localStorage.getItem(cacheKey(id, acct));
        return raw ? { ...EMPTY_ROLES, ...JSON.parse(raw) } : null;
    } catch { return null; }
};
const writeCache = (id, acct, roles) => {
    try { localStorage.setItem(cacheKey(id, acct), JSON.stringify(roles)); } catch { /* storage unavailable */ }
};

/**
 * v1 factories have no event index, so we ask every campaign (1 + 2N contract reads).
 * Kept as the fallback for networks without a v2 factory and for when an index query fails.
 */
async function scanRoles(acct, prov, factory) {
    const [mine, all] = await Promise.all([
        factory.getCampaignsByCampaigner(acct),
        factory.getAllCampaigns(),
    ]);
    let board = false;
    let donor = false;
    await Promise.all(all.map(async (addr) => {
        try {
            const c = new ethers.Contract(addr, CampaignABI.abi, prov);
            const [isMember, given] = await Promise.all([c.isBoardMember(acct), c.donations(acct)]);
            if (isMember) board = true;
            if (given > 0n) donor = true;
        } catch (err) {
            console.error("Role check failed for", addr, err);
        }
    }));
    return { board, campaigner: mine.length > 0, donor };
}

/**
 * v2 factories emit BoardMemberAdded(campaign, member) and DonationRecorded(campaign, donor, amount)
 * with the account as an indexed topic, so each role is one filtered log query, independent of
 * how many campaigns exist.
 */
async function indexedRoles(acct, prov, factory, fromBlock) {
    const [mine, boardLogs, donorLogs] = await Promise.all([
        factory.getCampaignsByCampaigner(acct),
        queryAll(factory, factory.filters.BoardMemberAdded(null, acct), prov, fromBlock),
        queryAll(factory, factory.filters.DonationRecorded(null, acct), prov, fromBlock),
    ]);
    return {
        board: boardLogs.events.length > 0,
        campaigner: mine.length > 0,
        donor: donorLogs.events.length > 0,
    };
}
// read-only provider for visitors with no wallet (one per chain, reused)
const publicProviders = new Map();
const getPublicProvider = (id) => {
    const net = NETWORKS[id];
    if (!net?.rpc) return null;
    if (!publicProviders.has(id)) {
        publicProviders.set(id, new ethers.JsonRpcProvider(net.rpc, id, { staticNetwork: true }));
    }
    return publicProviders.get(id);
};

export const WalletProvider = ({ children }) => {
    const [account, setAccount]     = useState(null);
    const [provider, setProvider]   = useState(null);
    const [signer, setSigner]       = useState(null);
    const [chainId, setChainId]     = useState(null); // number
    const [loading, setLoading]     = useState(false);
    const [error, setError]         = useState(null);
    const [roles, setRoles]         = useState({ ...EMPTY_ROLES, loading: false });
    const [rawProvider, setRawProvider]     = useState(null);
    const [showModal, setShowModal]         = useState(false);
    const rolesSeq = useRef(0); // ignore results from a scan that has been superseded

    // derived from the active chain
    const network        = getNetwork(chainId);
    const factoryAddress = network?.factory || null;
    const symbol         = network?.symbol || "ETH";
    const explorer       = network?.explorer || "";
    // what the app READS from: the wallet's chain when connected, otherwise the default chain over a public RPC
    const connected          = !!(account && chainId);
    const readChainId        = connected ? chainId : DEFAULT_CHAIN_ID;
    const readNetwork        = getNetwork(readChainId);
    const readFactoryAddress = readNetwork?.factory || null;
    const readSymbol         = readNetwork?.symbol || "ETH";
    const readProvider       = connected ? provider : getPublicProvider(DEFAULT_CHAIN_ID);

    /**
     * Work out this wallet's roles: campaigner (started a campaign), board (on any board), donor.
     * Indexed networks (v2) use three event queries; others fall back to scanning every campaign.
     */
    const loadRoles = async (acct, prov, factoryAddr, id) => {
        const seq = ++rolesSeq.current;
        if (!acct || !factoryAddr) { setRoles({ ...EMPTY_ROLES, loading: false }); return; }

        const cached = readCache(id, acct) || EMPTY_ROLES;
        setRoles({ ...cached, loading: true }); // show what we already knew straight away

        try {
            const net = getNetwork(id);
            const factory = new ethers.Contract(factoryAddr, CampaignFactoryABI.abi, prov);

            let fresh;
            if (net?.indexed) {
                try {
                    fresh = await indexedRoles(acct, prov, factory, net.deployBlock || 0);
                } catch (err) {
                    console.warn("Event index query failed, falling back to scan:", err);
                    fresh = await scanRoles(acct, prov, factory);
                }
            } else {
                fresh = await scanRoles(acct, prov, factory);
            }

            const next = {
                board:      fresh.board      || cached.board,
                campaigner: fresh.campaigner || cached.campaigner,
                donor:      fresh.donor      || cached.donor,
            };
            writeCache(id, acct, next);
            if (seq === rolesSeq.current) setRoles({ ...next, loading: false });
        } catch (err) {
            console.error("Role check failed:", err);
            if (seq === rolesSeq.current) setRoles({ ...cached, loading: false });
        }
    };

    // call after something changes a role (a donation, launching a campaign)
    const refreshRoles = () => {
        if (account && provider && factoryAddress) return loadRoles(account, provider, factoryAddress, chainId);
    };

    // Listen on the CHOSEN wallet
    useEffect(() => {
        if (!rawProvider) return;

        const handleAccountsChanged = async (accounts) => {
            if (accounts.length === 0) {
                disconnectWallet();
            } else {
                const web3Provider = new ethers.BrowserProvider(rawProvider);
                const web3Signer   = await web3Provider.getSigner();
                const net          = await web3Provider.getNetwork();
                const id           = Number(net.chainId);
                setProvider(web3Provider);
                setSigner(web3Signer);
                setAccount(accounts[0]);
                loadRoles(accounts[0], web3Provider, getNetwork(id)?.factory, id);
            }
        };

        const handleChainChanged = async (newChainId) => {
            const id = Number(newChainId); // works for hex ("0x66eee") and decimal
            const web3Provider = new ethers.BrowserProvider(rawProvider);
            const web3Signer   = await web3Provider.getSigner();
            const addr         = await web3Signer.getAddress();
            setProvider(web3Provider);
            setSigner(web3Signer);
            setChainId(id);
            loadRoles(addr, web3Provider, getNetwork(id)?.factory, id);
        };

        rawProvider.on("accountsChanged", handleAccountsChanged);
        rawProvider.on("chainChanged", handleChainChanged);

        return () => {
            rawProvider.removeListener("accountsChanged", handleAccountsChanged);
            rawProvider.removeListener("chainChanged", handleChainChanged);
        };
    }, [rawProvider]);

    // Connect button -> opens the picker
    const connectWallet = () => {
        setError(null);
        setShowModal(true);
    };

    // User picked a wallet
    const connectWith = async (wallet) => {
        const eth = wallet.provider;
        try {
            setLoading(true);
            setError(null);

            try {
                await eth.request({
                    method: "wallet_requestPermissions",
                    params: [{ eth_accounts: {} }],
                });
            } catch (err) {
                if (err.code === 4001) throw err;
            }

            const accounts = await eth.request({ method: "eth_requestAccounts" });
            if (!accounts || accounts.length === 0) {
                setError("No account selected.");
                return;
            }

            // keep the wallet's chain if we support it, otherwise move it to the default
            const current = Number(await eth.request({ method: "eth_chainId" }));
            if (!NETWORKS[current]) {
                await switchChain(eth, DEFAULT_CHAIN_ID);
            }

            const web3Provider = new ethers.BrowserProvider(eth);
            const web3Signer   = await web3Provider.getSigner();
            const net          = await web3Provider.getNetwork();
            const id           = Number(net.chainId);

            setRawProvider(eth);
            setProvider(web3Provider);
            setSigner(web3Signer);
            setAccount(accounts[0]);
            setChainId(id);
            // not awaited: connecting shouldn't wait for the role lookup
            loadRoles(accounts[0], web3Provider, getNetwork(id)?.factory, id);
        } catch (err) {
            if (err.code === 4001) {
                setError("Connection rejected.");
            } else {
                setError(err.message);
            }
        } finally {
            setLoading(false);
        }
    };

    // called by the navbar network dropdown
    const switchNetwork = async (id) => {
        if (!rawProvider) return;
        try {
            setError(null);
            await switchChain(rawProvider, Number(id));
            // the chainChanged listener updates everything else
        } catch (err) {
            setError(err.code === 4001 ? "Network switch rejected." : err.message);
        }
    };

    const disconnectWallet = () => {
        rolesSeq.current++; // drop any lookup still in flight
        setAccount(null);
        setProvider(null);
        setSigner(null);
        setChainId(null);
        setError(null);
        setRoles({ ...EMPTY_ROLES, loading: false });
        setRawProvider(null);
    };

    const shortAddress = (addr) => {
        if (!addr) return "";
        return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
    };

    return (
        <WalletContext.Provider value={{
            account,
            provider,
            signer,
            chainId,
            network,
            symbol,
            explorer,
            readChainId, 
            readNetwork, 
            readFactoryAddress, 
            readSymbol, 
            readProvider,
            factoryAddress,
            loading,
            error,
            isBoardMember: roles.board,
            hasCampaigns: roles.campaigner,
            hasDonated: roles.donor,
            rolesLoading: roles.loading,
            refreshRoles,
            connectWallet,
            disconnectWallet,
            switchNetwork,
            shortAddress,
        }}>
            {children}
            <WalletModal
                open={showModal}
                onClose={() => setShowModal(false)}
                onSelect={connectWith}
            />
        </WalletContext.Provider>
    );
};

export const useWallet = () => useContext(WalletContext);