import mqtt from 'mqtt';
import { dbClient } from '../db';
import { setMQTTStatus, getMQTTStatus } from './state';
import { randomUUID } from 'crypto';
import { readFile, statfs } from 'fs/promises';

let mqttClient: mqtt.MqttClient | null = null;
let syncInterval: NodeJS.Timeout | null = null;
let heartbeatInterval: NodeJS.Timeout | null = null;
let lastSyncAt: string | null = null;

const KIOSK_ID = process.env.KIOSK_ID || "kiosco_001";
const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || process.env.MQTT_BROKER || "";
const MQTT_USERNAME = process.env.MQTT_USERNAME || process.env.MQTT_USER;
const MQTT_PASSWORD = process.env.MQTT_PASSWORD || process.env.MQTT_PASS;
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || "100", 10);
const HEARTBEAT_INTERVAL_MS = (() => {
  const minutes = process.env.HEARTBEAT_INTERVAL_MINUTES;
  if (minutes) {
    const parsed = Number(minutes);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return parsed * 60_000;
    }
  }
  return 10 * 60_000;
})();
const SYNC_INTERVAL_MS = (() => {
  const minutes = process.env.SYNC_INTERVAL_MINUTES;
  if (minutes) {
    const parsed = Number(minutes);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return parsed * 60_000;
    }
  }

  // Compatibilidad con configuracion previa en milisegundos.
  const legacyMs = Number(process.env.SYNC_INTERVAL || "30000");
  return !Number.isNaN(legacyMs) && legacyMs > 0 ? legacyMs : 30000;
})();

type EmployeeMessageAction = 'created' | 'updated' | 'deleted';

interface EmployeeMessageEmployee {
  id?: string;
  badge_code: string;
  name?: string;
  active?: boolean;
}

interface EmployeeMessagePayload {
  action: EmployeeMessageAction;
  employee?: EmployeeMessageEmployee;
  // Compatibilidad con formato legado basado en arreglo.
  employees?: EmployeeMessageEmployee[];
}

function hasMqttConfiguration() {
  const normalizedUrl = MQTT_BROKER_URL.trim();
  if (normalizedUrl.length === 0) return false;

  const lowered = normalizedUrl.toLowerCase();
  if (lowered.includes("broker.example")) return false;
  if (lowered.includes("localhost")) return false;
  if (lowered.includes("127.0.0.1")) return false;

  return true;
}

export { getMQTTStatus };

export async function connectMQTT() {
  if (!hasMqttConfiguration()) {
    console.log("ℹ️ MQTT deshabilitado: no hay broker configurado");
    setMQTTStatus(false);
    return null;
  }

  const options: mqtt.IClientOptions = {
    clientId: KIOSK_ID,
    keepalive: 60,
    reconnectPeriod: 5000,
  };
  
  if (MQTT_USERNAME && MQTT_PASSWORD) {
    options.username = MQTT_USERNAME;
    options.password = MQTT_PASSWORD;
  }
  
  mqttClient = mqtt.connect(MQTT_BROKER_URL, options);
  
  mqttClient.on('connect', () => {
    console.log(`✅ MQTT conectado a ${MQTT_BROKER_URL}`);
    setMQTTStatus(true);
    
    const topic = `employees/${KIOSK_ID}`;
    mqttClient?.subscribe(topic, { qos: 1 });
    console.log(`📡 Suscrito a: ${topic}`);
    
    iniciarSincronizacion();
    iniciarHeartbeat();
  });
  
  // ✅ AGREGAR: manejador de mensajes entrantes
  mqttClient.on('message', (topic, message) => {
    console.log(`📨 Mensaje recibido en ${topic}`);
    procesarMensajeEmpleado(message.toString());
  });
  
  mqttClient.on('close', () => {
    console.log('🔌 MQTT desconectado');
    setMQTTStatus(false);
  });
  
  mqttClient.on('error', (error) => {
    console.error('❌ Error MQTT:', error);
    setMQTTStatus(false);
  });
  
  mqttClient.on('offline', () => {
    console.log('⚠️ MQTT offline');
    setMQTTStatus(false);
  });
  
  return mqttClient;
}

