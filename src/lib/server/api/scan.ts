import { Hono } from "hono";
import { dbClient } from "../db";
import { randomUUID } from "crypto";
import { getMQTTStatus } from "../mqtt/state";

export const scanApi = new Hono();

scanApi.post("/scan", async (c) => {
	try {
		const { badge_code } = await c.req.json();

		if (!badge_code) {
			return c.json({ error: "Código de credencial requerido" }, 400);
		}

		const employee = await dbClient
			.selectFrom("employees")
			.select(["id", "name", "active"])
			.where("badge_code", "=", badge_code)
			.executeTakeFirst();

		if (!employee) {
			return c.json({ error: "Credencial no reconocida" }, 404);
		}

		if (employee.active !== 1) {
			return c.json({ error: "Credencial desactivada" }, 403);
		}

		const scanId = randomUUID();
		const now = new Date().toISOString();

		await dbClient
			.insertInto("scans")
			.values({
				id: scanId,
				employee_id: employee.id,
				scanned_at: now,
				synced: 0,
				created_at: now,
			})
			.execute();

		return c.json({
			success: true,
			employee_name: employee.name,
			scan_id: scanId,
			scanned_at: now,
		});
	} catch (error) {
		console.error("Error en escaneo:", error);
		return c.json({ error: "Error interno del servidor" }, 500);
	}
});

scanApi.get("/recent", async (c) => {
	try {
		const scans = await dbClient
			.selectFrom("scans")
			.innerJoin("employees", "employees.id", "scans.employee_id")
			.select([
				"employees.name",
				"scans.scanned_at",
			])
			.orderBy("scans.scanned_at", "desc")
			.limit(10)
			.execute();

		return c.json(scans);
	} catch (error) {
		console.error("Error:", error);
		return c.json({ error: "Error al obtener escaneos" }, 500);
	}
});

scanApi.get("/health", async (c) => {
	try {
		const pending = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("synced", "=", 0)
			.executeTakeFirst();

		const lastSync = await dbClient
			.selectFrom("sync_log")
			.select(["synced_at", "success", "batch_size", "error_message"])
			.orderBy("synced_at", "desc")
			.executeTakeFirst();

		return c.json({
			status: "ok",
			timestamp: new Date().toISOString(),
			db: "connected",
			mqtt_connected: getMQTTStatus(),
			pending_scans: Number(pending?.count || 0),
			last_sync_at: lastSync?.synced_at || null,
			last_sync_success: typeof lastSync?.success === "number" ? lastSync.success === 1 : null,
			last_sync_batch_size: lastSync?.batch_size ?? null,
			last_sync_error: lastSync?.error_message ?? null,
		});
	} catch (error) {
		console.error("Error en health:", error);
		return c.json({
			status: "error",
			timestamp: new Date().toISOString(),
			error: "Health check failed",
		}, 500);
	}
});

scanApi.get("/pending", async (c) => {
	try {
		const result = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("synced", "=", 0)
			.executeTakeFirst();
		
		return c.json({ count: Number(result?.count || 0) });
	} catch (error) {
		console.error("Error al contar escaneos pendientes:", error);
		return c.json({ count: 0 });
	}
});

scanApi.get("/employees", async (c) => {
	try {
		const employees = await dbClient
			.selectFrom("employees")
			.select(["id", "badge_code", "name", "active", "created_at", "updated_at"])
			.orderBy("created_at", "desc")
			.execute();
		
		return c.json(employees);
	} catch (error) {
		console.error("Error al obtener empleados:", error);
		return c.json({ error: "Error al obtener empleados" }, 500);
	}
});

scanApi.post("/employees", async (c) => {
	try {
		const { badge_code, name, active } = await c.req.json();
		
		if (!badge_code || !name) {
			return c.json({ error: "badge_code y name son requeridos" }, 400);
		}
		
		const existe = await dbClient
			.selectFrom("employees")
			.select("id")
			.where("badge_code", "=", badge_code)
			.executeTakeFirst();
		
		if (existe) {
			return c.json({ error: "Ya existe un empleado con ese código" }, 409);
		}
		
		const now = new Date().toISOString();
		const id = randomUUID();
		
		await dbClient
			.insertInto("employees")
			.values({
				id,
				badge_code: badge_code.toUpperCase(),
				name,
				active: active !== false ? 1 : 0,
				created_at: now,
				updated_at: now,
			})
			.execute();
		
		return c.json({
			success: true,
			employee: { id, badge_code, name, active: active !== false }
		});
	} catch (error) {
		console.error("Error al agregar empleado:", error);
		return c.json({ error: "Error interno del servidor" }, 500);
	}
});

scanApi.patch("/employees/:badge_code", async (c) => {
	try {
		const badge_code = c.req.param("badge_code");
		const { active } = await c.req.json();
		
		const now = new Date().toISOString();
		
		const result = await dbClient
			.updateTable("employees")
			.set({ active, updated_at: now })
			.where("badge_code", "=", badge_code)
			.executeTakeFirst();
		
		if (result.numUpdatedRows === 0n) {
			return c.json({ error: "Empleado no encontrado" }, 404);
		}
		
		return c.json({ success: true });
	} catch (error) {
		console.error("Error al actualizar empleado:", error);
		return c.json({ error: "Error al actualizar" }, 500);
	}
});

