import { ethers } from "ethers";
import { useWallet } from "../context/WalletContext";
import CampaignFactoryABI from "../contracts/CampaignFactory.json";
import CampaignABI from "../contracts/Campaign.json";

export const useContract = () => {
    const { signer, factoryAddress, readProvider, readFactoryAddress } = useWallet();

    const getFactoryContract = () => {
        if (!signer || !factoryAddress) return null;
        return new ethers.Contract(factoryAddress, CampaignFactoryABI.abi, signer);
    };

    const getCampaignContract = (address) => {
        if (!signer) return null;
        return new ethers.Contract(address, CampaignABI.abi, signer);
    };

    const getFactoryContractReadOnly = () => {
    if (!readProvider || !readFactoryAddress) return null;
    return new ethers.Contract(readFactoryAddress, CampaignFactoryABI.abi, readProvider);
};

const getCampaignContractReadOnly = (address) => {
    if (!readProvider) return null;
    return new ethers.Contract(address, CampaignABI.abi, readProvider);
};
    return {
        getFactoryContract,
        getCampaignContract,
        getFactoryContractReadOnly,
        getCampaignContractReadOnly,
    };
};