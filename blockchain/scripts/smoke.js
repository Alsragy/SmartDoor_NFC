const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const hre = require("hardhat");

const sha256Bytes32 = (value) =>
  `0x${crypto.createHash("sha256").update(value).digest("hex")}`;

async function main() {
  const artifactPath = path.resolve(
    __dirname,
    "../../frontend/src/blockchain/dormChainArtifact.json"
  );

  if (!fs.existsSync(artifactPath)) {
    throw new Error(
      `Artifact tidak ditemukan di ${artifactPath}. Jalankan deploy terlebih dahulu.`
    );
  }

  const { address } = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  const audit = await hre.ethers.getContractAt("DormChainAudit", address);

  const cardHash = sha256Bytes32("04:A2:8F:9C");
  const now = Date.now();

  const regTx = await audit.registerCredentialHash("101", cardHash, "resident");
  await regTx.wait();
  console.log(`[Smoke] Credential registered | tx: ${regTx.hash}`);

  const accessTx = await audit.recordAccess("101", cardHash, "Budi Santoso", 0, now, 0);
  await accessTx.wait();
  console.log(`[Smoke] Realtime access logged | tx: ${accessTx.hash}`);

  const total = await audit.getRecordsCount();
  console.log(`[Smoke] Total on-chain records : ${total.toString()}`);
}

main().catch((error) => {
  console.error("[Smoke] Failed:", error);
  process.exitCode = 1;
});
