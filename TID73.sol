// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./Syndrel.sol";

contract TIDAsset is Syndrel {
    string public symbol;
    uint8 public constant decimals=0;
    uint64 public immutable unitsPerLot;
    uint128 public immutable mintPrice;
    address public immutable issuer;

    event MintPayment(address indexed payer,uint256 total,uint256 protocolShare);
    function collectMintPrice() internal override {
        require(msg.value==mintPrice);
        if(msg.value==0)return;
        uint256 fee=msg.value/20;
        credit[treasury]+=fee;credit[issuer]+=msg.value-fee;
        emit MintPayment(msg.sender,msg.value,fee);
    }
    uint256 public totalSupply;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;
    event Transfer(address indexed from,address indexed to,uint256 amount);
    event Approval(address indexed holder,address indexed spender,uint256 amount);
    event Redeemed(uint32 indexed slot,address indexed recipient,uint64 units);

    constructor(string memory ticker,uint64 reward,uint64 base,uint64 step,IExecutionEvidence v,uint128 price,address publisher,address fund)
        Syndrel(base,step,v,fund) { symbol=ticker;unitsPerLot=reward;mintPrice=price;issuer=publisher; }
    function name() external view returns(string memory){return symbol;}
    function maxSupply() external view returns(uint256){return uint256(CAP)*unitsPerLot;}
    function redeemMessage(uint32 slot,address to) public view returns(bytes32){
        return sha256(abi.encodePacked("TID73/REDEEM/1",block.chainid,address(this),slot,sequence[slot],owner[slot],to,unitsPerLot));
    }
    function redeem(uint32 slot,address to,bytes calldata proof) external {
        require(to!=address(0) && owner[slot]!=bytes32(uint256(1)));
        verifyOwner(owner[slot],redeemMessage(slot,to),proof);
        owner[slot]=bytes32(uint256(1)); // Spent lot, permanently occupied.
        delete offers[slot];sequence[slot]++;
        uint64 units=unitsPerLot;
        totalSupply+=units;balanceOf[to]+=units;
        emit Redeemed(slot,to,units);emit Transfer(address(0),to,units);
    }
    struct Sale { address seller; uint128 amount; uint128 price; }
    uint256 public saleCount;
    mapping(uint256=>Sale) public sales;
    event Posted(uint256 indexed id,address indexed seller,uint128 amount,uint128 price);
    event Closed(uint256 indexed id,address indexed buyer);
    function post(uint128 amount,uint128 price) public returns(uint256 id) {
        require(amount>0 && price>0);
        move(msg.sender,address(this),amount);
        id=++saleCount;
        sales[id]=Sale(msg.sender,amount,price);
        emit Posted(id,msg.sender,amount,price);
    }
    function postGroups(uint128 amount,uint128 price,uint8 groups) external {
        require(groups>0 && groups<=100);
        for(uint256 i;i<groups;i++) post(amount,price);
    }
    function sweep(uint256[] calldata ids) external payable {
        require(ids.length>0 && ids.length<=100);
        uint256 total;
        for(uint256 i;i<ids.length;i++) {
            total+=buyerTotal(sales[ids[i]].price);
            settle(ids[i]);
        }
        require(msg.value==total);
    }
    function cancelSale(uint256 id) external {
        Sale memory offer=sales[id];require(offer.seller==msg.sender);
        delete sales[id];move(address(this),msg.sender,offer.amount);
        emit Closed(id,address(0));
    }
    function fill(uint256 id) external payable {
        require(msg.value==buyerTotal(sales[id].price));
        settle(id);
    }
    function settle(uint256 id) private {
        Sale memory offer=sales[id];
        require(offer.seller!=address(0));
        delete sales[id];creditSale(offer.seller,offer.price);
        move(address(this),msg.sender,offer.amount);
        emit Closed(id,msg.sender);
    }
    function transfer(address to,uint256 n) external returns(bool){move(msg.sender,to,n);return true;}
    function approve(address spender,uint256 n) external returns(bool){
        allowance[msg.sender][spender]=n;emit Approval(msg.sender,spender,n);return true;
    }
    function transferFrom(address from,address to,uint256 n) external returns(bool){
        allowance[from][msg.sender]-=n;move(from,to,n);return true;
    }
    function move(address from,address to,uint256 n) private {
        require(to!=address(0));balanceOf[from]-=n;balanceOf[to]+=n;emit Transfer(from,to,n);
    }
}
contract TID73 {
    mapping(string=>address) public asset;
    address public immutable treasury;
    uint64 public immutable base;
    uint64 public immutable step;
    IExecutionEvidence public immutable gate;
    event Issued(string ticker,address indexed token,address indexed issuer,uint64 unitsPerLot);
    constructor(uint64 b,uint64 s,IExecutionEvidence g,address fund){require(fund!=address(0));treasury=fund;base=b;step=s;gate=g;issue("TIDE",1000);}
    function issue(string memory ticker,uint64 reward) public returns(address token){
        return issuePaid(ticker,reward,0);
    }
    function issuePaid(string memory ticker,uint64 reward,uint128 mintPrice) public returns(address token){
        bytes memory t=bytes(ticker);
        require(t.length>=3 && t.length<=8 && reward>0 && asset[ticker]==address(0));
        for(uint i=0;i<t.length;i++) require(t[i]>=0x41 && t[i]<=0x5a);
        token=address(new TIDAsset(ticker,reward,base,step,gate,mintPrice,msg.sender,treasury));
        asset[ticker]=token;emit Issued(ticker,token,msg.sender,reward);
    }
}
