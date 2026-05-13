import mqtt from "mqtt";

const KIOSK_ID = process.env.KIOSK_ID || "kiosco_001";
const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || "mqtt://localhost:1883";
const MQTT_USERNAME = process.env.MQTT_USERNAME;
const MQTT_PASSWORD = process.env.MQTT_PASSWORD;
const SCAN_API_URL = process.env.SCAN_API_URL || "http://localhost:3000/api/scan";
const EMPLOYEES_API_URL = process.env.EMPLOYEES_API_URL || "http://localhost:3000/api/employees";
const TEST_BADGE_CODE = process.env.TEST_BADGE_CODE || "EMP001";
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 90000);
const REQUIRE_STATUS = process.env.SMOKE_REQUIRE_STATUS === "1";

interface EmployeeDto {
	badge_code: string;
	active: number;
}

async function chooseBadgeCode(): Promise<string> {
	try {
		const resp = await fetch(EMPLOYEES_API_URL);
		if (!resp.ok) {
			return TEST_BADGE_CODE;
		}

		const employees = (await resp.json()) as EmployeeDto[];
		if (!Array.isArray(employees) || employees.length === 0) {
			return TEST_BADGE_CODE;
		}

		const active = employees.find((e) => e.active === 1);
		return active?.badge_code || TEST_BADGE_CODE;
	} catch {
		return TEST_BADGE_CODE;
	}
}

async function reactivateBadgeIfNeeded(badgeCode: string): Promise<void> {
	await fetch(`${EMPLOYEES_API_URL}/${encodeURIComponent(badgeCode)}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ active: 1 }),
	});
}

async function run() {
	console.log("--- MQTT Smoke Test ---");
	console.log(`Broker: ${MQTT_BROKER_URL}`);
	console.log(`Kiosk ID: ${KIOSK_ID}`);
	console.log(`Scan API: ${SCAN_API_URL}`);
	console.log(`Require status topic: ${REQUIRE_STATUS ? "yes" : "no"}`);
	const selectedBadgeCode = await chooseBadgeCode();
	console.log(`Badge test: ${selectedBadgeCode}`);

	const options: mqtt.IClientOptions = {
		reconnectPeriod: 0,
		clientId: `smoke_${KIOSK_ID}_${Date.now()}`,
	};

	if (MQTT_USERNAME && MQTT_PASSWORD) {
		options.username = MQTT_USERNAME;
		options.password = MQTT_PASSWORD;
	}

	const client = mqtt.connect(MQTT_BROKER_URL, options);
	const scansTopic = `scans/${KIOSK_ID}`;
	const statusTopic = `status/${KIOSK_ID}`;
	let gotScans = false;
	let gotStatus = false;
    let finished = false;

    const finalize = (ok: boolean, message: string) => {
        if (finished) return;
        finished = true;
        if (ok) {
            console.log(message);
        } else {
            console.error(message);
        }
        clearTimeout(timeout);
        client.end(true);
        process.exit(ok ? 0 : 1);
    };

	const timeout = setTimeout(() => {
		if (gotScans && !REQUIRE_STATUS) {
			finalize(true, "Smoke test OK: se recibio scans (status no requerido en este modo)");
			return;
		}

		if (gotScans && REQUIRE_STATUS && !gotStatus) {
			finalize(false, "Timeout: se recibio scans pero no status (aumenta HEARTBEAT_INTERVAL o desactiva SMOKE_REQUIRE_STATUS)");
			return;
		}

		finalize(false, "Timeout esperando mensajes MQTT de scans/status");
	}, TIMEOUT_MS);

	client.on("error", (error) => {
		finalize(false, `Error MQTT: ${error.message}`);
	});

	client.on("connect", async () => {
		console.log("MQTT conectado para smoke test");
		client.subscribe([scansTopic, statusTopic], { qos: 1 }, async (err) => {
			if (err) {
				finalize(false, `No se pudo suscribir: ${err.message}`);
				return;
			}

			console.log(`Suscrito a ${scansTopic} y ${statusTopic}`);
			console.log("Disparando un escaneo de prueba para generar sync...");

			try {
				let resp = await fetch(SCAN_API_URL, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ badge_code: selectedBadgeCode }),
				});

				let body = await resp.json();
				if (!resp.ok && body?.error === "Credencial desactivada") {
					console.log("Credencial desactivada, intentando reactivar para el smoke test...");
					await reactivateBadgeIfNeeded(selectedBadgeCode);
					resp = await fetch(SCAN_API_URL, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ badge_code: selectedBadgeCode }),
					});
					body = await resp.json();
				}

				if (!resp.ok) {
					finalize(false, `API scan devolvio error: ${JSON.stringify(body)}`);
					return;
				}

				console.log("Escaneo de prueba registrado:", body);
				console.log("Esperando publish de scans y heartbeat...");
			} catch (error) {
				finalize(false, `No se pudo llamar a /api/scan: ${String(error)}`);
			}
		});
	});

	client.on("message", (topic, payload) => {
		const text = payload.toString();
		console.log(`Mensaje recibido en ${topic}: ${text}`);

		if (topic === scansTopic) {
			gotScans = true;
		}

		if (topic === statusTopic) {
			gotStatus = true;
		}

		if (gotScans && (gotStatus || !REQUIRE_STATUS)) {
			if (gotStatus) {
				finalize(true, "Smoke test OK: se recibio scans y status");
			} else {
				finalize(true, "Smoke test OK: se recibio scans (status no requerido)");
			}
		}
	});
}

run().catch((error) => {
	console.error("Error en smoke test:", error);
	process.exit(1);
});
