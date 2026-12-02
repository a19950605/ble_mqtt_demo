/**
 * Map technical BLE broadcast kinds → client-facing buckets.
 * Raw protocol names stay available under tech view.
 */
export function clientCategory(kind = '') {
  const k = String(kind)
  if (k.startsWith('Apple Find My')) return '蘋果追蹤／Find My'
  if (k.startsWith('Apple AirPods') || k.includes('AirPods')) return '耳機／穿戴'
  if (
    k.startsWith('Apple Nearby') ||
    k.startsWith('Apple Handoff') ||
    k.startsWith('Apple AirPlay') ||
    k.startsWith('Apple Continuity') ||
    k.startsWith('Apple AirDrop') ||
    k.startsWith('Apple') ||
    k === 'iBeacon'
  ) {
    return '蘋果手機／裝置'
  }
  if (k === 'Microsoft' || k.includes('Windows')) return 'Windows／電腦'
  if (k === 'Samsung') return '三星裝置'
  if (k === 'Xiaomi' || k === 'Sony' || k === 'Google') return '其他品牌手機'
  if (k.startsWith('廠商') || k === '未知' || k.startsWith('Eddystone')) return '其他藍牙訊號'
  return '其他藍牙訊號'
}

export const CATEGORY_ORDER = [
  '蘋果手機／裝置',
  '蘋果追蹤／Find My',
  'Windows／電腦',
  '耳機／穿戴',
  '三星裝置',
  '其他品牌手機',
  '其他藍牙訊號',
]
