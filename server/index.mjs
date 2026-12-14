import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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
import {
  setCameraFrame,
  getCameraFrame,
  getCameraFrameMeta,
  hasRecentFrame,
} from './cameraFrames.mjs'
import {
  loadCameraSettings,
  saveCameraSettings,
  publicCameraSettings,
} from './cameraSettings.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, '..', 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

function tryServeStatic(req, res, urlPath) {
  if (!fs.existsSync(DIST)) return false
  let rel = decodeURIComponent(urlPath || '/')
  if (rel === '/') rel = '/index.html'
  const filePath = path.normalize(path.join(DIST, rel))
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403)
    res.end('forbidden')
    return true
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath)
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
    fs.createReadStream(filePath).pipe(res)
    return true
  }
  // SPA fallback
  const index = path.join(DIST, 'index.html')
  if (fs.existsSync(index)) {
    res.writeHead(200, { 'Content-Type': MIME['.html'] })
    fs.createReadStream(index).pipe(res)
    return true
  }
  return false
}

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

function readRawBody(req, limit = 3_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        reject(new Error('frame too large'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function json(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-People-Count, X-Enter-Count, X-Exit-Count',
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
    const fm = getCameraFrameMeta()
    snap.cameraView = {
      hasFrame: hasRecentFrame(),
      people: fm.people,
      at: fm.at,
      streamUrl: '/api/camera/stream',
      frameUrl: '/api/camera/frame.jpg',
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
      if (process.env.ENABLE_MQTT === '1') connectMqtt()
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

  if (url === '/api/camera/settings' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      settings: publicCameraSettings(loadCameraSettings()),
      note: {
        liveView: '即時畫面 = 店舖 PC 上載 JPEG，不是瀏覽器／AWS 開 RTSP',
        ageGender: '年齡／性別可關',
        retail: 'retail-0013 缺檔退回 YOLOv8n',
      },
    })
    return
  }

  if (url === '/api/camera/settings' && req.method === 'PUT') {
    try {
      const body = await readBody(req)
      const saved = saveCameraSettings(body || {})
      json(res, 200, { ok: true, settings: publicCameraSettings(saved) })
    } catch (err) {
      json(res, 400, { ok: false, error: err.message })
    }
    return
  }

  if (url === '/api/camera/heartbeat' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      store.ingestCameraHeartbeat(body || {})
      json(res, 200, { ok: true })
    } catch (err) {
      json(res, 400, { ok: false, error: err.message })
    }
    return
  }

  if (url === '/api/camera/event' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      const direction = body.direction === 'out' ? 'out' : body.direction === 'in' ? 'in' : null
      if (!direction) {
        json(res, 400, { ok: false, error: 'direction must be in|out' })
        return
      }
      store.ingestCameraCrossing(direction, body)
      json(res, 200, { ok: true, direction })
    } catch (err) {
      json(res, 400, { ok: false, error: err.message })
    }
    return
  }

  // Annotated JPEG from shop PC agent → shown on web
  if (url === '/api/camera/frame' && req.method === 'POST') {
    try {
      const buf = await readRawBody(req)
      const people = Number(req.headers['x-people-count'] || 0)
      const enters = Number(req.headers['x-enter-count'] || 0)
      const exits = Number(req.headers['x-exit-count'] || 0)
      setCameraFrame(buf, { people, enters, exits })
      store.ingestCameraHeartbeat()
      json(res, 200, { ok: true, bytes: buf.length })
    } catch (err) {
      json(res, 400, { ok: false, error: err.message })
    }
    return
  }

  if (url === '/api/camera/frame.jpg' && req.method === 'GET') {
    const frame = getCameraFrame()
    if (!frame) {
      res.writeHead(404, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' })
      res.end('no frame yet — start camera agent on shop PC')
      return
    }
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    })
    res.end(frame)
    return
  }

  // MJPEG stream for <img src="/api/camera/stream">
  if (url === '/api/camera/stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
      'Cache-Control': 'no-cache',
      Connection: 'close',
      'Access-Control-Allow-Origin': '*',
    })
    let stopped = false
    req.on('close', () => {
      stopped = true
    })
    const tick = () => {
      if (stopped) return
      const frame = getCameraFrame()
      if (frame) {
        res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`)
        res.write(frame)
        res.write('\r\n')
      }
      setTimeout(tick, 200)
    }
    tick()
    return
  }

  if (tryServeStatic(req, res, url)) return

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

function enrichSnap(snap) {
  snap.gateway = {
    ip: settings.gatewayIp,
    mac: settings.gatewayMac,
    eventTopic: topics(settings.gatewayMac).event,
    mqttUrl: mqttUrl(settings),
  }
  const fm = getCameraFrameMeta()
  snap.cameraView = {
    hasFrame: hasRecentFrame(),
    people: fm.people,
    at: fm.at,
    streamUrl: '/api/camera/stream',
    frameUrl: '/api/camera/frame.jpg',
  }
  return snap
}

wss.on('connection', (socket) => {
  socket.send(JSON.stringify(enrichSnap(store.snapshot())))
})

setInterval(() => {
  broadcast(enrichSnap(store.snapshot()))
}, 1000)

if (process.env.ENABLE_MQTT === '1') connectMqtt()
else console.log('[mqtt] off (CCTV does not use MQTT). Set ENABLE_MQTT=1 to connect the BLE gateway.')

server.listen(config.ws.port, () => {
  console.log(`[listen] http://0.0.0.0:${config.ws.port}`)
  console.log(`[ws] /ws`)
  console.log(`[api] /api/snapshot  /api/settings`)
  if (fs.existsSync(DIST)) console.log(`[ui] serving ${DIST}`)
  else console.log(`[ui] no dist/ yet — run npm run build`)
})
