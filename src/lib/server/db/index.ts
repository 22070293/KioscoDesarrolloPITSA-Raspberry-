import Database from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";

export interface Database {
	employees: {
		id: string;
		badge_code: string;
		name: string;
		active: number; // SQLite usa 0/1 para boolean
		created_at: string;
		updated_at: string;
	};
	scans: {
		id: string;
		employee_id: string;
		scanned_at: string;
		synced: number;
		created_at: string;
	};
	sync_log: {
		id: string;
		synced_at: string;
		batch_size: number;
		success: number;
		error_message: string | null;
	};
}

const db = new Database("kiosco.db");
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export const dbClient = new Kysely<Database>({
	dialect: new SqliteDialect({ database: db }),
});

export { db };