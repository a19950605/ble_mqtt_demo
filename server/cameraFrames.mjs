/** Latest annotated JPEG from the local camera agent (shop LAN → pushed to bridge). */

let latestJpeg = null
let meta = {
  people: 0,
  enters: 0,
  exits: 0,
  at: 0,
}

export function setCameraFrame(jpegBuffer, nextMeta = {}) {
  if (Buffer.isBuffer(jpegBuffer) && jpegBuffer.length > 0) {
    latestJpeg = jpegBuffer
  }
  meta = {
    people: Number(nextMeta.people) || 0,
    enters: Number(nextMeta.enters) || meta.enters,
    exits: Number(nextMeta.exits) || meta.exits,
    at: Math.floor(Date.now() / 1000),
  }
}

export function getCameraFrame() {
  return latestJpeg
}

export function getCameraFrameMeta() {
  return { ...meta }
}

export function hasRecentFrame(maxAgeSec = 15) {
  if (!latestJpeg || !meta.at) return false
  return Math.floor(Date.now() / 1000) - meta.at <= maxAgeSec
}
