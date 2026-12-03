// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title DormChainAudit
 * @notice Kontrak buku besar audit pintu pintar NFC bersifat append-only (tanpa fungsi edit/hapus).
 *         Menyimpan hash SHA-256 UID kartu (bukan UID mentah) demi privasi penghuni, serta mendukung
 *         sinkronisasi susulan batch luring (store-and-forward) dari gateway ESP32.
 */
contract DormChainAudit {
    enum SyncMode {
        REALTIME,
        OFFLINE_SYNC
    }

    enum Direction {
        IN,
        OUT
    }

    struct AccessRecord {
        uint256 id;
        string doorId;
        bytes32 cardUidHash;
        string actorName;
        Direction direction;
        uint256 deviceTimestamp;
        uint256 blockTimestamp;
        SyncMode syncMode;
        address recordedBy;
    }

    uint256 public constant MAX_BATCH_SIZE = 50;
    uint256 public constant MAX_PAGE_SIZE = 200;

    address public owner;
    mapping(address => bool) public isGateway;

    AccessRecord[] private _records;
    mapping(bytes32 => bool) private _activeCredentials;

    // ----------------------------------------------------------------- Errors
    error NotOwner();
    error NotAuthorized();
    error ZeroAddress();
    error EmptyDoorId();
    error InvalidCardHash();
    error EmptyActorName();
    error EmptyRole();
    error InvalidDeviceTimestamp();
    error EmptyBatch();
    error BatchTooLarge(uint256 size, uint256 max);
    error ArrayLengthMismatch();
    error RecordOutOfBounds(uint256 id, uint256 total);

    // ----------------------------------------------------------------- Events
    event AccessRecorded(
        uint256 indexed id,
        string doorId,
        bytes32 indexed cardUidHash,
        string actorName,
        Direction direction,
        uint256 deviceTimestamp,
        uint256 blockTimestamp,
        SyncMode syncMode,
        address indexed recordedBy
    );

    event OfflineBatchSynced(
        uint256 indexed firstId,
        uint256 indexed lastId,
        uint256 count,
        address indexed recordedBy
    );

    event CredentialRegistered(
        string doorId,
        bytes32 indexed cardUidHash,
        string role,
        uint256 timestamp,
        address indexed recordedBy
    );

    event CredentialRevoked(
        string doorId,
        bytes32 indexed cardUidHash,
        uint256 timestamp,
        address indexed recordedBy
    );

    event GatewayUpdated(address indexed gateway, bool allowed);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // -------------------------------------------------------------- Modifiers
    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAuthorized() {
        if (msg.sender != owner && !isGateway[msg.sender]) revert NotAuthorized();
        _;
    }

    constructor() {
        owner = msg.sender;
        isGateway[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit GatewayUpdated(msg.sender, true);
    }

    // --------------------------------------------------------- Administration
    function setGateway(address gateway, bool allowed) external onlyOwner {
        if (gateway == address(0)) revert ZeroAddress();
        isGateway[gateway] = allowed;
        emit GatewayUpdated(gateway, allowed);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address previous = owner;
        owner = newOwner;
        isGateway[newOwner] = true;
        emit OwnershipTransferred(previous, newOwner);
    }

    // ---------------------------------------------------------- Access Ledger
    /**
     * @notice Mencatat satu kejadian akses pintu secara langsung.
     */
    function recordAccess(
        string calldata doorId,
        bytes32 cardUidHash,
        string calldata actorName,
        Direction direction,
        uint256 deviceTimestamp,
        SyncMode syncMode
    ) external onlyAuthorized returns (uint256 id) {
        id = _appendRecord(doorId, cardUidHash, actorName, direction, deviceTimestamp, syncMode);
    }

    /**
     * @notice Mencatat kumpulan log store-and-forward dari antrean luring ESP32 dalam satu transaksi.
     *         Setiap entri otomatis diberi label `SyncMode.OFFLINE_SYNC` dengan `deviceTimestamp` asli.
     */
    function recordOfflineBatch(
        string[] calldata doorIds,
        bytes32[] calldata cardUidHashes,
        string[] calldata actorNames,
        Direction[] calldata directions,
        uint256[] calldata deviceTimestamps
    ) external onlyAuthorized returns (uint256 firstId, uint256 lastId) {
        uint256 count = doorIds.length;
        if (count == 0) revert EmptyBatch();
        if (count > MAX_BATCH_SIZE) revert BatchTooLarge(count, MAX_BATCH_SIZE);
        if (
            cardUidHashes.length != count ||
            actorNames.length != count ||
            directions.length != count ||
            deviceTimestamps.length != count
        ) {
            revert ArrayLengthMismatch();
        }

        firstId = _records.length;
        for (uint256 i = 0; i < count; ) {
            lastId = _appendRecord(
                doorIds[i],
                cardUidHashes[i],
                actorNames[i],
                directions[i],
                deviceTimestamps[i],
                SyncMode.OFFLINE_SYNC
            );
            unchecked {
                ++i;
            }
        }

        emit OfflineBatchSynced(firstId, lastId, count, msg.sender);
    }

    // ------------------------------------------------------------ Credentials
    /**
     * @notice Mencatat jejak pendaftaran hash SHA-256 kartu NFC di blockchain.
     */
    function registerCredentialHash(
        string calldata doorId,
        bytes32 cardUidHash,
        string calldata role
    ) external onlyAuthorized {
        if (bytes(doorId).length == 0) revert EmptyDoorId();
        if (cardUidHash == bytes32(0)) revert InvalidCardHash();
        if (bytes(role).length == 0) revert EmptyRole();

        _activeCredentials[_credentialKey(doorId, cardUidHash)] = true;
        emit CredentialRegistered(doorId, cardUidHash, role, block.timestamp, msg.sender);
    }

    /**
     * @notice Mencatat jejak pencabutan hash SHA-256 kartu NFC di blockchain.
     */
    function revokeCredentialHash(
        string calldata doorId,
        bytes32 cardUidHash
    ) external onlyAuthorized {
        if (bytes(doorId).length == 0) revert EmptyDoorId();
        if (cardUidHash == bytes32(0)) revert InvalidCardHash();

        _activeCredentials[_credentialKey(doorId, cardUidHash)] = false;
        emit CredentialRevoked(doorId, cardUidHash, block.timestamp, msg.sender);
    }

    function isCredentialActive(
        string calldata doorId,
        bytes32 cardUidHash
    ) external view returns (bool) {
        return _activeCredentials[_credentialKey(doorId, cardUidHash)];
    }

    // ------------------------------------------------------------------ Views
    function getRecordsCount() external view returns (uint256) {
        return _records.length;
    }

    function getRecord(uint256 id) external view returns (AccessRecord memory) {
        uint256 total = _records.length;
        if (id >= total) revert RecordOutOfBounds(id, total);
        return _records[id];
    }

    /**
     * @notice Membaca riwayat akses secara terpaginasi (aman terhadap batas panjang array).
     */
    function getRecords(
        uint256 offset,
        uint256 limit
    ) external view returns (AccessRecord[] memory page) {
        uint256 total = _records.length;
        if (limit == 0 || offset >= total) {
            return new AccessRecord[](0);
        }

        uint256 cappedLimit = limit > MAX_PAGE_SIZE ? MAX_PAGE_SIZE : limit;
        uint256 end = offset + cappedLimit;
        if (end > total) {
            end = total;
        }

        uint256 size = end - offset;
        page = new AccessRecord[](size);
        for (uint256 i = 0; i < size; ) {
            page[i] = _records[offset + i];
            unchecked {
                ++i;
            }
        }
    }

    // --------------------------------------------------------------- Internal
    function _appendRecord(
        string calldata doorId,
        bytes32 cardUidHash,
        string calldata actorName,
        Direction direction,
        uint256 deviceTimestamp,
        SyncMode syncMode
    ) private returns (uint256 id) {
        if (bytes(doorId).length == 0) revert EmptyDoorId();
        if (cardUidHash == bytes32(0)) revert InvalidCardHash();
        if (bytes(actorName).length == 0) revert EmptyActorName();
        if (deviceTimestamp == 0) revert InvalidDeviceTimestamp();

        id = _records.length;
        uint256 currentBlockTime = block.timestamp;

        _records.push(
            AccessRecord({
                id: id,
                doorId: doorId,
                cardUidHash: cardUidHash,
                actorName: actorName,
                direction: direction,
                deviceTimestamp: deviceTimestamp,
                blockTimestamp: currentBlockTime,
                syncMode: syncMode,
                recordedBy: msg.sender
            })
        );

        emit AccessRecorded(
            id,
            doorId,
            cardUidHash,
            actorName,
            direction,
            deviceTimestamp,
            currentBlockTime,
            syncMode,
            msg.sender
        );
    }

    function _credentialKey(
        string calldata doorId,
        bytes32 cardUidHash
    ) private pure returns (bytes32) {
        return keccak256(abi.encode(doorId, cardUidHash));
    }
}
