// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "./TID73.sol";

interface IStandardLiquidity {
    function addBid(address token, uint64 unitsPerLot) external payable;
}
interface IStandardGas {
    function reimburse(address claimant,uint256 amount) external;
}
interface IExistingAssets {
    function asset(string calldata ticker) external view returns(address);
}

uint256 constant STANDARD_ASSET_LIQUIDITY = 5.84 ether;

contract StandardMiningAsset is TIDAsset {
    IStandardLiquidity public constant pool = IStandardLiquidity(0x3C1B955d422293B825602e9C87f85BA9e3c281a5);
    uint256 public constant liquidityETH = STANDARD_ASSET_LIQUIDITY;
    IStandardGas public immutable registry;
    uint32 public claims;
    event LiquiditySubmitted(uint256 amount,uint256 gasRebate);

    constructor(string memory ticker,uint64 reward,address publisher,address fund) payable
        TIDAsset(ticker,reward,2**36,2**28,0,publisher,fund) {
        require(msg.value==liquidityETH && reward!=0);
        registry=IStandardGas(msg.sender);
    }

    function afterClaim() internal override {
        if(++claims!=CAP)return;
        uint256 startGas=gasleft();
        pool.addBid{value:liquidityETH}(address(this),unitsPerLot);
        uint256 price=block.basefee+1 gwei;
        if(tx.gasprice<price)price=tx.gasprice;
        uint256 rebate=(startGas-gasleft())*price;
        registry.reimburse(msg.sender,rebate);
        emit LiquiditySubmitted(liquidityETH,rebate);
    }
}

contract StandardLaunchpad {
    address payable public constant treasury=payable(0x4f0495c1424798f4697c332A766A2Ae91659498a);
    uint256 public constant launchFee=7.3 ether;
    uint256 public constant liquidityETH=STANDARD_ASSET_LIQUIDITY;
    uint256 public constant tideLiquidityETH = 1.314 ether;
    IStandardLiquidity public constant locker = IStandardLiquidity(0x3C1B955d422293B825602e9C87f85BA9e3c281a5);
    address public constant tide = 0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f;
    mapping(string=>address) public asset;
    mapping(address=>bool) public registered;
    mapping(address=>uint256) public rebateCredit;
    uint256 public officialReserve;
    event Issued(string ticker,address indexed token,address indexed issuer,uint64 unitsPerLot);
    event Reimbursed(address indexed asset,address indexed claimant,uint256 amount);

    function issue(string calldata ticker,uint64 reward,uint16 interval) external payable returns(address token){
        require(msg.value==launchFee && reward>0 && interval==900 && asset[ticker]==address(0));
        bytes memory name=bytes(ticker);
        require(name.length>=2 && name.length<=8);
        bool numeric=name[0]>=0x30 && name[0]<=0x39;
        if(!numeric)require(name.length>=3);
        for(uint256 i;i<name.length;++i)require(numeric?(name[i]>=0x30 && name[i]<=0x39):(name[i]>=0x41 && name[i]<=0x5a));
        address old=numeric?0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E:0x2aBa65ce5616d979E336C2b910617c4c74692db9;
        require(IExistingAssets(old).asset(ticker)==address(0) && IExistingAssets(0xCd1c084239e177CC1c821Bda5468A74E2D7EE7fD).asset(ticker)==address(0));
        require(IExistingAssets(0x1a48ffCc86680f535B8062B01BaE149B94444fd2).asset(ticker)==address(0));
        token=address(new StandardMiningAsset{value:liquidityETH}(ticker,reward,msg.sender,treasury));
        asset[ticker]=token;
        registered[token]=true;
        officialReserve += launchFee - liquidityETH - tideLiquidityETH;
        locker.addBid{value: tideLiquidityETH}(tide, 1000);
        emit Issued(ticker,token,msg.sender,reward);
    }

    function fundGas() external payable {officialReserve+=msg.value;}

    function reimburse(address claimant,uint256 amount) external {
        require(registered[msg.sender]);
        officialReserve-=amount;
        (bool sent,)=payable(claimant).call{value:amount,gas:10000}("");
        if(!sent)rebateCredit[claimant]+=amount;
        emit Reimbursed(msg.sender,claimant,amount);
    }

    function withdrawRebate() external {
        uint256 amount=rebateCredit[msg.sender];require(amount>0);
        delete rebateCredit[msg.sender];
        (bool sent,)=payable(msg.sender).call{value:amount}("");require(sent);
    }

    function withdrawOfficialShare(uint256 amount) external {
        require(msg.sender==treasury);
        officialReserve-=amount;
        (bool sent,)=treasury.call{value:amount}("");require(sent);
    }
}
