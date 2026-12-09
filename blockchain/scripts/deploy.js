const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);

  console.log("------------------------------------------------------------");
  console.log(`[DormChain] Deploying DormChainAudit to '${hre.network.name}' (chainId: ${chainId})`);
  console.log(`[DormChain] Deployer / Owner : ${deployer.address}`);

  const factory = await hre.ethers.getContractFactory("DormChainAudit");
  const contract = await factory.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const artifact = await hre.artifacts.readArtifact("DormChainAudit");
  const deployedAt = new Date().toISOString();

  const exportPayload = {
    address,
    abi: artifact.abi,
    chainId,
    deployedAt,
  };

  const exportTargets = [
    path.resolve(__dirname, "../../frontend/src/blockchain/dormChainArtifact.json"),
    path.resolve(__dirname, "../../backend/src/blockchain/dormChainArtifact.json"),
  ];

  const serialized = `${JSON.stringify(exportPayload, null, 2)}\n`;
  for (const outputPath of exportTargets) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, serialized, "utf8");
  }

  console.log(`[DormChain] Contract Address : ${address}`);
  console.log(`[DormChain] Deployed At      : ${deployedAt}`);
  for (const outputPath of exportTargets) {
    console.log(`[DormChain] Artifact Export  : ${outputPath}`);
  }
  console.log("------------------------------------------------------------");
}

main().catch((error) => {
  console.error("[DormChain] Deployment failed:", error);
  process.exitCode = 1;
});