scanApi.delete("/employees/:badge_code", async (c) => {
	try {
		const badge_code = c.req.param("badge_code");
		
		console.log(`Eliminando empleado: ${badge_code}`);
		
		const existe = await dbClient
			.selectFrom("employees")
			.select("badge_code")
			.where("badge_code", "=", badge_code)
			.executeTakeFirst();
		
		if (!existe) {
			console.log(`Empleado no encontrado: ${badge_code}`);
			return c.json({ error: "Empleado no encontrado" }, 404);
		}
		
		await dbClient
			.deleteFrom("employees")
			.where("badge_code", "=", badge_code)
			.execute();
		
		console.log(`Empleado ${badge_code} eliminado`);
		
		return c.json({ success: true });
	} catch (error) {
		console.error("Error al eliminar empleado:", error);
		return c.json({ error: "Error al eliminar empleado" }, 500);
	}
});

scanApi.get("/scans/count", async (c) => {
	try {
		const result = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.executeTakeFirst();
		
		return c.json({ count: Number(result?.count || 0) });
	} catch (error) {
		console.error("Error al contar escaneos:", error);
		return c.json({ count: 0 });
	}
});

scanApi.get("/scans/today", async (c) => {
	try {
		const today = new Date().toISOString().split('T')[0];
		
		const result = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("scanned_at", ">=", today)
			.executeTakeFirst();
		
		return c.json({ count: Number(result?.count || 0) });
	} catch (error) {
		console.error("Error al contar escaneos de hoy:", error);
		return c.json({ count: 0 });
	}
});

scanApi.get("/scans/all", async (c) => {
	try {
		const limit = Number(c.req.query("limit") || 50);
		
		const scans = await dbClient
			.selectFrom("scans")
			.innerJoin("employees", "employees.id", "scans.employee_id")
			.select([
				"employees.name",
				"employees.badge_code",
				"scans.scanned_at",
				"scans.synced"
			])
			.orderBy("scans.scanned_at", "desc")
			.limit(limit)
			.execute();
		
		return c.json(scans);
	} catch (error) {
		console.error("Error al obtener todos los escaneos:", error);
		return c.json({ error: "Error al obtener escaneos" }, 500);
	}
});

scanApi.get("/stats", async (c) => {
	try {
		const today = new Date().toISOString().split('T')[0];
		
		const totalScans = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.executeTakeFirst();
		
		const scansToday = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("scanned_at", ">=", today)
			.executeTakeFirst();
		
		const activeEmployees = await dbClient
			.selectFrom("employees")
			.select(dbClient.fn.count("id").as("count"))
			.where("active", "=", 1)
			.executeTakeFirst();
		
		const inactiveEmployees = await dbClient
			.selectFrom("employees")
			.select(dbClient.fn.count("id").as("count"))
			.where("active", "=", 0)
			.executeTakeFirst();
		
		const pendingScans = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("synced", "=", 0)
			.executeTakeFirst();
		
		return c.json({
			total_scans: Number(totalScans?.count || 0),
			scans_today: Number(scansToday?.count || 0),
			active_employees: Number(activeEmployees?.count || 0),
			inactive_employees: Number(inactiveEmployees?.count || 0),
			pending_scans: Number(pendingScans?.count || 0)
		});
	} catch (error) {
		console.error("Error al obtener estadísticas:", error);
		return c.json({ error: "Error al obtener estadísticas" }, 500);
	}
});

// ==================== ENDPOINT ESTADO MQTT ====================

