# Instalacion con Servidor Real (Dia de Puesta en Marcha)

Este proyecto puede correr con datos locales ficticios y cambiar al servidor real solo por configuracion.

## 1. Datos que debes pedir al proveedor

- Protocolo y URL del broker: `mqtt://` o `mqtts://`
- Puerto del broker
- Usuario y password (o certificado TLS)
- Topic exacto para scans (normalmente `scans/{KIOSK_ID}`)
- Topic exacto para employees (normalmente `employees/{KIOSK_ID}`)
- Topic exacto para status (normalmente `status/{KIOSK_ID}`)
- Frecuencia recomendada de sync y heartbeat
- Politica de QoS/ACK esperada (en este proyecto se usa QoS 1)

## 2. Configuracion en PowerShell (Windows)

```powershell
Set-Location "C:\Users\Chale\OneDrive\Escritorio\Proyectos Tec\kiosco-ui 2\kiosco-ui"

$env:KIOSK_ID="kiosco_planta_01"
$env:MQTT_BROKER_URL="mqtt://IP_O_DOMINIO:1883"
$env:MQTT_USERNAME="USUARIO_REAL"
$env:MQTT_PASSWORD="PASSWORD_REAL"
$env:SYNC_INTERVAL_MINUTES="1"
$env:BATCH_SIZE="100"
$env:HEARTBEAT_INTERVAL_MINUTES="10"

npm run dev:server
```

## 3. Validacion funcional minima

Con backend corriendo, valida:

- Health: `http://localhost:3000/api/health`
- Estado MQTT: `http://localhost:3000/api/mqtt/status`
- Historial de sync: `http://localhost:3000/api/sync-log?limit=20`

Esperado en health:

- `mqtt_connected: true`
- `pending_scans` reflejando cola local
- `last_sync_at` con timestamp cuando publique lote

## 4. Prueba automatica de flujo MQTT

Requiere backend y broker activos.

```powershell
npm run test:mqtt-flow
```

Modo estricto (tambien exige recibir status):

```powershell
$env:SMOKE_REQUIRE_STATUS="1"
$env:SMOKE_TIMEOUT_MS="180000"
npm run test:mqtt-flow
```

Nota: si heartbeat esta en 10 minutos, el modo estricto puede tardar. En pruebas puedes bajar temporalmente `HEARTBEAT_INTERVAL_MINUTES`.

## 5. Cambio de entorno sin tocar codigo

- Desarrollo local: broker localhost + empleados seed
- Produccion: broker real + credenciales reales

No se requiere reescribir logica para cambiar entre ambos.

## 6. Checklist final de entrega

- [ ] `npm run check` sin errores de TypeScript
- [ ] `/api/health` responde `status: ok`
- [ ] `/api/mqtt/status` responde conectado
- [ ] Se publica al topic `scans/{KIOSK_ID}` al escanear
- [ ] Se reciben cambios en `employees/{KIOSK_ID}`
- [ ] Se escribe `sync_log` en exito y falla
- [ ] Se publica heartbeat en `status/{KIOSK_ID}`

## 7. Go/No-Go (10 pasos para el dia de instalacion)

Usa esta lista en sitio. Si falla cualquier paso critico, resultado final: NO-GO.

1. **Red y tiempo**
	- [ ] El equipo tiene red hacia el broker y la hora del sistema es correcta.

2. **Variables reales cargadas**
	- [ ] `KIOSK_ID`, `MQTT_BROKER_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD`, `SYNC_INTERVAL_MINUTES`, `BATCH_SIZE`, `HEARTBEAT_INTERVAL_MINUTES` estan configuradas.

3. **Arranque de backend**
	- [ ] `npm run dev:server` levanta sin errores.

4. **Health operativo**
	- [ ] `GET /api/health` responde `status: ok`.

5. **Conexion MQTT**
	- [ ] `GET /api/mqtt/status` responde `connected`.

6. **Escaneo local**
	- [ ] Un escaneo real o de prueba se guarda en SQLite (se ve en endpoints de escaneos).

7. **Sync saliente (critico)**
	- [ ] Se publica en `scans/{KIOSK_ID}` y luego el escaneo queda `synced=true`.

8. **Sync entrante de empleados (critico)**
	- [ ] Un mensaje `created/updated/deleted` en `employees/{KIOSK_ID}` se aplica localmente.

9. **Auditoria de sincronizacion**
	- [ ] `GET /api/sync-log?limit=20` muestra al menos un intento exitoso.

10. **Heartbeat de estado**
	- [ ] Llega al menos un mensaje en `status/{KIOSK_ID}` con `pending_scans` y `last_sync_at`.

### Criterio de salida

- **GO**: pasos 1-10 completados.
- **NO-GO**: falla en 5, 7, 8 o 10 (criticos de integracion).
- Si hay NO-GO, operar en modo local offline (escaneos se guardan) hasta corregir conexion.
