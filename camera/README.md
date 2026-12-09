# Camera agent (Tapo → counts / optional age-sex → web)

## Architecture

| Where | What runs |
|-------|-----------|
| **Shop PC (same Wi‑Fi as Tapo)** | `counter.py` |
| **AWS / localhost** | Node bridge — counts (+ optional frames) |

```
Tapo RTSP → shop PC (YOLO + optional age/gender) → HTTP events → AWS web
```

Live JPEG upload is **off by default** (`UPLOAD_FRAMES=0`) to reduce load.

## Setup

```powershell
cd camera
.\setup.ps1
```

If RTSP fails:

```powershell
.\.venv\Scripts\python.exe find_camera.py
```

Put the printed URL into `.env`. Prefer **`/stream2`** if `/stream1` fails (common on this Tapo).

Key `.env` flags:

- `BRIDGE_URL=http://YOUR-EC2` (nginx port 80; not `:8787` if blocked)
- `UPLOAD_FRAMES=0` / `SHOW_PREVIEW=0` — no live video
- `ENABLE_AGE_GENDER=1` — demo age/sex on enter (face required)

## Run

```powershell
cd camera
.\run.ps1
```

Age/gender models download once into `camera/models/` on first run.
