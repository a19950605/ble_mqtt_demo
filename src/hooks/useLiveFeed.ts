import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../types'

function wsUrl() {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  // Same-origin /ws — Vite proxies to the bridge in dev
  return `${proto}://${window.location.host}/ws`
}

export function useLiveFeed() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const retryRef = useRef(0)

  useEffect(() => {
    let closed = false
    let socket: WebSocket | null = null
    let timer: number | undefined

    function connect() {
      if (closed) return
      const url = wsUrl()
      socket = new WebSocket(url)

      socket.onopen = () => {
        retryRef.current = 0
        setConnected(true)
        setError(null)
      }

      socket.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as Snapshot
          if (data?.type === 'snapshot') setSnapshot(data)
        } catch {
          /* ignore */
        }
      }

      socket.onerror = () => {
        setError('無法連接即時橋接服務')
      }

      socket.onclose = () => {
        setConnected(false)
        if (closed) return
        const delay = Math.min(8000, 800 * 2 ** retryRef.current++)
        timer = window.setTimeout(connect, delay)
      }
    }

    // Seed via same-origin proxy (helps first paint)
    fetch('/api/snapshot')
      .then((r) => r.json())
      .then((data: Snapshot) => {
        if (data?.type === 'snapshot') setSnapshot(data)
      })
      .catch(() => {
        /* bridge may still be starting */
      })

    connect()

    return () => {
      closed = true
      if (timer) window.clearTimeout(timer)
      socket?.close()
    }
  }, [])

  return { snapshot, connected, error }
}

export function formatTs(sec: number | null | undefined) {
  if (!sec) return '—'
  const d = new Date(sec * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