async function sincronizarEscaneos() {
  if (!mqttClient || !mqttClient.connected) {
    console.log('⏳ MQTT no conectado, esperando...');
    return;
  }
  
  try {
    const pending = await dbClient
      .selectFrom("scans")
      .innerJoin("employees", "employees.id", "scans.employee_id")
      .select([
        "scans.id",
        "scans.employee_id",
        "scans.scanned_at",
        "employees.name",
        "employees.badge_code"
      ])
      .where("scans.synced", "=", 0)
      .limit(BATCH_SIZE)
      .execute();
    
    if (pending.length === 0) return;
    
    console.log(`📤 Sincronizando ${pending.length} escaneos...`);
    
    const topic = `scans/${KIOSK_ID}`;
    const payload = {
      kiosk_id: KIOSK_ID,
      timestamp: new Date().toISOString(),
      scans: pending.map(s => ({
        id: s.id,
        badge_code: s.badge_code,
        scanned_at: s.scanned_at
      }))
    };
    
    mqttClient.publish(topic, JSON.stringify(payload), { qos: 1 }, (error) => {
      if (error) {
        console.error('❌ Error al publicar:', error);
        registrarSyncLog(pending.length, false, error.message).catch((logError) => {
          console.error('❌ Error guardando sync_log:', logError);
        });
      } else {
        console.log(`✅ Publicados ${pending.length} escaneos`);
        marcarComoSincronizados(pending.map(s => s.id));
        registrarSyncLog(pending.length, true, null).catch((logError) => {
          console.error('❌ Error guardando sync_log:', logError);
        });
      }
    });
    
  } catch (error) {
    console.error('❌ Error en sincronización:', error);
    const message = error instanceof Error ? error.message : 'Error desconocido';
    await registrarSyncLog(0, false, message);
  }
}

async function registrarSyncLog(batchSize: number, success: boolean, errorMessage: string | null) {
  const now = new Date().toISOString();

  await dbClient
    .insertInto("sync_log")
    .values({
      id: randomUUID(),
      synced_at: now,
      batch_size: batchSize,
      success: success ? 1 : 0,
      error_message: errorMessage,
    })
    .execute();

  if (success) {
    lastSyncAt = now;
  }
}

async function publicarHeartbeat() {
  if (!mqttClient || !mqttClient.connected) {
    return;
  }

  try {
    const pendingResult = await dbClient
      .selectFrom("scans")
      .select(dbClient.fn.count("id").as("count"))
      .where("synced", "=", 0)
      .executeTakeFirst();

    const lastScan = await dbClient
      .selectFrom("scans")
      .select("scanned_at")
      .orderBy("scanned_at", "desc")
      .executeTakeFirst();

    const heartbeatPayload = {
      kiosk_id: KIOSK_ID,
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.floor(process.uptime()),
      cpu_temp_celsius: await getCpuTempCelsius(),
      disk_usage_percent: await getDiskUsagePercent(),
      pending_scans: Number(pendingResult?.count || 0),
      last_scan_at: lastScan?.scanned_at || null,
      last_sync_at: lastSyncAt,
      mqtt_status: getMQTTStatus() ? 'connected' : 'disconnected',
    };

    mqttClient.publish(
      `status/${KIOSK_ID}`,
      JSON.stringify(heartbeatPayload),
      { qos: 1 },
      (error) => {
        if (error) {
          console.error('❌ Error al publicar heartbeat:', error);
        }
      }
    );
  } catch (error) {
    console.error('❌ Error generando heartbeat:', error);
  }
}

