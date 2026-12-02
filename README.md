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

## Deploy on EC2 (Amazon Linux / Ubuntu)

### 1. Security group
- Inbound: **TCP 22** (SSH), **TCP 8787** (or 80 if you set `PORT=80`)
- Outbound: allow MQTT to your broker (e.g. `18.166.29.197:1883`)

### 2. Install Node 20+
```bash
# Amazon Linux 2023 example
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs git
# Ubuntu: use NodeSource setup_20.x + apt install nodejs git
node -v
```

### 3. Clone & build
```bash
cd ~
git clone https://github.com/a19950605/ble_mqtt_demo.git
cd ble_mqtt_demo
npm install
cp server/settings.example.json server/settings.json
nano server/settings.json   # set mqttHost / gatewayMac / etc.
npm run build
```

### 4. Run (one process: UI + MQTT bridge)
```bash
# foreground test
PORT=8787 npm start

# or keep alive with pm2
sudo npm i -g pm2
PORT=8787 pm2 start server/index.mjs --name ble-mqtt
pm2 save
pm2 startup
```

Open: `http://<EC2-PUBLIC-IP>:8787/`  
Settings: `http://<EC2-PUBLIC-IP>:8787/settings`

### 5. Optional: port 80
```bash
sudo setcap 'cap_net_bind_service=+ep' $(which node)   # or use nginx reverse proxy
PORT=80 pm2 restart ble-mqtt --update-env
```

**Note:** Gateway LAN IP (`192.168.50.7`) is only for the gateway web admin on your shop network. EC2 does not need it for MQTT data if the gateway already publishes to the public MQTT broker.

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
