import { db } from "./index";

export async function runMigrations() {
	// Crear tabla employees
	db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      badge_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

	// Crear tabla scans
	db.exec(`
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      scanned_at TEXT NOT NULL,
      synced INTEGER NOT NULL DEFAULT 0 CHECK (synced IN (0, 1)),
      created_at TEXT NOT NULL,
      FOREIGN KEY (employee_id) REFERENCES employees(id)
    )
  `);

	// Crear tabla sync_log
	db.exec(`
    CREATE TABLE IF NOT EXISTS sync_log (
      id TEXT PRIMARY KEY,
      synced_at TEXT NOT NULL,
      batch_size INTEGER NOT NULL,
      success INTEGER NOT NULL CHECK (success IN (0, 1)),
      error_message TEXT
    )
  `);

	// Tabla de auditoria para semantica de negocio que no queda en el grafo relacional
	db.exec(`
    CREATE TABLE IF NOT EXISTS log_auditoria (
      id TEXT PRIMARY KEY,
      tabla_afectada TEXT NOT NULL,
      id_registro_afectado TEXT NOT NULL,
      accion TEXT NOT NULL,
      fecha_hora TEXT NOT NULL,
      detalle TEXT
    )
  `);

	// Triggers de auditoria y consistencia
	db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_employees_updated_at
    AFTER UPDATE ON employees
    FOR EACH ROW
    WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE employees
      SET updated_at = datetime('now')
      WHERE id = NEW.id;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_scans_audit_insert
    AFTER INSERT ON scans
    FOR EACH ROW
    BEGIN
      INSERT INTO log_auditoria (
        id,
        tabla_afectada,
        id_registro_afectado,
        accion,
        fecha_hora,
        detalle
      ) VALUES (
        lower(hex(randomblob(16))),
        'scans',
        NEW.id,
        'INSERT',
        datetime('now'),
        'Se registro un nuevo escaneo'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS trg_employees_audit_update
    AFTER UPDATE ON employees
    FOR EACH ROW
    BEGIN
      INSERT INTO log_auditoria (
        id,
        tabla_afectada,
        id_registro_afectado,
        accion,
        fecha_hora,
        detalle
      ) VALUES (
        lower(hex(randomblob(16))),
        'employees',
        NEW.id,
        'UPDATE',
        datetime('now'),
        'Se actualizo un empleado'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS trg_sync_log_audit_insert
    AFTER INSERT ON sync_log
    FOR EACH ROW
    BEGIN
      INSERT INTO log_auditoria (
        id,
        tabla_afectada,
        id_registro_afectado,
        accion,
        fecha_hora,
        detalle
      ) VALUES (
        lower(hex(randomblob(16))),
        'sync_log',
        NEW.id,
        'INSERT',
        datetime('now'),
        'Se registro un evento de sincronizacion'
      );
    END;
  `);

	// Crear índices
	db.exec(`
    CREATE INDEX IF NOT EXISTS idx_scans_synced ON scans(synced);
    CREATE INDEX IF NOT EXISTS idx_scans_employee_id ON scans(employee_id);
    CREATE INDEX IF NOT EXISTS idx_employees_badge_code ON employees(badge_code);
  CREATE INDEX IF NOT EXISTS idx_sync_log_synced_at ON sync_log(synced_at);
  CREATE INDEX IF NOT EXISTS idx_sync_log_success ON sync_log(success);
    CREATE INDEX IF NOT EXISTS idx_log_auditoria_fecha_hora ON log_auditoria(fecha_hora);
  `);

	console.log("✅ Migraciones completadas");
}