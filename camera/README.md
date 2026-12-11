# Camera agent (Tapo → counts / optional age-sex → web)

## Architecture

| Where | What runs |
|-------|-----------|
| **Shop PC (same Wi‑Fi as Tapo)** | `counter.py` + **local** `RTSP_URL` in `.env` |
| **AWS** | Website + bridge only — **cannot** open `rtsp://192.168.x.x` |

```
Tapo (LAN RTSP) → shop PC agent → HTTP counts → AWS web
```

### Fast PC (this machine)

Uses `camera/backup/counter_yolo.py` with PyTorch if you restore it. Current default is the **light ONNX** agent for Atom / slow CPUs.

### Slow PC (Atom x5-Z8350)

```powershell
cd camera
py -m venv .venv-light
.\.venv-light\Scripts\pip.exe install -r requirements-light.txt
# copy yolov8n.onnx + counter.py + light_detect.py + age_gender.py
.\.venv-light\Scripts\python.exe -u counter.py
```

## Find the camera IP (new network)

```powershell
# Edit SCAN_SUBNET in find_camera.py or set env, e.g. 192.168.1
$env:SCAN_SUBNET='192.168.1'
.\.venv-light\Scripts\python.exe find_camera.py
```

Or open the **Tapo app** → camera → settings → IP / Network. Then set:

```
RTSP_URL=rtsp://USER:PASS@THAT-IP:554/stream2
BRIDGE_URL=http://YOUR-EC2-PUBLIC-IP:8787
```

## Setup (full YOLO)

```powershell
cd camera
.\setup.ps1
```

## Run

```powershell
cd camera
.\.venv-light\Scripts\python.exe -u counter.py
# or: .\run.ps1  (old YOLO venv)
```
