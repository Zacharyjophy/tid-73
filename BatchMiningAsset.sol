// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "./TID73.sol";

interface ILockedBidPool {
    function addBid(address token, uint64 unitsPerLot) external payable;
}

interface IOfficialGasReserve {
    function fundGas() external payable;
    function reimburse(uint256 amount) external;
}

contract BatchMiningAsset is TIDAsset {
    uint256 public constant CLAIM_FEE = 0.00073 ether;
    uint256 public constant NATIVE_SHARE = 0.000584 ether;
    uint256 public constant TIDE_SHARE = 0.0001314 ether;
    uint256 public constant OFFICIAL_SHARE = 0.0000146 ether;
    address public constant TIDE = 0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f;
    uint16 private immutable interval;
    ILockedBidPool public immutable pool;
    uint32 public claims;
    IOfficialGasReserve public immutable gasBank;
    bool private settling;

    event BatchSettled(uint32 indexed claims, uint256 tideETH, uint256 nativeETH, uint256 gasCredit);


    constructor(string memory ticker,uint64 reward,uint16 secondsPerUnlock,address publisher,
                address fund,ILockedBidPool lockedPool)
        TIDAsset(ticker,reward,2**36,2**28,uint128(CLAIM_FEE),publisher,fund) {
        require(secondsPerUnlock==300 || secondsPerUnlock==900);
        require(address(lockedPool).code.length!=0 && reward!=0);
        gasBank=IOfficialGasReserve(msg.sender);
        interval=secondsPerUnlock;
        pool=lockedPool;
    }

    function unlockInterval() public view override returns(uint256){ return interval; }

    receive() external payable {require(msg.sender==address(gasBank));}

    function collectMintPrice() internal view override {
        require(!settling && msg.value==CLAIM_FEE,"Incorrect claim fee or settlement pending");
    }

    function payOrCredit(address to,uint256 amount) private {
        if(amount==0)return;
        (bool sent,)=payable(to).call{value:amount,gas:10000}("");
        if(!sent)credit[to]+=amount;
    }

    function afterClaim() internal override {
        gasBank.fundGas{value:OFFICIAL_SHARE}();
        uint32 count=++claims;
        if(count%PER_TIDE!=0)return;
        settling=true;
        uint256 initialGas=gasleft();
        uint256 tideAmount=TIDE_SHARE*PER_TIDE;
        pool.addBid{value:tideAmount}(TIDE,1000);
        uint256 nativeAmount;
        if(count==CAP){
            nativeAmount=NATIVE_SHARE*CAP;
            pool.addBid{value:nativeAmount}(address(this),unitsPerLot);
        }
        // Credit the submitter for measured settlement gas; an excessive tip cannot drain the reserve.
        uint256 price=block.basefee+1 gwei;
        if(tx.gasprice<price)price=tx.gasprice;
        uint256 reimbursement=(initialGas-gasleft())*price;
        gasBank.reimburse(reimbursement);
        payOrCredit(msg.sender,reimbursement);
        emit BatchSettled(count,tideAmount,nativeAmount,reimbursement);
        settling=false;
    }
}
