# ble_mqtt_demo · JTSoft Crowd Analytics

BLE MQTT live monitor + daily Excel report, plus CCTV weekly UI. Built for YKT-D05 gateway events.

## Run

```bash
npm install
cp server/settings.example.json server/settings.json
npm run dev
```

Starts both:
- Vite UI → http://localhost:5173/
- MQTT→WebSocket bridge → `ws://localhost:8787` + `/api/snapshot` + `/api/settings`

| Path | Page |
|------|------|
| `/` | BLE live monitor |
| `/ble/report` | BLE daily report + Excel export |
| `/cctv` | CCTV weekly report (mock until camera) |
| `/settings` | MQTT / gateway settings |

BLE and CCTV are **separate** data paths. Runtime config is saved in `server/settings.json` (gitignored); edit via **連線設定** or copy from `settings.example.json`.

## Gateway (from your setup)

| Item | Value |
|------|--------|
| Gateway web | `http://192.168.50.7/` |
| MQTT broker | `18.166.29.197` |
| Client ID | `28ABFAF89854` |
| Event topic | `gateway/28ABFAF89854/event` |
| Heartbeat topic | `gateway/28ABFAF89854/heartbeat` |

## MQTT event shape (YKT-D05)

Scan events (`evt: 0`) publish:

```json
{
  "mac": "28ABFAF89854",
  "tm": 1740475830,
  "evt": 0,
  "total": 1,
  "devices": [
    {
      "mac": "D94B50000007",
      "macType": 0,
      "rssi": -58,
      "name": "YKT-B08",
      "type": 1,
      "adv": "..."
    }
  ]
}
```

## What’s live now

- MQTT bridge subscribed to `event` + `heartbeat`
- Live signals, rolling 10s/1m counts, BLE online status
- Unique / returning devices, dwell buckets (RSSI ≥ threshold), Apple/Windows device-type decode from `adv`
- UI talks to bridge via same-origin `/ws` + `/api/snapshot` (Vite proxies in dev)

## Still open

- **Camera** person-count feed for 入店／離店 (cards stay 0 until wired)
- **Persistence** — metrics reset when the bridge process restarts; add SQLite/files if you need history across days
- Tune `RSSI_THRESHOLD` / `SESSION_GAP_SEC` for your shop layout
