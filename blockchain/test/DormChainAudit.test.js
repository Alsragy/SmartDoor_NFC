const { expect } = require("chai");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const crypto = require("crypto");
const { ethers } = require("hardhat");

const sha256Bytes32 = (rawUid) =>
  `0x${crypto.createHash("sha256").update(rawUid).digest("hex")}`;

const DIRECTION = { IN: 0n, OUT: 1n };
const SYNC_MODE = { REALTIME: 0n, OFFLINE_SYNC: 1n };

describe("DormChainAudit", function () {
  async function deployAuditFixture() {
    const [owner, gateway, intruder] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("DormChainAudit");
    const audit = await factory.deploy();
    await audit.waitForDeployment();
    return { audit, owner, gateway, intruder };
  }

  it("1. mencatat akses REALTIME, menyimpan data identik, dan memicu event AccessRecorded", async function () {
    const { audit, owner } = await deployAuditFixture();
    const cardHash = sha256Bytes32("04:A2:8F:9C");
    const deviceTimestamp = 1733112000000n;

    await expect(
      audit.recordAccess(
        "101",
        cardHash,
        "Budi Santoso",
        DIRECTION.IN,
        deviceTimestamp,
        SYNC_MODE.REALTIME
      )
    )
      .to.emit(audit, "AccessRecorded")
      .withArgs(
        0n,
        "101",
        cardHash,
        "Budi Santoso",
        DIRECTION.IN,
        deviceTimestamp,
        anyValue,
        SYNC_MODE.REALTIME,
        owner.address
      );

    expect(await audit.getRecordsCount()).to.equal(1n);

    const records = await audit.getRecords(0, 10);
    expect(records).to.have.lengthOf(1);

    const rec = records[0];
    expect(rec.id).to.equal(0n);
    expect(rec.doorId).to.equal("101");
    expect(rec.cardUidHash).to.equal(cardHash);
    expect(rec.actorName).to.equal("Budi Santoso");
    expect(rec.direction).to.equal(DIRECTION.IN);
    expect(rec.deviceTimestamp).to.equal(deviceTimestamp);
    expect(rec.blockTimestamp).to.be.greaterThan(0n);
    expect(rec.syncMode).to.equal(SYNC_MODE.REALTIME);
    expect(rec.recordedBy).to.equal(owner.address);
  });

  it("2. mencatat recordOfflineBatch sekaligus dengan deviceTimestamp asli dan status OFFLINE_SYNC", async function () {
    const { audit, owner } = await deployAuditFixture();

    const doorIds = ["101", "203", "306"];
    const cardUidHashes = [
      sha256Bytes32("04:11:22:33"),
      sha256Bytes32("04:44:55:66"),
      sha256Bytes32("04:77:88:99"),
    ];
    const actorNames = ["Budi Santoso", "Kevin Wijaya", "Gilang Ramadhan"];
    const directions = [DIRECTION.IN, DIRECTION.OUT, DIRECTION.IN];
    const deviceTimestamps = [1733100100000n, 1733100450000n, 1733100900000n];

    await expect(
      audit.recordOfflineBatch(
        doorIds,
        cardUidHashes,
        actorNames,
        directions,
        deviceTimestamps
      )
    )
      .to.emit(audit, "OfflineBatchSynced")
      .withArgs(0n, 2n, 3n, owner.address)
      .and.to.emit(audit, "AccessRecorded");

    expect(await audit.getRecordsCount()).to.equal(3n);

    const page = await audit.getRecords(0, 10);
    expect(page).to.have.lengthOf(3);

    for (let i = 0; i < 3; i++) {
      expect(page[i].id).to.equal(BigInt(i));
      expect(page[i].doorId).to.equal(doorIds[i]);
      expect(page[i].cardUidHash).to.equal(cardUidHashes[i]);
      expect(page[i].actorName).to.equal(actorNames[i]);
      expect(page[i].direction).to.equal(directions[i]);
      expect(page[i].deviceTimestamp).to.equal(deviceTimestamps[i]);
      expect(page[i].syncMode).to.equal(SYNC_MODE.OFFLINE_SYNC);
      expect(page[i].recordedBy).to.equal(owner.address);
    }

    // Verifikasi paginasi aman (offset & limit)
    const slice = await audit.getRecords(1, 1);
    expect(slice).to.have.lengthOf(1);
    expect(slice[0].doorId).to.equal("203");
    expect(await audit.getRecords(99, 10)).to.have.lengthOf(0);
  });

  it("3. mendaftarkan dan mencabut hash kartu NFC serta memicu event yang sesuai", async function () {
    const { audit, owner } = await deployAuditFixture();
    const cardHash = sha256Bytes32("04:CA:FE:01");

    expect(await audit.isCredentialActive("102", cardHash)).to.equal(false);

    await expect(audit.registerCredentialHash("102", cardHash, "resident"))
      .to.emit(audit, "CredentialRegistered")
      .withArgs("102", cardHash, "resident", anyValue, owner.address);

    expect(await audit.isCredentialActive("102", cardHash)).to.equal(true);

    await expect(audit.revokeCredentialHash("102", cardHash))
      .to.emit(audit, "CredentialRevoked")
      .withArgs("102", cardHash, anyValue, owner.address);

    expect(await audit.isCredentialActive("102", cardHash)).to.equal(false);
  });

  it("4. menolak pemanggilan fungsi tulis dari akun non-owner/non-gateway dan mengizinkan gateway resmi", async function () {
    const { audit, gateway, intruder } = await deployAuditFixture();
    const cardHash = sha256Bytes32("04:DE:AD:01");
    const ts = 1733115000000n;

    await expect(
      audit
        .connect(intruder)
        .recordAccess("101", cardHash, "Penyusup", DIRECTION.IN, ts, SYNC_MODE.REALTIME)
    ).to.be.revertedWithCustomError(audit, "NotAuthorized");

    await expect(
      audit
        .connect(intruder)
        .recordOfflineBatch(["101"], [cardHash], ["Penyusup"], [DIRECTION.IN], [ts])
    ).to.be.revertedWithCustomError(audit, "NotAuthorized");

    await expect(
      audit.connect(intruder).registerCredentialHash("101", cardHash, "resident")
    ).to.be.revertedWithCustomError(audit, "NotAuthorized");

    await expect(
      audit.connect(intruder).revokeCredentialHash("101", cardHash)
    ).to.be.revertedWithCustomError(audit, "NotAuthorized");

    await expect(
      audit.connect(intruder).setGateway(intruder.address, true)
    ).to.be.revertedWithCustomError(audit, "NotOwner");

    // Owner mengotorisasi alamat gateway ESP32 resmi
    await expect(audit.setGateway(gateway.address, true))
      .to.emit(audit, "GatewayUpdated")
      .withArgs(gateway.address, true);

    await expect(
      audit
        .connect(gateway)
        .recordAccess("101", cardHash, "Budi Santoso", DIRECTION.IN, ts, SYNC_MODE.REALTIME)
    ).to.emit(audit, "AccessRecorded");
  });

  it("5. menolak input tidak valid (doorId kosong, hash nol, panjang array batch tidak cocok, atau melebihi batas)", async function () {
    const { audit } = await deployAuditFixture();
    const validHash = sha256Bytes32("04:AA:BB:CC");
    const ts = 1733116000000n;

    // doorId kosong
    await expect(
      audit.recordAccess("", validHash, "Budi Santoso", DIRECTION.IN, ts, SYNC_MODE.REALTIME)
    ).to.be.revertedWithCustomError(audit, "EmptyDoorId");

    // cardUidHash nol
    await expect(
      audit.recordAccess("101", ethers.ZeroHash, "Budi Santoso", DIRECTION.IN, ts, SYNC_MODE.REALTIME)
    ).to.be.revertedWithCustomError(audit, "InvalidCardHash");

    // actorName kosong
    await expect(
      audit.recordAccess("101", validHash, "", DIRECTION.IN, ts, SYNC_MODE.REALTIME)
    ).to.be.revertedWithCustomError(audit, "EmptyActorName");

    // deviceTimestamp nol
    await expect(
      audit.recordAccess("101", validHash, "Budi Santoso", DIRECTION.IN, 0, SYNC_MODE.REALTIME)
    ).to.be.revertedWithCustomError(audit, "InvalidDeviceTimestamp");

    // Batch kosong
    await expect(
      audit.recordOfflineBatch([], [], [], [], [])
    ).to.be.revertedWithCustomError(audit, "EmptyBatch");

    // Panjang array batch tidak seragam
    await expect(
      audit.recordOfflineBatch(
        ["101", "102"],
        [validHash],
        ["Budi", "Siti"],
        [DIRECTION.IN, DIRECTION.OUT],
        [ts, ts]
      )
    ).to.be.revertedWithCustomError(audit, "ArrayLengthMismatch");

    // Batch melebihi MAX_BATCH_SIZE (50)
    const oversizedCount = 51;
    await expect(
      audit.recordOfflineBatch(
        Array(oversizedCount).fill("101"),
        Array(oversizedCount).fill(validHash),
        Array(oversizedCount).fill("Budi"),
        Array(oversizedCount).fill(DIRECTION.IN),
        Array(oversizedCount).fill(ts)
      )
    )
      .to.be.revertedWithCustomError(audit, "BatchTooLarge")
      .withArgs(51n, 50n);
  });
});
