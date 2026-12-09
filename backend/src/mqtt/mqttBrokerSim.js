import { generateId } from '../utils/crypto.js';

/**
 * Pencocokan filter topik MQTT standar (`+` satu level, `#` multi-level).
 * @param {string} filter
 * @param {string} topic
 */
export function matchMqttTopic(filter, topic) {
  const filterLevels = filter.split('/');
  const topicLevels = topic.split('/');

  for (let i = 0; i < filterLevels.length; i++) {
    const f = filterLevels[i];
    if (f === '#') return true;
    if (i >= topicLevels.length) return false;
    if (f !== '+' && f !== topicLevels[i]) return false;
  }
  return filterLevels.length === topicLevels.length;
}

/**
 * Simulator Broker MQTT in-process untuk ekosistem IoT DormChain (ESP32 Mesh <-> Node.js Gateway).
 *
 * Mendukung:
 * - Publish / Subscribe berbasis topik standar MQTT (`dormchain/doors/+/nfc`, `dormchain/doors/+/cmd`, dll.)
 * - Wildcard `+` dan `#`, QoS metadata, retained message, serta histori paket terbaru untuk inspeksi API
 * - Saklar konektivitas gateway (simulasi broker terhubung / terputus)
 */
export class MqttBrokerSimulator {
  #brokerUrl;
  #logger;
  #connected = true;
  #subscriptions = new Set();
  #retained = new Map();
  #history = [];
  #messagesPublished = 0;
  #maxHistory;

  constructor({ brokerUrl = 'mqtts://sim-broker.dormchain.local:8883', logger, maxHistory = 100 } = {}) {
    this.#brokerUrl = brokerUrl;
    this.#logger = logger;
    this.#maxHistory = maxHistory;
  }

  get connected() {
    return this.#connected;
  }

  get brokerUrl() {
    return this.#brokerUrl;
  }

  setConnected(online) {
    this.#connected = Boolean(online);
  }

  /**
   * Mendaftarkan subscriber ke pola topik MQTT.
   * @param {string} topicFilter
   * @param {(packet: object) => void} handler
   */
  subscribe(topicFilter, handler) {
    const sub = { topicFilter, handler };
    this.#subscriptions.add(sub);

    // Kirim retained messages yang cocok segera setelah subscribe (sesuai perilaku MQTT).
    for (const [topic, packet] of this.#retained.entries()) {
      if (matchMqttTopic(topicFilter, topic)) {
        handler(packet);
      }
    }

    return () => {
      this.#subscriptions.delete(sub);
    };
  }

  /**
   * Mempublikasikan pesan ke topik MQTT simulasi.
   * @param {string} topic
   * @param {Record<string, unknown>} payload
   * @param {{ qos?: 0 | 1 | 2, retain?: boolean, source?: string, silent?: boolean }} [options]
   */
  publish(topic, payload, { qos = 1, retain = false, source = 'gateway', silent = false } = {}) {
    const packet = {
      id: generateId('mqtt'),
      topic,
      payload,
      qos,
      retain,
      source,
      timestamp: Date.now(),
    };

    this.#messagesPublished += 1;
    if (retain) {
      this.#retained.set(topic, packet);
    }

    this.#history.unshift(packet);
    if (this.#history.length > this.#maxHistory) {
      this.#history.length = this.#maxHistory;
    }

    if (!silent) {
      this.#logger?.log(`PUB [${topic}] (QoS ${qos}) <- ${source}`, 'mqtt');
    }

    for (const sub of this.#subscriptions) {
      if (matchMqttTopic(sub.topicFilter, topic)) {
        try {
          sub.handler(packet);
        } catch (error) {
          this.#logger?.log(
            `Subscriber error pada topik "${topic}": ${error?.message ?? error}`,
            'error',
          );
        }
      }
    }

    return packet;
  }

  getRecentMessages(limit = 30) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 30, this.#maxHistory));
    return this.#history.slice(0, safeLimit);
  }

  getStats() {
    return {
      connected: this.#connected,
      brokerUrl: this.#brokerUrl,
      activeSubscriptions: this.#subscriptions.size,
      retainedTopics: this.#retained.size,
      messagesPublished: this.#messagesPublished,
    };
  }

  reset() {
    this.#retained.clear();
    this.#history = [];
    this.#messagesPublished = 0;
    this.#connected = true;
  }
}
