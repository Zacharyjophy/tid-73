// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./BatchMiningAsset.sol";
interface ISymbolBook {function asset(string calldata) external view returns(address);}

contract PaidLaunchpad {
    address payable public constant treasury=payable(0x4f0495c1424798f4697c332A766A2Ae91659498a);
    uint256 public constant launchFee=0.01 ether;
    ILockedBidPool public immutable pool;
    mapping(string=>address) public asset;
    mapping(address=>bool) public registered;
    event GasFunded(address indexed payer,uint256 value);
    event GasUsed(address indexed asset,uint256 value);
    event Issued(string ticker,address indexed token,address indexed issuer,uint64 unitsPerLot);

    constructor(ILockedBidPool lockedPool){require(address(lockedPool).code.length>0);pool=lockedPool;}

    function fundGas() external payable {emit GasFunded(msg.sender,msg.value);}
    function reimburse(uint256 amount) external {
        require(registered[msg.sender] && address(this).balance>=amount,"Insufficient reserve or unknown asset");
        (bool sent,)=payable(msg.sender).call{value:amount}("");require(sent);
        emit GasUsed(msg.sender,amount);
    }

    function withdrawOfficialShare(uint256 amount) external {
        require(msg.sender==treasury);
        (bool sent,)=treasury.call{value:amount}("");require(sent);
    }

    function issue(string calldata ticker,uint64 units,uint16 interval) external payable returns(address token){
        require(msg.value==launchFee && units>0 && asset[ticker]==address(0));
        bytes memory name=bytes(ticker);
        require(name.length>=2 && name.length<=8);
        bool numeric=name[0]>=0x30 && name[0]<=0x39;
        if(!numeric)require(name.length>=3);
        for(uint256 i;i<name.length;i++)require(numeric?(name[i]>=0x30 && name[i]<=0x39):(name[i]>=0x41 && name[i]<=0x5a));
        ISymbolBook legacy=ISymbolBook(numeric?0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E:0x2aBa65ce5616d979E336C2b910617c4c74692db9);
        require(legacy.asset(ticker)==address(0),"Existing asset");
        token=address(new BatchMiningAsset(ticker,units,interval,msg.sender,treasury,pool));
        asset[ticker]=token;registered[token]=true;
        (bool paid,)=treasury.call{value:msg.value}("");require(paid);
        emit Issued(ticker,token,msg.sender,units);
    }
}
