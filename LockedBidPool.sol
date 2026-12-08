// SPDX-License-Identifier: GPL-2.0-or-later
pragma solidity 0.8.30;

import "./TickMath.sol";

interface IWrappedETH {
    function deposit() external payable;
    function approve(address,uint256) external returns(bool);
}
interface IFeed {
    function latestRoundData() external view returns(uint80,int256,uint256,uint256,uint80);
}
interface IV3Pool {
    function slot0() external view returns(uint160,int24,uint16,uint16,uint16,uint8,bool);
}
interface IPositions {
    struct MintParams {
        address token0;address token1;uint24 fee;int24 tickLower;int24 tickUpper;
        uint256 amount0Desired;uint256 amount1Desired;uint256 amount0Min;uint256 amount1Min;
        address recipient;uint256 deadline;
    }
    function createAndInitializePoolIfNecessary(address,address,uint24,uint160) external payable returns(address);
    function mint(MintParams calldata) external payable returns(uint256,uint128,uint256,uint256);
}

// Holds the LP NFTs permanently. No administration, NFT approvals, arbitrary calls or withdrawals.
contract LockedBidPool {
    IWrappedETH public constant weth=IWrappedETH(0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2);
    IPositions public constant positions=IPositions(0xC36442b4a4522E871399CD717aBDD847Ab11FE88);
    IFeed private constant feed=IFeed(0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419);
    address public constant TIDE=0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f;
    mapping(address=>uint256) public remainder;
    bool private adding;
    event LiquidityLocked(address indexed token,address indexed pair,uint256 indexed position,uint256 added,uint256 dust);

    constructor(){require(weth.approve(address(positions),type(uint256).max));}

    function addBid(address token,uint64 units) external payable {
        require(!adding && msg.value>0 && (token==TIDE || token==msg.sender));
        adding=true;
        bool wethFirst=address(weth)<token;
        uint160 referencePrice=openingPrice(token,units,wethFirst);
        address pair=positions.createAndInitializePoolIfNecessary(wethFirst?address(weth):token,wethFirst?token:address(weth),3000,referencePrice);
        (uint160 spot,,,,,,)=IV3Pool(pair).slot0();
        // Never bid above the reference. Stay entirely on the WETH side of the current tick.
        int24 spotTick=TickMath.getTickAtSqrtRatio(spot);
        int24 referenceTick=TickMath.getTickAtSqrtRatio(referencePrice);
        int24 edge=wethFirst?(spotTick>referenceTick?spotTick:referenceTick):(spotTick<referenceTick?spotTick:referenceTick);
        int24 floor=edge/60*60;
        if(edge<0 && edge%60!=0)floor-=60;
        uint256 value=msg.value+remainder[token];
        weth.deposit{value:msg.value}();
        IPositions.MintParams memory p;
        (p.token0,p.token1)=wethFirst?(address(weth),token):(token,address(weth));
        p.fee=3000;p.tickLower=wethFirst?floor+60:int24(-887220);p.tickUpper=wethFirst?int24(887220):floor;
        p.recipient=address(this);p.deadline=block.timestamp;
        if(wethFirst){p.amount0Desired=value;p.amount0Min=value-value/10000;}
        else{p.amount1Desired=value;p.amount1Min=value-value/10000;}
        (uint256 position,,uint256 x,uint256 y)=positions.mint(p);
        remainder[token]=value-x-y;
        emit LiquidityLocked(token,pair,position,x+y,remainder[token]);
        adding=false;
    }

    function openingPrice(address token,uint64 units,bool wethFirst) private view returns(uint160){
        uint256 num;uint256 den;
        if(token==TIDE){
            // 0.006 ETH per 1,000 TIDE, based on completed trades on the original market.
            num=6e12;den=1;
        }else{
            (,int256 usd,,uint256 updated,)=feed.latestRoundData();
            require(usd>0 && updated<=block.timestamp && block.timestamp-updated<=2 hours && units>0);
            // Chainlink ETH/USD uses 8 decimals; TID assets have 0 decimals. One lot = USD 1.
            num=1e26;den=uint256(usd)*units;
        }
        if(wethFirst)(num,den)=(den,num);
        // Compute in Q128.64 before converting sqrt to Q64.96.
        uint256 value=(num<<128)/den;
        uint256 x=value;uint256 y=(x+1)/2;
        while(y<x){x=y;y=(x+value/x)/2;}
        require(x>0 && x<2**128);
        return uint160(x<<32);
    }
}
