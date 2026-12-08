// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "./TID73.sol";

contract TID73Launchpad {
    uint256 public constant launchFee = 0.01 ether;
    address payable public constant treasury = payable(0x4f0495c1424798f4697c332A766A2Ae91659498a);
    mapping(string => address) public asset;
    event Issued(string ticker, address indexed token, address indexed issuer, uint64 unitsPerLot);

    constructor() {
        asset["TIDE"] = 0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f;
    }

    function issuePaid(string calldata ticker, uint64 reward, uint128 mintPrice) external payable returns (address token) {
        require(msg.value == launchFee, "Launch fee must be 0.01 ETH");
        bytes memory name = bytes(ticker);
        require(name.length >= 3 && name.length <= 8 && reward > 0, "Invalid asset parameters");
        require(asset[ticker] == address(0), "Ticker already issued");
        for (uint256 i; i < name.length; ++i) require(name[i] >= 0x41 && name[i] <= 0x5a, "Uppercase letters only");

        token = address(new TIDAsset(ticker, reward, 2**36, 2**28, mintPrice, msg.sender, treasury));
        asset[ticker] = token;
        (bool paid,) = treasury.call{value: msg.value}("");
        require(paid, "Treasury payment failed");
        emit Issued(ticker, token, msg.sender, reward);
    }
}
