// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./TID73.sol";

interface IMiningAdmission {
    function admissionSeed(address asset, address miner) external view returns (bytes32);
}

interface IEthUsdFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

contract LimitedAsset is TIDAsset {
    uint8 public constant CLAIM_LIMIT = 2;
    struct Usage { uint64 window; uint8 claims; }
    mapping(address => Usage) public usage;
    IMiningAdmission public immutable admission;
    error AdmissionRequired();
    error ClaimLimitReached(uint256 nextWindowAt);

    constructor(string memory ticker, uint64 reward, uint128 price, address publisher, TID73 previous)
        TIDAsset(ticker, reward, previous.base(), previous.step(), price, publisher, previous.treasury()) {
        admission = IMiningAdmission(msg.sender);
    }

    function challenge(uint32 slot, bytes32 root) public view override returns (bytes32) {
        bytes32 seed = admission.admissionSeed(address(this), msg.sender);
        if (seed == bytes32(0)) revert AdmissionRequired();
        return sha256(abi.encode(super.challenge(slot, root), seed));
    }

    function collectMintPrice() internal override {
        uint64 window = uint64((block.timestamp - start) / 15 minutes);
        Usage storage entry = usage[msg.sender];
        if (entry.window != window) {
            entry.window = window;
            entry.claims = 0;
        }
        if (entry.claims >= CLAIM_LIMIT) {
            revert ClaimLimitReached(uint256(start) + (uint256(window) + 1) * 15 minutes);
        }
        entry.claims++;
        super.collectMintPrice();
    }
}

contract LimitedLaunch {
    IEthUsdFeed public constant ETH_USD = IEthUsdFeed(0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419);
    uint256 public constant MAX_PRICE_AGE = 1 hours + 5 minutes;
    mapping(address => bool) public issuedHere;
    mapping(address => mapping(address => bytes32)) public admissionSeed;
    event Activated(address indexed asset, address indexed miner, uint256 feeWei, uint80 priceRound);
    error PriceUnavailable();

    TID73 public immutable prior;
    address public immutable treasury;
    mapping(string => address) public asset;
    event Issued(string ticker,address indexed token,address indexed issuer,uint64 unitsPerLot);

    constructor(address previousRegistry) {
        TID73 previous = TID73(previousRegistry);
        require(previous.asset("TIDE") != address(0));
        prior = previous;
        treasury = previous.treasury();
    }
    function activationQuote() public view returns (uint256 feeWei, uint80 round) {
        (uint80 id, int256 price,, uint256 updated, uint80 answered) = ETH_USD.latestRoundData();
        if (ETH_USD.decimals() != 8 || id == 0 || answered < id || price <= 0 ||
            updated == 0 || updated > block.timestamp || block.timestamp - updated > MAX_PRICE_AGE) {
            revert PriceUnavailable();
        }
        // One USD at eight feed decimals, rounded up to the next wei.
        return ((1e26 - 1) / uint256(price) + 1, id);
    }

    function activate(address token) external payable {
        require(issuedHere[token] && admissionSeed[token][msg.sender] == 0, "Invalid activation");
        (uint256 fee, uint80 round) = activationQuote();
        require(msg.value >= fee, "ETH below quote");
        admissionSeed[token][msg.sender] = keccak256(abi.encode(
            block.chainid, address(this), token, msg.sender, blockhash(block.number - 1), block.prevrandao
        ));
        (bool paid,) = treasury.call{value:fee}("");
        require(paid, "Fee transfer failed");
        if (msg.value > fee) {
            (bool refunded,) = msg.sender.call{value:msg.value - fee}("");
            require(refunded, "Refund failed");
        }
        emit Activated(token, msg.sender, fee, round);
    }

    function issue(string memory ticker, uint64 reward) external returns (address) {
        return issuePaid(ticker, reward, 0);
    }
    function issuePaid(string memory ticker, uint64 reward, uint128 price) public returns (address token) {
        bytes memory name = bytes(ticker);
        require(name.length >= 3 && name.length <= 8 && reward > 0);
        for (uint256 i; i < name.length; i++) require(name[i] >= 0x41 && name[i] <= 0x5a);
        require(asset[ticker] == address(0) && prior.asset(ticker) == address(0));
        token = address(new LimitedAsset(ticker, reward, price, msg.sender, prior));
        asset[ticker] = token;
        issuedHere[token] = true;
        emit Issued(ticker, token, msg.sender, reward);
    }
}