async function getCpuTempCelsius(): Promise<number | null> {
  try {
    // Linux SBCs exponen temperatura de CPU en miligrados.
    const data = await readFile('/sys/class/thermal/thermal_zone0/temp', 'utf-8');
    const tempMilli = Number(data.trim());
    if (Number.isNaN(tempMilli)) return null;
    return Number((tempMilli / 1000).toFixed(2));
  } catch {
    return null;
  }
}

async function getDiskUsagePercent(): Promise<number | null> {
  try {
    const fsStats = await statfs(process.cwd());
    const total = Number(fsStats.blocks) * Number(fsStats.bsize);
    const free = Number(fsStats.bavail) * Number(fsStats.bsize);
    if (total <= 0) return null;
    return Number((((total - free) / total) * 100).toFixed(2));
  } catch {
    return null;
  }
}

async function marcarComoSincronizados(ids: string[]) {
  if (ids.length === 0) return;
  
  await dbClient
    .updateTable("scans")
    .set({ synced: 1 })
    .where("id", "in", ids)
    .execute();
  
  console.log(`✅ Marcados ${ids.length} escaneos como sincronizados`);
}

// ✅ Función para procesar mensajes MQTT entrantes
async function procesarMensajeEmpleado(mensaje: string) {
  try {
    const data = JSON.parse(mensaje) as EmployeeMessagePayload;
    console.log('📝 Procesando actualización:', data);
    
    if (!data.action) {
      console.warn('⚠️ Mensaje sin action, se ignora');
      return;
    }

    const receivedEmployees = Array.isArray(data.employees)
      ? data.employees
      : data.employee
        ? [data.employee]
        : [];

    if (receivedEmployees.length === 0) {
      console.warn('⚠️ Mensaje sin employee/employees, se ignora');
      return;
    }

    const now = new Date().toISOString();
    
    for (const emp of receivedEmployees) {
      if (!emp.badge_code) {
        console.warn('⚠️ Empleado sin badge_code, se ignora');
        continue;
      }

      switch (data.action) {
        case 'created':
        case 'updated':
          if (!emp.name) {
            console.warn(`⚠️ Empleado ${emp.badge_code} sin name, se ignora`);
            continue;
          }

          await dbClient
            .insertInto("employees")
            .values({
              id: emp.id || randomUUID(),
              badge_code: emp.badge_code,
              name: emp.name,
              active: emp.active !== false ? 1 : 0,
              created_at: now,
              updated_at: now,
            })
            .onConflict((oc) => 
              oc.column("badge_code").doUpdateSet({
                name: emp.name,
                active: emp.active !== false ? 1 : 0,
                updated_at: now,
              })
            )
            .execute();
          break;
          
        case 'deleted':
          await dbClient
            .updateTable("employees")
            .set({ active: 0, updated_at: now })
            .where("badge_code", "=", emp.badge_code)
            .execute();
          break;
      }
    }
    
    console.log('✅ Empleados actualizados localmente');
  } catch (error) {
    console.error('❌ Error procesando mensaje:', error);
  }
}

function iniciarSincronizacion() {
  if (syncInterval) clearInterval(syncInterval);
  syncInterval = setInterval(sincronizarEscaneos, SYNC_INTERVAL_MS);
  console.log(`⏰ Sincronización cada ${Math.round(SYNC_INTERVAL_MS / 1000)} segundos`);
}

function iniciarHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = setInterval(() => {
    publicarHeartbeat().catch((error) => {
      console.error('❌ Error en ciclo heartbeat:', error);
    });
  }, HEARTBEAT_INTERVAL_MS);

  publicarHeartbeat().catch((error) => {
    console.error('❌ Error publicando heartbeat inicial:', error);
  });

  console.log(`💓 Heartbeat cada ${Math.round(HEARTBEAT_INTERVAL_MS / 1000)} segundos`);
}

export async function disconnectMQTT() {
  if (syncInterval) clearInterval(syncInterval);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  if (mqttClient) {
    await mqttClient.end();
    console.log('🔌 MQTT desconectado');
    setMQTTStatus(false);
  }
}