scanApi.get("/mqtt/status", async (c) => {
    try {
        const isConnected = getMQTTStatus();
        return c.json({ 
            mqtt: isConnected ? "connected" : "disconnected",
            message: isConnected ? "MQTT conectado al broker" : "MQTT no conectado",
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error("Error al obtener estado MQTT:", error);
        return c.json({ mqtt: "error", message: "Error al consultar estado" }, 500);
    }
});

scanApi.get("/sync-log", async (c) => {
	try {
		const requestedLimit = Number(c.req.query("limit") || 20);
		const limit = Number.isFinite(requestedLimit)
			? Math.min(Math.max(requestedLimit, 1), 200)
			: 20;

		const logs = await dbClient
			.selectFrom("sync_log")
			.select(["id", "synced_at", "batch_size", "success", "error_message"])
			.orderBy("synced_at", "desc")
			.limit(limit)
			.execute();

		return c.json({
			count: logs.length,
			items: logs.map((log) => ({
				id: log.id,
				synced_at: log.synced_at,
				batch_size: log.batch_size,
				success: log.success === 1,
				error_message: log.error_message,
			})),
		});
	} catch (error) {
		console.error("Error al obtener sync_log:", error);
		return c.json({ error: "Error al obtener sync_log" }, 500);
	}
});

// ==================== ENDPOINT PARA EXPORTAR PDF CON FILTROS Y PAGINACIÓN ====================

scanApi.get("/export/pdf", async (c) => {
	try {
		const DEFAULT_PAGE_SIZE = 20;
		const PAGINATION_THRESHOLD = 20;

		// Obtener parámetros de consulta
		const page = parseInt(c.req.query("page") || "1");
		const requestedPageSize = parseInt(c.req.query("pageSize") || String(DEFAULT_PAGE_SIZE));
		const pageSize = Number.isFinite(requestedPageSize)
			? Math.min(Math.max(requestedPageSize, 5), 200)
			: DEFAULT_PAGE_SIZE;
		const year = c.req.query("year");
		const month = c.req.query("month");
		const day = c.req.query("day");
		const employeeCode = c.req.query("employee");
		const datePreset = c.req.query("datePreset");
		
		// Construir filtros de fecha
		let fechaInicio: string | null = null;
		let fechaFin: string | null = null;
		
		const hoy = new Date();
		hoy.setHours(0, 0, 0, 0);
		
		switch (datePreset) {
			case "today": {
				fechaInicio = hoy.toISOString();
				fechaFin = new Date(hoy.getTime() + 86400000).toISOString();
				break;
			}
			case "week": {
				const semanaAtras = new Date(hoy);
				semanaAtras.setDate(hoy.getDate() - 7);
				fechaInicio = semanaAtras.toISOString();
				fechaFin = new Date(hoy.getTime() + 86400000).toISOString();
				break;
			}
			case "month": {
				const mesAtras = new Date(hoy);
				mesAtras.setMonth(hoy.getMonth() - 1);
				fechaInicio = mesAtras.toISOString();
				fechaFin = new Date(hoy.getTime() + 86400000).toISOString();
				break;
			}
			case "year": {
				const anioAtras = new Date(hoy);
				anioAtras.setFullYear(hoy.getFullYear() - 1);
				fechaInicio = anioAtras.toISOString();
				fechaFin = new Date(hoy.getTime() + 86400000).toISOString();
				break;
			}
		}
		
		// Construir filtros
		let query = dbClient
			.selectFrom("scans")
			.innerJoin("employees", "employees.id", "scans.employee_id")
			.select([
				"employees.name",
				"employees.badge_code",
				"scans.scanned_at",
				"scans.synced"
			]);
		
		// Aplicar filtros de fecha
		if (fechaInicio && fechaFin) {
			query = query
				.where("scans.scanned_at", ">=", fechaInicio)
				.where("scans.scanned_at", "<", fechaFin);
		} else {
			if (year && month && day) {
				const dayStart = `${year}-${month}-${day}T00:00:00.000Z`;
				const dayEnd = `${year}-${month}-${day}T23:59:59.999Z`;
				query = query
					.where("scans.scanned_at", ">=", dayStart)
					.where("scans.scanned_at", "<=", dayEnd);
			} else if (year && month) {
				const nextMonth = parseInt(month) === 12 ? 1 : parseInt(month) + 1;
				const nextYear = parseInt(month) === 12 ? parseInt(year) + 1 : parseInt(year);
				const monthStart = `${year}-${month}-01T00:00:00.000Z`;
				const monthEnd = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00.000Z`;
				query = query
					.where("scans.scanned_at", ">=", monthStart)
					.where("scans.scanned_at", "<", monthEnd);
			} else if (year) {
				const yearStart = `${year}-01-01T00:00:00.000Z`;
				const yearEnd = `${parseInt(year) + 1}-01-01T00:00:00.000Z`;
				query = query
					.where("scans.scanned_at", ">=", yearStart)
					.where("scans.scanned_at", "<", yearEnd);
			}
		}
		
		// Aplicar filtro de empleado
		if (employeeCode) {
			query = query.where("employees.badge_code", "=", employeeCode);
		}
		
		// Contar total de registros
		const countResult = await query
			.select(dbClient.fn.count("scans.id").as("count"))
			.executeTakeFirst();
		const totalRecords = Number(countResult?.count || 0);
		const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
		const safePage = Math.min(Math.max(page, 1), totalPages);
		
		// Obtener registros paginados
		const scans = await query
			.orderBy("scans.scanned_at", "desc")
			.limit(pageSize)
			.offset((safePage - 1) * pageSize)
			.execute();
		
		// Obtener estadísticas generales
		const totalScans = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.executeTakeFirst();
		
		const scansToday = await dbClient
			.selectFrom("scans")
			.select(dbClient.fn.count("id").as("count"))
			.where("scanned_at", ">=", new Date().toISOString().split('T')[0])
			.executeTakeFirst();
		
		const activeEmployees = await dbClient
			.selectFrom("employees")
			.select(dbClient.fn.count("id").as("count"))
			.where("active", "=", 1)
			.executeTakeFirst();
		
		const totalEmployees = await dbClient
			.selectFrom("employees")
			.select(dbClient.fn.count("id").as("count"))
			.executeTakeFirst();
		
		// Escaneos por día (últimos 7 días)
		const porDia = [];
		for (let i = 6; i >= 0; i--) {
			const fecha = new Date();
			fecha.setDate(fecha.getDate() - i);
			const fechaStr = fecha.toISOString().split('T')[0];
			const fechaInicioDia = `${fechaStr}T00:00:00.000Z`;
			const fechaFinDia = `${fechaStr}T23:59:59.999Z`;
			
			const result = await dbClient
				.selectFrom("scans")
				.select(dbClient.fn.count("id").as("count"))
				.where("scanned_at", ">=", fechaInicioDia)
				.where("scanned_at", "<=", fechaFinDia)
				.executeTakeFirst();
			
			porDia.push({
				fecha: fechaStr,
				escaneos: Number(result?.count || 0)
			});
		}
		
		// Obtener lista de empleados para el filtro
		const empleadosList = await dbClient
			.selectFrom("employees")
			.select(["badge_code", "name"])
			.orderBy("badge_code")
			.execute();
		
		const maxEscaneosDia = Math.max(...porDia.map(d => d.escaneos), 1);
		
		// Opciones de filtros para mostrar
		const filtrosActivos = [];
		if (datePreset === "today") filtrosActivos.push("Hoy");
		else if (datePreset === "week") filtrosActivos.push("Última semana");
		else if (datePreset === "month") filtrosActivos.push("Último mes");
		else if (datePreset === "year") filtrosActivos.push("Último año");
		if (year && month && day && !datePreset) filtrosActivos.push(`Día: ${day}/${month}/${year}`);
		else if (year && month && !datePreset) filtrosActivos.push(`Mes: ${month}/${year}`);
		else if (year && !datePreset) filtrosActivos.push(`Año: ${year}`);
		if (employeeCode) filtrosActivos.push(`Empleado: ${employeeCode}`);
		const textoFiltros = filtrosActivos.length > 0 ? filtrosActivos.join(" | ") : "Todos los registros";
		
		// Determinar si mostrar paginación
		const mostrarPaginacion = totalRecords > PAGINATION_THRESHOLD;
		
		const html = `
			<!DOCTYPE html>
			<html>
			<head>
				<meta charset="UTF-8">
				<title>Reporte de Escaneos - Sistema Kiosco PITZA</title>
				<style>
					* {
						margin: 0;
						padding: 0;
						box-sizing: border-box;
					}
					:root {
						--blue-900: #1e3a5f;
						--blue-800: #234a78;
						--blue-100: #dbeafe;
						--ink: #334155;
						--muted: #64748b;
						--surface: #ffffff;
						--surface-soft: #f8fbff;
						--border: #e2e8f0;
					}
					body {
						font-family: 'Segoe UI', Arial, sans-serif;
						margin: 0;
						padding: 30px;
						color: var(--ink);
						background: radial-gradient(circle at top right, #eff6ff 0%, #f8fbff 45%, #f3f7fc 100%);
						line-height: 1.5;
					}
					@page {
						size: A4;
						margin: 2cm;
					}
					.report-shell {
						max-width: 1320px;
						margin: 0 auto;
					}
					.header {
						display: flex;
						justify-content: space-between;
						align-items: center;
						margin-bottom: 30px;
						padding: 18px 20px;
						border: 1px solid var(--blue-100);
						border-radius: 16px;
						background: linear-gradient(120deg, #ffffff 0%, #edf4ff 100%);
						box-shadow: 0 8px 24px rgba(30, 58, 95, 0.08);
					}
					.brand {
						display: flex;
						align-items: center;
						gap: 14px;
					}
					.brand-meta h1 {
						font-size: 22px;
						line-height: 1.1;
						color: var(--blue-900);
					}
					.brand-meta p {
						font-size: 12px;
						color: var(--muted);
						margin-top: 4px;
					}
					.logo {
						width: 70px;
						height: 70px;
						background: #dbeafe;
						border-radius: 14px;
						display: flex;
						align-items: center;
						justify-content: center;
						padding: 10px;
						border: 1px solid #bfdbfe;
					}
					.logo img {
						width: 100%;
						height: 100%;
						object-fit: contain;
						object-position: center;
					}
					.history-toggle {
						display: inline-flex;
						align-items: center;
						gap: 8px;
						padding: 10px 18px;
						background: #1e3a5f;
						color: white;
						border: none;
						border-radius: 8px;
						cursor: pointer;
						font-size: 14px;
						font-weight: 600;
						margin: 5px 0 15px 0;
						transition: all 0.2s;
					}
					.history-toggle:hover {
						background: #0f2b4a;
					}
					.history-content {
						display: none;
					}
					.history-content.show {
						display: block;
					}
					.print-button-container {
						text-align: right;
						margin-bottom: 20px;
					}
					.print-btn {
						padding: 12px 28px;
						background: linear-gradient(120deg, var(--blue-900), var(--blue-800));
						color: white;
						border: none;
						border-radius: 10px;
						cursor: pointer;
						font-size: 20px;
						font-weight: 600;
						letter-spacing: 0.02em;
						transition: all 0.2s;
						box-shadow: 0 8px 20px rgba(30,58,95,0.25);
					}
					.print-btn:hover {
						filter: brightness(1.04);
						transform: translateY(-1px);
						box-shadow: 0 12px 24px rgba(30,58,95,0.32);
					}
					.stats-grid {
						display: grid;
						grid-template-columns: repeat(4, 1fr);
						gap: 20px;
						margin: 30px 0;
					}
					.stat-card {
						background: linear-gradient(180deg, #ffffff 0%, #f9fbff 100%);
						padding: 20px;
						border-radius: 12px;
						text-align: center;
						border: 1px solid var(--border);
						box-shadow: 0 6px 18px rgba(30,58,95,0.06);
					}
					.stat-number {
						font-size: 36px;
						font-weight: 700;
						color: var(--blue-900);
					}
					.stat-label {
						font-size: 12px;
						color: #64748b;
						margin-top: 8px;
						text-transform: uppercase;
						letter-spacing: 0.5px;
					}
					.section-title {
						font-size: 20px;
						font-weight: 600;
						color: var(--blue-900);
						margin: 30px 0 20px 0;
						padding-bottom: 10px;
						border-bottom: 2px solid var(--border);
					}
					.table-container {
						overflow-x: auto;
						margin: 20px 0;
					}
					table {
						width: 100%;
						border-collapse: collapse;
						font-size: 12px;
						background: white;
						border-radius: 8px;
						overflow: hidden;
						box-shadow: 0 8px 20px rgba(30,58,95,0.06);
					}
					th, td {
						border: 1px solid #e2e8f0;
						padding: 12px 12px;
						text-align: left;
					}
					th {
						background-color: #f8fafc;
						color: var(--blue-900);
						font-weight: 600;
						font-size: 12px;
						text-transform: uppercase;
						letter-spacing: 0.3px;
					}
					tr:nth-child(even) {
						background-color: #fafcff;
					}
					.pagination {
						display: flex;
						justify-content: center;
						align-items: center;
						gap: 20px;
						margin: 25px 0 30px 0;
						padding-top: 20px;
					}
					.pagination button {
						padding: 8px 20px;
						background: #1e3a5f;
						color: white;
						border: none;
						border-radius: 6px;
						cursor: pointer;
						font-size: 13px;
						font-weight: 500;
						transition: all 0.2s;
					}
					.pagination button:disabled {
						background: #cbd5e1;
						cursor: not-allowed;
					}
					.pagination button:not(:disabled):hover {
						background: #0f2b4a;
						transform: translateY(-1px);
					}
					.pagination .current-page {
						font-weight: 600;
						padding: 6px 16px;
						background: #f1f5f9;
						border-radius: 6px;
						color: #1e3a5f;
					}
					.filter-section {
						background: linear-gradient(180deg, #ffffff 0%, #fbfdff 100%);
						border-radius: 12px;
						margin: 25px 0 20px 0;
						padding: 20px 24px;
						border: 1px solid var(--border);
						box-shadow: 0 8px 20px rgba(30,58,95,0.06);
					}
					.filter-title {
						font-weight: 600;
						color: #1e3a5f;
						margin-bottom: 12px;
						font-size: 14px;
					}
					.filter-buttons {
						display: flex;
						flex-wrap: wrap;
						gap: 12px;
						margin-bottom: 20px;
						padding-bottom: 20px;
						border-bottom: 1px solid #e2e8f0;
					}
					.filter-btn {
						padding: 8px 18px;
						background: #f8fafc;
						border: 1px solid #e2e8f0;
						border-radius: 30px;
						cursor: pointer;
						font-size: 13px;
						transition: all 0.2s;
						text-decoration: none;
						color: #334155;
						display: inline-block;
						font-weight: 500;
					}
					.filter-btn:hover {
						background: #e9ecef;
						border-color: #cbd5e1;
					}
					.filter-btn.active {
						background: #1e3a5f;
						color: white;
						border-color: #1e3a5f;
					}
					.filter-row {
						display: flex;
						flex-wrap: wrap;
						gap: 20px;
						align-items: flex-end;
					}
					.filter-group {
						display: flex;
						flex-direction: column;
						gap: 6px;
					}
					.filter-group label {
						font-size: 12px;
						color: #64748b;
						font-weight: 500;
					}
					.filter-group select {
						padding: 8px 12px;
						border: 1px solid #e2e8f0;
						border-radius: 6px;
						font-size: 13px;
						background: white;
						min-width: 140px;
						outline: none;
					}
					.filter-group select:focus {
						border-color: #93c5fd;
						box-shadow: 0 0 0 3px rgba(147, 197, 253, 0.25);
					}
					.filter-group button {
						padding: 8px 20px;
						background: #1e3a5f;
						color: white;
						border: none;
						border-radius: 6px;
						cursor: pointer;
						font-size: 13px;
						font-weight: 500;
						transition: all 0.2s;
					}
					.filter-group button:hover {
						background: #0f2b4a;
					}
					.filters-bar {
						background: #f8fafc;
						padding: 12px 16px;
						border-radius: 8px;
						margin-top: 20px;
						font-size: 12px;
						border: 1px solid #e2e8f0;
						color: #475569;
					}
					.record-info {
						color: #64748b;
						font-size: 13px;
						margin: 15px 0 10px 0;
						padding: 8px 0;
					}
					.footer {
						text-align: center;
						font-size: 10px;
						color: #90a3bc;
						margin-top: 40px;
						padding-top: 20px;
						border-top: 1px solid var(--border);
					}
					.badge {
						display: inline-block;
						padding: 4px 12px;
						border-radius: 20px;
						font-size: 11px;
						font-weight: 500;
					}
					.badge-synced {
						background-color: #dcfce7;
						color: #166534;
					}
					.badge-pending {
						background-color: #fef9c3;
						color: #854d0e;
					}
					.print-modal {
						position: fixed;
						inset: 0;
						display: flex;
						align-items: center;
						justify-content: center;
						padding: 20px;
						background: rgba(15, 23, 42, 0.28);
						backdrop-filter: blur(2px);
						opacity: 0;
						visibility: hidden;
						pointer-events: none;
						transition: opacity 0.2s ease, visibility 0.2s ease;
						z-index: 9999;
					}
					.print-modal.show {
						opacity: 1;
						visibility: visible;
						pointer-events: auto;
					}
					.print-modal-card {
						width: min(640px, 100%);
						position: relative;
						background: linear-gradient(160deg, #f8fbff 0%, #eef5ff 100%);
						color: #1e293b;
						border: 1px solid #bfdbfe;
						border-radius: 16px;
						padding: 24px 24px 18px 24px;
						box-shadow: 0 18px 40px rgba(30, 58, 95, 0.2);
					}
					.print-modal-title {
						font-size: 16px;
						font-weight: 700;
						text-transform: uppercase;
						letter-spacing: 0.06em;
						color: #1d4ed8;
						margin-bottom: 8px;
						padding-right: 84px;
					}
					.print-modal-text {
						font-size: 18px;
						line-height: 1.45;
						color: #334155;
						margin-bottom: 18px;
						padding-right: 84px;
					}
					.print-modal-logo {
						position: absolute;
						top: 10px;
						right: 10px;
						width: 62px;
						height: 62px;
						border-radius: 14px;
						background: linear-gradient(180deg, #ffffff 0%, #eef5ff 100%);
						border: 1px solid #93c5fd;
						display: flex;
						align-items: center;
						justify-content: center;
						padding: 7px;
						box-shadow: 0 8px 18px rgba(37, 99, 235, 0.18);
					}
					.print-modal-logo img {
						width: 100%;
						height: 100%;
						object-fit: contain;
						filter: saturate(1.05) contrast(1.08);
					}
					.print-modal-actions {
						display: flex;
						justify-content: flex-end;
						gap: 10px;
					}
					.print-modal-btn {
						border: none;
						border-radius: 8px;
						padding: 11px 20px;
						font-size: 18px;
						font-weight: 600;
						cursor: pointer;
					}
					.print-modal-btn.cancel {
						background: #e2e8f0;
						color: #334155;
					}
					.print-modal-btn.accept {
						background: #2563eb;
						color: #fff;
					}
					.print-modal-btn.cancel:hover {
						background: #cbd5e1;
					}
					.print-modal-btn.accept:hover {
						background: #1d4ed8;
					}
					@media print {
						.filter-section, .pagination button, .print-button-container, .history-toggle, .print-modal {
							display: none;
						}
						.history-content {
							display: block !important;
						}
						body {
							padding: 0;
							margin: 0;
							background: white;
						}
						.stat-card {
							background: white;
							border: 1px solid #ddd;
						}
					}
				</style>
			</head>
			<body>
				<div class="report-shell">
				<div class="print-button-container">
					<button onclick="prepararImpresion()" class="print-btn">
						Imprimir / Guardar PDF
					</button>
				</div>
				<div id="printModal" class="print-modal" role="dialog" aria-modal="true" aria-labelledby="printModalTitle">
					<div class="print-modal-card">
						<div class="print-modal-logo">
							<img src="/PI.png" alt="Logo PITZA" />
						</div>
						<div id="printModalTitle" class="print-modal-title">Confirmar impresion</div>
						<div id="printModalText" class="print-modal-text"></div>
						<div class="print-modal-actions">
							<button id="printModalCancel" class="print-modal-btn cancel" type="button">Cancelar</button>
							<button id="printModalAccept" class="print-modal-btn accept" type="button">Aceptar</button>
						</div>
					</div>
				</div>
				
				<div class="header">
					<div class="brand">
						<div class="logo">
							<img src="/PI.png" alt="Logo PITZA" />
						</div>
						<div class="brand-meta">
							<h1>Reporte de Escaneos</h1>
							<p>Sistema Kiosco PITZA</p>
						</div>
					</div>
				</div>
				
				<h2 class="section-title">Resumen General</h2>
				<div class="stats-grid">
					<div class="stat-card">
						<div class="stat-number">${Number(totalScans?.count || 0)}</div>
						<div class="stat-label">Total Escaneos</div>
					</div>
					<div class="stat-card">
						<div class="stat-number">${Number(scansToday?.count || 0)}</div>
						<div class="stat-label">Escaneos Hoy</div>
					</div>
					<div class="stat-card">
						<div class="stat-number">${Number(activeEmployees?.count || 0)}</div>
						<div class="stat-label">Empleados Activos</div>
					</div>
					<div class="stat-card">
						<div class="stat-number">${Number(totalEmployees?.count || 0)}</div>
						<div class="stat-label">Total Empleados</div>
					</div>
				</div>
				
				<h2 class="section-title">Actividad por Día</h2>
				<div style="margin-bottom: 30px;">
					<div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 20px; flex-wrap: wrap; gap: 10px;">
						<p style="color: #64748b; font-size: 12px; margin: 0;">Últimos 7 días</p>
						<div style="display: flex; gap: 15px;">
							<div style="display: flex; align-items: center; gap: 5px;">
								<div style="width: 10px; height: 10px; background: #60a5fa; border-radius: 2px;"></div>
								<span style="font-size: 10px; color: #64748b;">Baja</span>
							</div>
							<div style="display: flex; align-items: center; gap: 5px;">
								<div style="width: 10px; height: 10px; background: #3b82f6; border-radius: 2px;"></div>
								<span style="font-size: 10px; color: #64748b;">Media</span>
							</div>
							<div style="display: flex; align-items: center; gap: 5px;">
								<div style="width: 10px; height: 10px; background: #1e3a5f; border-radius: 2px;"></div>
								<span style="font-size: 10px; color: #64748b;">Alta</span>
							</div>
						</div>
					</div>
					
					<div style="display: flex; flex-direction: column; gap: 16px;">
						${porDia.map(dia => {
							const fechaObj = new Date(dia.fecha);
							const diaSemana = fechaObj.toLocaleDateString("es-MX", { weekday: 'short' }).toUpperCase();
							const diaNumero = fechaObj.getDate();
							const mes = fechaObj.toLocaleDateString("es-MX", { month: 'short' }).toUpperCase();
							const porcentaje = (dia.escaneos / maxEscaneosDia) * 100;
							const barColor = dia.escaneos === 0 ? '#e9ecef' : 
											 dia.escaneos < 5 ? '#60a5fa' : 
											 dia.escaneos < 15 ? '#3b82f6' : '#1e3a5f';
							
							return `
								<div style="display: flex; align-items: center; gap: 16px; padding: 8px 0; border-bottom: 1px solid #f0f2f5;">
									<div style="min-width: 90px;">
										<div style="font-weight: 700; font-size: 14px; color: #1e3a5f;">${diaSemana}</div>
										<div style="font-size: 11px; color: #64748b;">${diaNumero} ${mes}</div>
									</div>
									<div style="flex: 1;">
										<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
											<span style="font-size: 12px; font-weight: 500; color: #475569;">
												${dia.escaneos} ${dia.escaneos === 1 ? 'registro' : 'registros'}
											</span>
											<span style="font-size: 11px; color: #64748b; font-weight: 500;">
												${Math.round(porcentaje)}%
											</span>
										</div>
										<div style="background: #eef2f6; border-radius: 12px; height: 10px; overflow: hidden;">
											<div style="background: ${barColor}; width: ${porcentaje}%; height: 100%; border-radius: 12px;"></div>
										</div>
									</div>
									<div style="min-width: 36px; text-align: center;">
										${dia.escaneos > 0 ? `
											<div style="background: ${barColor}20; padding: 4px; border-radius: 20px; display: inline-flex;">
												<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${barColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
													<path d="M12 8v4l3 3M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/>
												</svg>
											</div>
										` : `
											<div style="background: #f1f5f9; padding: 4px; border-radius: 20px; display: inline-flex;">
												<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
													<circle cx="12" cy="12" r="10"/>
													<line x1="12" y1="8" x2="12" y2="12"/>
													<line x1="12" y1="16" x2="12.01" y2="16"/>
												</svg>
											</div>
										`}
									</div>
								</div>
							`;
						}).join('')}
					</div>
				</div>
				
				<h2 class="section-title">Historial de Escaneos</h2>
				<button id="toggleHistoryBtn" class="history-toggle">▶ Mostrar Historial</button>
				<div id="historyContent" class="history-content">
				
				<div class="filter-section">
					<div class="filter-title">Filtros rápidos</div>
					<div class="filter-buttons">
						<a href="?datePreset=today&pageSize=${pageSize}${employeeCode ? `&employee=${employeeCode}` : ''}" class="filter-btn ${datePreset === 'today' ? 'active' : ''}">Hoy</a>
						<a href="?datePreset=week&pageSize=${pageSize}${employeeCode ? `&employee=${employeeCode}` : ''}" class="filter-btn ${datePreset === 'week' ? 'active' : ''}">Última semana</a>
						<a href="?datePreset=month&pageSize=${pageSize}${employeeCode ? `&employee=${employeeCode}` : ''}" class="filter-btn ${datePreset === 'month' ? 'active' : ''}">Último mes</a>
						<a href="?datePreset=year&pageSize=${pageSize}${employeeCode ? `&employee=${employeeCode}` : ''}" class="filter-btn ${datePreset === 'year' ? 'active' : ''}">Último año</a>
						<a href="/api/export/pdf?pageSize=${pageSize}" class="filter-btn">Todos</a>
					</div>
					<div class="filter-title">Filtros personalizados</div>
					<form method="get" action="/api/export/pdf" id="filterForm" class="filter-row">
						<input type="hidden" name="pageSize" value="${pageSize}" />
						<div class="filter-group">
							<label>Año</label>
							<select name="year">
								<option value="">Todos</option>
								<option value="2024" ${year === "2024" ? "selected" : ""}>2024</option>
								<option value="2025" ${year === "2025" ? "selected" : ""}>2025</option>
								<option value="2026" ${year === "2026" ? "selected" : ""}>2026</option>
							</select>
						</div>
						<div class="filter-group">
							<label>Mes</label>
							<select name="month">
								<option value="">Todos</option>
								<option value="01" ${month === "01" ? "selected" : ""}>Enero</option>
								<option value="02" ${month === "02" ? "selected" : ""}>Febrero</option>
								<option value="03" ${month === "03" ? "selected" : ""}>Marzo</option>
								<option value="04" ${month === "04" ? "selected" : ""}>Abril</option>
								<option value="05" ${month === "05" ? "selected" : ""}>Mayo</option>
								<option value="06" ${month === "06" ? "selected" : ""}>Junio</option>
								<option value="07" ${month === "07" ? "selected" : ""}>Julio</option>
								<option value="08" ${month === "08" ? "selected" : ""}>Agosto</option>
								<option value="09" ${month === "09" ? "selected" : ""}>Septiembre</option>
								<option value="10" ${month === "10" ? "selected" : ""}>Octubre</option>
								<option value="11" ${month === "11" ? "selected" : ""}>Noviembre</option>
								<option value="12" ${month === "12" ? "selected" : ""}>Diciembre</option>
							</select>
						</div>
						<div class="filter-group">
							<label>Día</label>
							<select name="day">
								<option value="">Todos</option>
								${Array.from({length: 31}, (_, i) => i + 1).map(d => `
									<option value="${String(d).padStart(2, '0')}" ${day === String(d).padStart(2, '0') ? "selected" : ""}>${d}</option>
								`).join('')}
							</select>
						</div>
						<div class="filter-group">
							<label>Empleado</label>
							<select name="employee">
								<option value="">Todos</option>
								${empleadosList.map(emp => `
									<option value="${emp.badge_code}" ${employeeCode === emp.badge_code ? "selected" : ""}>${emp.badge_code} - ${emp.name}</option>
								`).join('')}
							</select>
						</div>
						<div class="filter-group">
							<label>&nbsp;</label>
							<button type="submit">Aplicar Filtros</button>
						</div>
						<div class="filter-group">
							<label>&nbsp;</label>
							<a href="/api/export/pdf?pageSize=${pageSize}" style="padding: 8px 20px; background: #6c757d; color: white; text-decoration: none; border-radius: 6px; font-size: 13px; font-weight: 500;">Limpiar</a>
						</div>
					</form>
					<div class="filters-bar">
						<strong>Filtros aplicados:</strong> ${textoFiltros}
					</div>
				</div>
				
				<div class="record-info">
					Mostrando <strong id="recordCount">${scans.length}</strong> de <strong id="totalRecords">${totalRecords}</strong> registros
						${mostrarPaginacion ? `(Página <strong id="currentPage">${safePage}</strong> de <strong id="totalPages">${totalPages}</strong>)` : ''}
				</div>
				
				<div class="table-container">
					<table id="scansTable">
						<thead>
							    <tr>
								<th>No.</th>
								<th>Código</th>
								<th>Nombre</th>
								<th>Fecha y Hora</th>
								<th>Estado</th>
							    </tr>
						</thead>
						<tbody id="tableBody">
							${scans.map((scan, idx) => `
								<tr>
									<td style="text-align: center;">${((safePage - 1) * pageSize) + idx + 1}</td>
									<td>${scan.badge_code}</td>
									<td>${scan.name}</td>
									<td>${new Date(scan.scanned_at).toLocaleString("es-MX", { hour12: false })}</td>
									<td style="text-align: center;">
										<span class="badge ${scan.synced ? 'badge-synced' : 'badge-pending'}">
											${scan.synced ? 'Sincronizado' : 'Pendiente'}
										</span>
									</td>
								</tr>
							`).join('')}
						</tbody>
					</table>
				</div>
				
				${mostrarPaginacion ? `
				<div class="pagination">
					<button id="prevPageBtn" ${safePage <= 1 ? 'disabled' : ''}>◀ Anterior</button>
					<span class="current-page">Página ${safePage} de ${totalPages}</span>
					<button id="nextPageBtn" ${safePage >= totalPages ? 'disabled' : ''}>Siguiente ▶</button>
				</div>
				` : ''}
				</div>
				
				<div class="footer">
					<p>Reporte generado automáticamente por el Sistema Kiosco PITZA</p>
					<p>Total de registros: ${totalRecords} escaneos</p>
				</div>
				</div>
			</body>
			<script>
				const showPagination = ${mostrarPaginacion ? 'true' : 'false'};
				let currentPage = ${safePage};
				let totalPages = ${totalPages};
				let pageSize = ${pageSize};
				let currentFilters = {
					year: ${year ? `"${year}"` : "null"},
					month: ${month ? `"${month}"` : "null"},
					day: ${day ? `"${day}"` : "null"},
					employee: ${employeeCode ? `"${employeeCode}"` : "null"},
					datePreset: ${datePreset ? `"${datePreset}"` : "null"}
				};

				const toggleHistoryBtn = document.getElementById('toggleHistoryBtn');
				const historyContent = document.getElementById('historyContent');
				const printModal = document.getElementById('printModal');
				const printModalText = document.getElementById('printModalText');
				const printModalAccept = document.getElementById('printModalAccept');
				const printModalCancel = document.getElementById('printModalCancel');

				if (toggleHistoryBtn && historyContent) {
					toggleHistoryBtn.addEventListener('click', () => {
						const expanded = historyContent.classList.toggle('show');
						toggleHistoryBtn.textContent = expanded ? '▼ Ocultar Historial' : '▶ Mostrar Historial';
					});
				}

				function prepararImpresion() {
					const resumenFiltros = ${JSON.stringify(textoFiltros)};
					if (printModal && printModalText) {
						printModalText.textContent = 'Se imprimira con estos filtros: ' + resumenFiltros;
						printModal.classList.add('show');
					}
				}

				function cerrarModalImpresion() {
					if (printModal) printModal.classList.remove('show');
				}

				if (printModalCancel) {
					printModalCancel.addEventListener('click', cerrarModalImpresion);
				}

				if (printModalAccept) {
					printModalAccept.addEventListener('click', () => {
						if (historyContent && !historyContent.classList.contains('show')) {
							historyContent.classList.add('show');
						}
						cerrarModalImpresion();
						window.print();
					});
				}

				async function loadPage(page) {
					if (!showPagination) return;
					if (page < 1 || page > totalPages) return;
					
					let url = '/api/export/pdf?page=' + page + '&pageSize=' + pageSize;
					if (currentFilters.year) url += '&year=' + currentFilters.year;
					if (currentFilters.month) url += '&month=' + currentFilters.month;
					if (currentFilters.day) url += '&day=' + currentFilters.day;
					if (currentFilters.employee) url += '&employee=' + currentFilters.employee;
					if (currentFilters.datePreset) url += '&datePreset=' + currentFilters.datePreset;
					
					try {
						const response = await fetch(url);
						const html = await response.text();
						const parser = new DOMParser();
						const doc = parser.parseFromString(html, 'text/html');
						
						const newTableBody = doc.querySelector('#tableBody');
						const newRecordCount = doc.querySelector('#recordCount');
						const newTotalRecords = doc.querySelector('#totalRecords');
						const newCurrentPage = doc.querySelector('#currentPage');
						const newTotalPages = doc.querySelector('#totalPages');
						const newPaginationInfo = doc.querySelector('.pagination .current-page');
						
						if (newTableBody) document.getElementById('tableBody').innerHTML = newTableBody.innerHTML;
						if (newRecordCount) document.getElementById('recordCount').textContent = newRecordCount.textContent;
						if (newTotalRecords) document.getElementById('totalRecords').textContent = newTotalRecords.textContent;
						if (newCurrentPage) document.getElementById('currentPage').textContent = newCurrentPage.textContent;
						if (newTotalPages) document.getElementById('totalPages').textContent = newTotalPages.textContent;
						if (newPaginationInfo) document.querySelector('.pagination .current-page').textContent = newPaginationInfo.textContent;
						
						currentPage = page;
						document.getElementById('prevPageBtn').disabled = (currentPage <= 1);
						document.getElementById('nextPageBtn').disabled = (currentPage >= totalPages);
						
						document.querySelector('.table-container').scrollIntoView({ behavior: 'smooth' });
					} catch (error) {
						console.error('Error al cargar página:', error);
					}
				}

				if (showPagination) {
					document.getElementById('prevPageBtn').addEventListener('click', () => loadPage(currentPage - 1));
					document.getElementById('nextPageBtn').addEventListener('click', () => loadPage(currentPage + 1));
				}
			</script>
			</html>
		`;
		
		return c.html(html);
	} catch (error) {
		console.error("Error al generar PDF:", error);
		return c.json({ error: "Error al generar reporte" }, 500);
	}
});