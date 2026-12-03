# Camera agent (Tapo → web with green Person boxes)

## Important architecture

| Where | What runs |
|-------|-----------|
| **Shop PC (same Wi‑Fi as Tapo)** | `counter.py` — must see RTSP |
| **AWS / localhost website** | Node bridge — receives counts + JPEG frames |

AWS **cannot** open `rtsp://192.168.50.112` by itself. The shop PC detects people, draws green boxes, and **pushes** the picture + 入店/離店 to the server.

```
Tapo RTSP  →  shop PC (YOLO + boxes)  →  HTTP push  →  AWS/local web
                                              ↓
                                    /api/camera/frame.jpg
                                    入店 / 離店 numbers
```

## Setup once (shop PC)

```powershell
cd camera
.\setup.ps1
```

Edit `.env`:

- `RTSP_URL` — your Tapo URL  
- `BRIDGE_URL` — `http://127.0.0.1:8787` for local, or `http://<EC2-IP>:8787` for AWS  

## Run every time

1. Website up (local `npm run dev` or AWS `pm2`)  
2. On shop PC:

```powershell
cd camera
.\run.ps1
```

Calibrate door line in the preview: `+`/`-` move line, `i` flip enter direction, `q` quit.

Web page shows **鏡頭即時畫面** with green **Person** boxes (same idea as your reference image).
