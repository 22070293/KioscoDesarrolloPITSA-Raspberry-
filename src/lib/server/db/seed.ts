import { db, dbClient } from "./index";
import { randomUUID } from "crypto";

export async function seedEmployees() {
	// Verificar si ya hay datos
	const count = db.prepare("SELECT COUNT(*) as count FROM employees").get() as { count: number };

	if (count.count > 0) {
		console.log("📦 Empleados ya existen, omitiendo seed");
		return;
	}

	const employees = [
		{ badge_code: "EMP001", name: "Ana García" },
		{ badge_code: "EMP002", name: "Luis Martínez" },
		{ badge_code: "EMP003", name: "Carmen Rodríguez" },
		{ badge_code: "EMP004", name: "José López" },
		{ badge_code: "EMP005", name: "María Fernández" },
	];

	const now = new Date().toISOString();

	for (const emp of employees) {
		await dbClient
			.insertInto("employees")
			.values({
				id: randomUUID(),
				badge_code: emp.badge_code,
				name: emp.name,
				active: 1,
				created_at: now,
				updated_at: now,
			})
			.execute();
	}

	console.log(`✅ Seed completado: ${employees.length} empleados insertados`);
}