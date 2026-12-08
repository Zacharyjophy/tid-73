// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IExecutionEvidence} from "./Syndrel.sol";

interface IAutomataDcapV2 {
    function verifyAndAttestOnChainV2(bytes calldata quote)
        external payable returns (bool, bytes memory, bytes memory);
}

/// Accepts per-job receipts from ONE pinned TDX configuration. The measured
/// guest must enforce GPU execution and control access to TDX REPORTDATA.
contract AutomataTdxGate is IExecutionEvidence {
    IAutomataDcapV2 public immutable dcap;
    bytes32 public immutable measuredConfiguration;
    mapping(bytes32 receipt => uint64 expiry) public validUntil;
    event Registered(address indexed asset, bytes32 indexed leaf, uint64 expiry);

    constructor(IAutomataDcapV2 verifier, bytes32 configuration) {
        require(address(verifier).code.length > 0 && configuration != 0);
        dcap = verifier;
        measuredConfiguration = configuration;
    }

    function receiptFor(address asset, bytes32 leaf, uint64 expiry) public view returns (bytes32) {
        return sha256(abi.encode("TID73/TDX-GPU/1", block.chainid, address(this), asset, leaf, expiry));
    }

    function register(address asset, bytes32 leaf, uint64 expiry, bytes calldata quote) external payable {
        require(asset.code.length > 0 && expiry > block.timestamp && expiry <= block.timestamp + 15 minutes);
        bytes32 receipt = receiptFor(asset, leaf, expiry);
        require(validUntil[receipt] == 0);
        (bool verified, bytes memory journal, bytes memory body) =
            dcap.verifyAndAttestOnChainV2{value: msg.value}(quote);
        require(verified && matchesPolicy(journal, body, receipt), "TDX policy");
        validUntil[receipt] = expiry;
        emit Registered(asset, leaf, expiry);
    }

    function accepted(bytes32 leaf, bytes calldata evidence) external view returns (bool) {
        if (evidence.length != 32) return false;
        uint64 expiry = abi.decode(evidence, (uint64));
        return expiry > block.timestamp && validUntil[receiptFor(msg.sender, leaf, expiry)] == expiry;
    }

    function matchesPolicy(bytes memory journal, bytes memory body, bytes32 receipt) private view returns (bool) {
        // Automata OutputV2Codec 2.1: V4 quote, TD10 body, TCB OK and no advisory IDs.
        if (journal.length != 317 || body.length != 584) return false;
        bytes10 header;
        bytes32 bodyHash;
        bytes32 configuration;
        bytes32 report;
        bytes32 padding;
        assembly ("memory-safe") {
            header := mload(add(journal, 32))
            bodyHash := mload(add(journal, 317))
            // All 520 bytes preceding REPORTDATA, including attributes, MRTD and RTMRs.
            configuration := keccak256(add(body, 32), 520)
            report := mload(add(body, 552))
            padding := mload(add(body, 584))
        }
        return header == hex"00020001060004000200" && bodyHash == keccak256(body)
            && configuration == measuredConfiguration && report == receipt && padding == 0;
    }
}
