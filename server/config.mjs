export const config = {
  mqtt: {
    url: process.env.MQTT_URL || 'mqtt://18.166.29.197:1883',
    clientId: process.env.MQTT_CLIENT_ID || `cam-mon-${Math.random().toString(16).slice(2, 8)}`,
    username: process.env.MQTT_USER || undefined,
    password: process.env.MQTT_PASS || undefined,
    gatewayMac: process.env.GATEWAY_MAC || '28ABFAF89854',
  },
  ws: {
    port: Number(process.env.PORT || process.env.WS_PORT || 8787),
  },
  analytics: {
    /** Devices weaker than this are ignored for sessions / dwell */
    rssiThreshold: Number(process.env.RSSI_THRESHOLD || -75),
    /** Seconds without a sighting closes a session */
    sessionGapSec: Number(process.env.SESSION_GAP_SEC || 120),
    /** Keep recent signal rows for the live table */
    recentLimit: 40,
    businessHours: { start: 9, end: 21 },
  },
  gatewayIp: process.env.GATEWAY_IP || '192.168.50.7',
}

export function topics(mac = config.mqtt.gatewayMac) {
  return {
    event: `gateway/${mac}/event`,
    heartbeat: `gateway/${mac}/heartbeat`,
  }
}
