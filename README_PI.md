Raspberry Pi deployment notes

Quick steps to build and run on Raspberry Pi (ARM):

1. Copy the repo to the Pi and install Docker & Docker Compose (or use podman).

2. Create `.env` from `.env.example` and set MQTT creds and `KIOSK_ID`.

3. Build and run with docker-compose:

```bash
docker compose build --pull
docker compose up -d
```

4. The service exposes:
- API + Frontend (served from the same process): http://<pi-ip>:3000/api and http://<pi-ip>:3000/

Notes and recommendations
- `better-sqlite3` is a native module and the Dockerfile installs build tools to compile on ARM.
- The container maps `./kiosco.db` for SQLite persistence; keep that on persistent storage (SD/SSD).
- For kiosk mode, configure the Raspberry Pi OS to auto-login and launch Chromium in kiosk mode pointing to the frontend URL.

Systemd helper (example)

Create a systemd service to start docker-compose at boot (on the Pi). An example unit is included at `deploy/kiosco-docker.service`.

Autostart Chromium (kiosk)

An example helper script is included at `deploy/autostart-chromium.sh`. Configure it to run on user autologin or systemd user service. By default it points to `http://localhost:3000`.
