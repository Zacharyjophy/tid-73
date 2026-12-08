// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IExecutionEvidence} from "./Syndrel.sol";

interface IAutomataDcap {
    function verifyAndAttestOnChain(bytes calldata quote)
        external payable returns (bool, bytes memory);
}

/// Accepts per-job receipts from ONE pinned TDX configuration. The measured
/// guest must enforce GPU execution and control access to TDX REPORTDATA.
contract AutomataTdxGate is IExecutionEvidence {
    IAutomataDcap public immutable dcap;
    bytes32 public immutable measuredConfiguration;
    mapping(bytes32 receipt => uint64 expiry) public validUntil;
    event Registered(address indexed asset, bytes32 indexed leaf, uint64 expiry);

    constructor(IAutomataDcap verifier, bytes32 configuration) {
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
        (bool verified, bytes memory output) =
            dcap.verifyAndAttestOnChain{value: msg.value}(quote);
        require(verified && matchesPolicy(output, receipt), "TDX policy");
        validUntil[receipt] = expiry;
        emit Registered(asset, leaf, expiry);
    }

    function accepted(bytes32 leaf, bytes calldata evidence) external view returns (bool) {
        if (evidence.length != 32) return false;
        uint64 expiry = abi.decode(evidence, (uint64));
        return expiry > block.timestamp && validUntil[receiptFor(msg.sender, leaf, expiry)] == expiry;
    }

    function matchesPolicy(bytes memory output, bytes32 receipt) private view returns (bool) {
        // Legacy serializeOutput: version(2), body type(2), status(1), FMSPC(6),
        // TD10 body(584), optional advisories. Require OK and no advisories.
        if (output.length != 595) return false;
        bytes5 header;
        bytes8 attributes;
        bytes32 configuration;
        bytes32 report;
        bytes32 padding;
        assembly ("memory-safe") {
            header := mload(add(output, 32))
            let body := add(output, 43)
            attributes := mload(add(body, 120))
            configuration := keccak256(body, 520)
            report := mload(add(body, 520))
            padding := mload(add(body, 552))
        }
        // Match Automata's TD10 production attribute checks (little-endian bytes).
        return header == hex"0004000200"
            && (attributes & hex"ffffff3fffffff7f") == hex"0000001000000000"
            && configuration == measuredConfiguration && report == receipt && padding == 0;
    }
}
