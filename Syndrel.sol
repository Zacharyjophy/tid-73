// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IExecutionEvidence {
    function accepted(bytes32 leaf, bytes calldata evidence) external view returns (bool);
}

contract Syndrel {
    uint16 public constant MARKET_FEE_BPS = 200;
    address public immutable treasury;
    event MarketPayment(address indexed seller,address indexed treasury,uint256 gross,uint256 fee);
    function marketFee(uint128 price) public pure returns(uint256) {
        return uint256(price)*MARKET_FEE_BPS/10000;
    }
    function buyerTotal(uint128 price) public pure returns(uint256) {
        return uint256(price)+marketFee(price);
    }
    function creditSale(address seller,uint128 gross) internal {
        uint256 fee=marketFee(gross);
        credit[seller]+=gross-fee;
        credit[treasury]+=2*fee;
        emit MarketPayment(seller,treasury,gross,2*fee);
    }
    uint32 public constant CAP = 9344;
    uint32 public constant PER_TIDE = 128;
    uint64 public immutable start;
    uint64 public immutable baseWork;
    uint64 public immutable slope;
    IExecutionEvidence public immutable gate;
    mapping(uint32 => bytes32) public anchor;
    mapping(uint32 => bytes32) public owner;
    mapping(uint32 => mapping(bytes32 => bool)) public usedRoot;
    mapping(uint32 => uint64) public sequence;
    mapping(address => uint256) public credit;
    struct Order { address payable payout; uint128 price; uint64 expiry; }
    mapping(uint32 => Order) public offers;
    event Open(uint32 indexed tide, bytes32 seed);
    event Found(uint32 indexed slot, bytes32 root, uint64[4] nonces, bytes32 leaf);
    event Offer(uint32 indexed slot,uint64 seq,uint128 price,address payout,uint64 expiry);
    event Trade(uint32 indexed slot,uint64 seq,bytes32 buyer,uint128 price);

    constructor(uint64 base,uint64 increment,IExecutionEvidence verifier,address fund){
        require(fund!=address(0));treasury=fund;
        require(base>1 && increment>0 && uint256(base)+uint256(increment)*(CAP-1)<2**56);
        if(block.chainid!=31337) require(address(verifier).code.length>0 && base==2**40 && increment==2**32);
        baseWork=base; slope=increment; gate=verifier; start=uint64(block.timestamp);
    }
    function open(uint32 tide) external {
        require(tide<73 && block.timestamp>=uint256(start)+uint256(tide)*15 minutes);
        if(anchor[tide]!=0) return;
        bytes32 seed=blockhash(block.number-1);
        require(seed!=0);
        anchor[tide]=seed;
        emit Open(tide,seed);
    }
    function work(uint32 slot) public view returns(uint256){
        require(slot<CAP);
        return uint256(baseWork)+uint256(slot)*slope;
    }
    function challenge(uint32 slot,bytes32 root) public view returns(bytes32){
        bytes32 seed=anchor[slot/PER_TIDE];
        require(slot<CAP && seed!=0 && root!=0);
        return sha256(abi.encodePacked("SYNDREL/3",block.chainid,address(this),seed,slot,root,msg.sender));
    }
    function collectMintPrice() internal virtual { require(msg.value==0); }
    function claim(uint32 slot,bytes32 root,uint64[4] calldata nonces,bytes calldata evidence) external payable {
        collectMintPrice();
        require(owner[slot]==0 && !usedRoot[slot][root]);
        bytes32 c=challenge(slot,root);
        bytes32 leaf;
        uint256 threshold=(uint256(1)<<64)/work(slot);
        for(uint8 stage=0;stage<4;stage++){
            leaf=sha256(abi.encodePacked(bytes8(c),nonces[stage],uint32(16384+slot),bytes2(0x8282),c));
            require(uint256(uint64(bytes8(leaf)))<threshold,"difficulty");
            c=leaf;
        }
        if(address(gate)!=address(0)) require(evidence.length!=0 && gate.accepted(leaf,evidence),"hardware");
        usedRoot[slot][root]=true; owner[slot]=root;
        emit Found(slot,root,nonces,leaf);
    }
    function orderMessage(uint32 slot, bytes32 next, Order calldata o) public view returns(bytes32){
        return sha256(abi.encodePacked("SYNDREL/ORDER/1",block.chainid,address(this),slot,sequence[slot],owner[slot],next,o.payout,o.price,o.expiry));
    }
    // Lamport one-time verification. Each pair contains one opening and one public hash.
    function order(uint32 slot, bytes32 next, Order calldata o, bytes calldata proof) external {
        require(owner[slot]!=0 && next!=0 && !usedRoot[slot][next] && proof.length==16384);
        require(o.price==0 || (o.payout!=address(0) && o.expiry>block.timestamp));
        verifyOwner(owner[slot],orderMessage(slot,next,o),proof);
        owner[slot]=next; usedRoot[slot][next]=true; sequence[slot]++;
        offers[slot]=o;
        emit Offer(slot,sequence[slot],o.price,o.payout,o.expiry);
    }
    function verifyOwner(bytes32 root,bytes32 digest,bytes calldata proof) internal pure {
        require(root!=0 && proof.length==16384);
        uint256 message=uint256(digest);
        bytes memory pub=new bytes(16384);
        for(uint256 i=0;i<256;i++){
            bytes32 opening=bytes32(proof[i*64:i*64+32]);
            bytes32 other=bytes32(proof[i*64+32:i*64+64]);
            bytes32 revealed=sha256(abi.encodePacked(opening));
            uint256 bit=(message>>(255-i)) & 1;
            assembly ("memory-safe") {
                let pos:=add(add(pub,32),mul(i,64))
                mstore(add(pos,mul(32,bit)),revealed)
                mstore(add(pos,mul(32,sub(1,bit))),other)
            }
        }
        require(sha256(pub)==root,"ownership");
    }
    function buy(uint32 slot,uint64 expected,bytes32 buyer) external payable {
        Order memory o=offers[slot];
        require(sequence[slot]==expected && o.price>0 && msg.value==buyerTotal(o.price) && block.timestamp<o.expiry);
        require(buyer!=0 && !usedRoot[slot][buyer]);
        delete offers[slot]; usedRoot[slot][buyer]=true; owner[slot]=buyer; sequence[slot]++;
        creditSale(o.payout,o.price);
        emit Trade(slot,sequence[slot],buyer,o.price);
    }
    function withdraw() external {
        uint256 value=credit[msg.sender];require(value>0);credit[msg.sender]=0;
        (bool ok,)=msg.sender.call{value:value}("");require(ok);
    }
}


