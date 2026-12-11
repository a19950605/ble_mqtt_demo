export type BleSignal = {
  name: string
  kind?: string
  category?: string
  mac: string
  rssi: number
  near?: boolean
  at?: number
}

export type HourlyRow = {
  label: string
  range: string
  enter: number
  exit: number
  inside: number
  bleSightings: number
  uniqueDevices: number
  nearDevices?: number
  camEnter?: number
  camExit?: number
}

export type CctvWeekReport = {
  timezone: string
  storeName: string
  weekRange: { start: string; end: string; label: string }
  kpis: {
    totalFootfall: number
    avgDaily: number
    peakSlot: { hours: string; count: number }
    peakDay: { date: string; short: string; count: number; vsAvgPct: number }
    todayEnter: number
    todayExit: number
    todayInside: number
  }
  dailyTrend: { date: string; label: string; count: number; exit?: number }[]
  hourlyShare: { label: string; count: number; pct: number }[]
  hourlyByDay?: {
    date: string
    short: string
    weekday: string
    totalEnter: number
    totalExit: number
    hours: { hour: string; enter: number; exit: number; pct: number }[]
    buckets: { label: string; enter: number; exit: number }[]
  }[]
  weekdayShare: { label: string; count: number; pct: number }[]
  note?: string
}

export type Snapshot = {
  type: 'snapshot'
  at: number
  gateway: {
    ip: string
    mac: string
    eventTopic: string
    mqttUrl: string
  }
  status: {
    bleOnline: boolean
    lastBleAt: number | null
    cameraOnline: boolean
    cameraLastHeartbeat: number | null
    cameraEnabled?: boolean
    countsFrom?: 'camera' | 'ble'
  }
  camera?: {
    enter: number
    exit: number
    inside: number
    peakInside?: number
    peopleNow?: number
    male?: number
    female?: number
    ageBuckets?: Record<string, number>
    timezone?: string
  }
  cctvReport?: CctvWeekReport
  client: {
    nearbyNow: number
    nearToday: number
    visitIndex: number
    returningNear: number
    medianDwellMin: number
    peakPeriod: string
    categories: { name: string; count: number }[]
    nearbyList: {
      name: string
      category: string
      mac: string
      rssi: number
      dwellMin: number
      enterAt?: string
    }[]
  }
  details?: {
    uniqueDevices: {
      mac: string
      name: string
      category: string
      kind: string
      firstSeen: string
      lastSeen: string
      visitCount: number
      maxRssi: number | string
      totalDwellMin: number
    }[]
    returningDevices: {
      mac: string
      name: string
      category: string
      visitCount: number
      visitTimes: string
      firstSeen: string
      lastSeen: string
      totalDwellMin: number
    }[]
    staySessions: {
      mac: string
      name: string
      category: string
      enterAt: string
      exitAt: string
      dwellMin: number
      dwellSec: number
      status: string
      visitNo: number
    }[]
    movementLog: {
      mac: string
      name: string
      category: string
      event: string
      time: string
      at: number
    }[]
  }
  today: {
    date: string
    enter: number
    exit: number
    inside?: number
    uniqueDevices: number
    rawUniqueDevices?: number
    returningDevices: number
    medianDwellMin: number
    peakPeriod: string
  }
  scan: {
    last10s: number
    last1m: number
    latestPacket: number
    refreshedAt: number | null
  }
  recentSignals: BleSignal[]
  recentSignalsAll?: BleSignal[]
  hourly: HourlyRow[]
  dwell: { label: string; count: number }[]
  deviceTypes: { name: string; count: number }[]
  config: {
    rssiThreshold: number
    sessionGapSec: number
  }
  cameraView?: {
    hasFrame: boolean
    people: number
    at: number
    streamUrl: string
    frameUrl: string
  }
}
