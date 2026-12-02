import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SETTINGS_PATH = path.join(__dirname, 'settings.json')

export const DEFAULTS = {
  mqttHost: '18.166.29.197',
  mqttPort: 1883,
  mqttUser: '',
  mqttPass: '',
  /** App MQTT client id (not the gateway’s). Leave blank to auto-generate. */
  mqttClientId: '',
  /** Gateway WiFi MAC — used in topic gateway/<MAC>/event */
  gatewayMac: '28ABFAF89854',
  /**
   * Gateway LAN IP — optional.
   * Only for opening the gateway web UI / notes.
   * Live BLE data comes from MQTT, not this IP.
   */
  gatewayIp: '192.168.50.7',
  rssiThreshold: -75,
  sessionGapSec: 120,
}

export function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'))
      return { ...DEFAULTS, ...raw }
    }
  } catch (err) {
    console.warn('[settings] read failed', err.message)
  }
  return { ...DEFAULTS }
}

export function saveSettings(partial) {
  const next = { ...loadSettings(), ...partial }
  // normalize
  next.mqttHost = String(next.mqttHost || '').trim()
  next.mqttPort = Number(next.mqttPort) || 1883
  next.gatewayMac = String(next.gatewayMac || '')
    .replace(/[^0-9A-Fa-f]/g, '')
    .toUpperCase()
  next.gatewayIp = String(next.gatewayIp || '').trim()
  next.rssiThreshold = Number(next.rssiThreshold)
  next.sessionGapSec = Number(next.sessionGapSec) || 120
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8')
  return next
}

export function mqttUrl(settings) {
  const host = settings.mqttHost || DEFAULTS.mqttHost
  const port = settings.mqttPort || DEFAULTS.mqttPort
  if (String(host).startsWith('mqtt://') || String(host).startsWith('mqtts://')) {
    return host.includes(':') ? host : `${host}:${port}`
  }
  return `mqtt://${host}:${port}`
}

export function topics(mac) {
  const m = String(mac || DEFAULTS.gatewayMac).toUpperCase()
  return {
    event: `gateway/${m}/event`,
    heartbeat: `gateway/${m}/heartbeat`,
  }
}

export function publicSettings(settings) {
  return {
    ...settings,
    mqttPass: settings.mqttPass ? '********' : '',
    hasPassword: Boolean(settings.mqttPass),
    mqttUrl: mqttUrl(settings),
    topics: topics(settings.gatewayMac),
  }
}
