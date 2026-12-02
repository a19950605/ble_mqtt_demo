import http from 'node:http'
import { WebSocketServer } from 'ws'
import mqtt from 'mqtt'
import { createStore } from './store.mjs'
import {
  loadSettings,
  saveSettings,
  mqttUrl,
  topics,
  publicSettings,
} from './settings.mjs'
import { config } from './config.mjs'

const store = createStore()
let settings = loadSettings()
let mqttClient = null
let mqttConnected = false

function applyRuntimeConfig(s) {
  config.mqtt.url = mqttUrl(s)
  config.mqtt.gatewayMac = s.gatewayMac
  config.mqtt.username = s.mqttUser || undefined
  config.mqtt.password = s.mqttPass || undefined
  config.gatewayIp = s.gatewayIp
  config.analytics.rssiThreshold = Number(s.rssiThreshold)
  config.analytics.sessionGapSec = Number(s.sessionGapSec) || 120
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function json(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(obj))
}

function connectMqtt() {
  if (mqttClient) {
    try {
      mqttClient.removeAllListeners()
      mqttClient.end(true)
    } catch {
      /* ignore */
    }
    mqttClient = null
  }

  applyRuntimeConfig(settings)
  const t = topics(settings.gatewayMac)
  const clientId =
    settings.mqttClientId?.trim() ||
    `cam-mon-${Math.random().toString(16).slice(2, 8)}`

  const opts = {
    clientId,
    clean: true,
    reconnectPeriod: 3000,
    connectTimeout: 15_000,
  }
  if (settings.mqttUser) opts.username = settings.mqttUser
  if (settings.mqttPass) opts.password = settings.mqttPass

  const url = mqttUrl(settings)
  console.log(`[mqtt] connecting ${url} as ${clientId}`)
  console.log(`[mqtt] topics ${t.event}, ${t.heartbeat}`)

  mqttClient = mqtt.connect(url, opts)

  mqttClient.on('connect', () => {
    mqttConnected = true
    console.log(`[mqtt] connected`)
    mqttClient.subscribe([t.event, t.heartbeat], (err) => {
      if (err) console.error('[mqtt] subscribe failed', err)
      else console.log(`[mqtt] subscribed ${t.event}, ${t.heartbeat}`)
    })
  })

  mqttClient.on('reconnect', () => console.log('[mqtt] reconnecting…'))
  mqttClient.on('close', () => {
    mqttConnected = false
    console.log('[mqtt] disconnected')
  })
  mqttClient.on('error', (err) => console.error('[mqtt] error', err.message))

  mqttClient.on('message', (topic, payload) => {
    let msg
    try {
      msg = JSON.parse(payload.toString('utf8'))
    } catch {
      console.warn('[mqtt] non-json on', topic)
      return
    }

    if (topic.endsWith('/heartbeat')) {
      store.ingestHeartbeat(msg)
      return
    }

    if (topic.endsWith('/event')) {
      const evt = Number(msg.evt)
      if (evt === 0 || msg.devices) {
        store.ingestScanEvent(msg)
      }
    }
  })
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    json(res, 204, {})
    return
  }

  const url = req.url?.split('?')[0]

  if (url === '/health') {
    json(res, 200, { ok: true, mqtt: mqttConnected, settings: publicSettings(settings) })
    return
  }

  if (url === '/api/snapshot') {
    const snap = store.snapshot()
    // keep gateway info in sync with settings
    snap.gateway = {
      ip: settings.gatewayIp,
      mac: settings.gatewayMac,
      eventTopic: topics(settings.gatewayMac).event,
      mqttUrl: mqttUrl(settings),
    }
    json(res, 200, snap)
    return
  }

  if (url === '/api/settings' && req.method === 'GET') {
    json(res, 200, {
      settings: publicSettings(settings),
      mqttConnected,
      note: {
        mqtt: 'Required. App connects here to receive gateway/…/event.',
        gatewayIp:
          'Optional. Only for gateway web admin (e.g. http://IP/). Not used for live scan data if MQTT works.',
        gatewayMac: 'Required. Must match the MAC in MQTT topics.',
      },
    })
    return
  }

  if (url === '/api/settings' && req.method === 'PUT') {
    try {
      const body = await readBody(req)
      const patch = { ...body }
      // keep existing password if masked / empty on update
      if (!patch.mqttPass || patch.mqttPass === '********') {
        delete patch.mqttPass
      }
      settings = saveSettings(patch)
      connectMqtt()
      json(res, 200, {
        ok: true,
        settings: publicSettings(settings),
        mqttConnected,
      })
    } catch (err) {
      json(res, 400, { ok: false, error: err.message })
    }
    return
  }

  res.writeHead(404)
  res.end('not found')
})

const wss = new WebSocketServer({ server, path: '/ws' })

function broadcast(obj) {
  const raw = JSON.stringify(obj)
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(raw)
  }
}

wss.on('connection', (socket) => {
  const snap = store.snapshot()
  snap.gateway = {
    ip: settings.gatewayIp,
    mac: settings.gatewayMac,
    eventTopic: topics(settings.gatewayMac).event,
    mqttUrl: mqttUrl(settings),
  }
  socket.send(JSON.stringify(snap))
})

setInterval(() => {
  const snap = store.snapshot()
  snap.gateway = {
    ip: settings.gatewayIp,
    mac: settings.gatewayMac,
    eventTopic: topics(settings.gatewayMac).event,
    mqttUrl: mqttUrl(settings),
  }
  broadcast(snap)
}, 1000)

connectMqtt()

server.listen(config.ws.port, () => {
  console.log(`[ws] ws://localhost:${config.ws.port}`)
  console.log(`[http] http://localhost:${config.ws.port}/api/snapshot`)
  console.log(`[http] http://localhost:${config.ws.port}/api/settings`)
})
