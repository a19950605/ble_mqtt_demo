import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PATH = path.join(__dirname, 'camera-settings.json')

export const CAMERA_DEFAULTS = {
  // No RTSP on server/web. Camera URL lives only in shop PC camera/.env
  sampleIntervalSec: 2,
  liveView: false,
  detectModel: 'yolov8n', // yolov8n | retail-0013
  enableAgeGender: false,
  countMode: 'appear',
  lostSec: 3,
  revisitGapMin: 90,
  similarityThreshold: 0.35,
}

export function loadCameraSettings() {
  try {
    if (fs.existsSync(PATH)) {
      return { ...CAMERA_DEFAULTS, ...JSON.parse(fs.readFileSync(PATH, 'utf8')) }
    }
  } catch (err) {
    console.warn('[camera-settings]', err.message)
  }
  return { ...CAMERA_DEFAULTS }
}

export function saveCameraSettings(partial) {
  const cur = loadCameraSettings()
  const next = { ...cur, ...partial }
  // Never persist RTSP on the server
  delete next.rtspUrl
  delete next.rtspUrlMasked
  next.sampleIntervalSec = Math.max(1, Number(next.sampleIntervalSec) || 2)
  next.liveView = Boolean(next.liveView)
  next.enableAgeGender = Boolean(next.enableAgeGender)
  next.detectModel = next.detectModel === 'retail-0013' ? 'retail-0013' : 'yolov8n'
  next.countMode = next.countMode === 'line' ? 'line' : 'appear'
  next.lostSec = Math.max(1, Number(next.lostSec) || 3)
  next.revisitGapMin = Math.max(1, Number(next.revisitGapMin) || 90)
  next.similarityThreshold = Number(next.similarityThreshold) || 0.35
  fs.writeFileSync(PATH, JSON.stringify(next, null, 2), 'utf8')
  return next
}

export function publicCameraSettings(s) {
  const { rtspUrl: _drop, rtspUrlMasked: _m, ...safe } = s || {}
  return { ...CAMERA_DEFAULTS, ...safe }
}
