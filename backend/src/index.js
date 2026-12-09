import { createApp } from './app.js';
import { createBlockchainClient } from './blockchain/blockchainClient.js';
import { env } from './config/env.js';
import { MqttBrokerSimulator } from './mqtt/mqttBrokerSim.js';
import { GatewayService } from './services/gatewayService.js';
import { createLogger } from './utils/logger.js';

async function bootstrap() {
  const logger = createLogger();

  const mqttBroker = new MqttBrokerSimulator({
    brokerUrl: env.mqttBrokerLabel,
    logger,
  });

  const blockchainClient = createBlockchainClient({
    rpcUrl: env.hardhatRpcUrl,
    artifactPaths: env.artifactPaths,
    gatewayPrivateKey: env.gatewayPrivateKey,
  });

  const gatewayService = new GatewayService({
    blockchainClient,
    mqttBroker,
    logger,
    autoTraffic: env.autoTrafficEnabled,
    enableTimers: true,
  });

  const app = createApp({
    gatewayService,
    mqttBroker,
    corsOrigin: env.corsOrigin,
  });

  const server = app.listen(env.port, env.host, () => {
    logger.log(
      `[Server] DormChain Node.js Backend aktif di http://${env.host}:${env.port} | MQTT Sim: ${env.mqttBrokerLabel}`,
      'success',
    );
  });

  await gatewayService.start();

  const shutdown = (signal) => {
    logger.log(`[Server] Menerima sinyal ${signal}. Menutup Gateway Backend...`, 'info');
    gatewayService.stop();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  console.error('[DormChain-BE] Gagal memulai backend:', error);
  process.exit(1);
});
