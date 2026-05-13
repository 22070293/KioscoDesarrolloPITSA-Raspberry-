<script lang="ts">
import { onMount } from 'svelte';

let isDark = $state(false);

function tieneCookieAuth() {
	return document.cookie
		.split(';')
		.some((cookie) => cookie.trim().startsWith('panel_auth=1'));
}

function toggleTheme() {
	isDark = !isDark;
	localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

function cerrarSesion() {
	localStorage.removeItem("panel_auth");
	localStorage.removeItem("panel_user");
	document.cookie = 'panel_auth=; Path=/; Max-Age=0; SameSite=Strict';
	window.location.href = "/login";
}

// Estado del panel
let escaneos = $state<any[]>([]);
let empleados = $state<any[]>([]);
let estadisticas = $state({
	totalEscaneos: 0,
	escaneosHoy: 0,
	empleadosActivos: 0,
	empleadosInactivos: 0,
	pendientesSincronizar: 0,
	estadoKiosco: "offline",
	ultimoEscaneo: null,
	ultimaSincronizacion: null
});

let loading = $state(true);
let mensaje = $state("");
let exportando = $state(false);

// URL del backend
const API_URL = "http://localhost:3000/api";

// Intervalos
let intervalEscaneos: ReturnType<typeof setInterval> | null = null;
let intervalEmpleados: ReturnType<typeof setInterval> | null = null;
let intervalEstadisticas: ReturnType<typeof setInterval> | null = null;

// Cargar escaneos recientes
async function cargarEscaneos() {
	try {
		const res = await fetch(`${API_URL}/recent`);
		if (res.ok) {
			escaneos = await res.json();
		}
	} catch (e) {
		console.error("Error cargando escaneos:", e);
	}
}

// Cargar empleados
async function cargarEmpleados() {
	try {
		const res = await fetch(`${API_URL}/employees`);
		if (res.ok) {
			const data = await res.json();
			empleados = data;
			estadisticas.empleadosActivos = data.filter((e: any) => e.active === 1).length;
			estadisticas.empleadosInactivos = data.filter((e: any) => e.active === 0).length;
		}
	} catch (e) {
		console.error("Error cargando empleados:", e);
	}
}

// Cargar estadísticas
async function cargarEstadisticas() {
	try {
		// Estado del kiosco
		const healthRes = await fetch(`${API_URL}/health`);
		estadisticas.estadoKiosco = healthRes.ok ? "online" : "offline";
		
		// Escaneos pendientes
		const pendingRes = await fetch(`${API_URL}/pending`);
		if (pendingRes.ok) {
			const data = await pendingRes.json();
			estadisticas.pendientesSincronizar = data.count;
		}
		
		// Total de escaneos
		const scansRes = await fetch(`${API_URL}/scans/count`);
		if (scansRes.ok) {
			const data = await scansRes.json();
			estadisticas.totalEscaneos = data.count;
		}
		
		// Escaneos de hoy
		const hoyRes = await fetch(`${API_URL}/scans/today`);
		if (hoyRes.ok) {
			const data = await hoyRes.json();
			estadisticas.escaneosHoy = data.count;
		}
		
		// Último escaneo
		if (escaneos.length > 0) {
			estadisticas.ultimoEscaneo = escaneos[0].scanned_at;
		}
		
	} catch (e) {
		console.error("Error cargando estadísticas:", e);
	}
}

async function cargarTodo() {
	loading = true;
	await Promise.all([
		cargarEscaneos(),
		cargarEmpleados(),
		cargarEstadisticas()
	]);
	loading = false;
}

function formatearFecha(fecha: string) {
	if (!fecha) return "---";
	const d = new Date(fecha);
	return d.toLocaleString("es-MX", {
		hour12: false,
		hour: "2-digit",
		minute: "2-digit",
		day: "2-digit",
		month: "2-digit"
	});
}

function formatearHoraRelativa(fecha: string) {
	if (!fecha) return "---";
	const d = new Date(fecha);
	const ahora = new Date();
	const diffMs = ahora.getTime() - d.getTime();
	const diffMin = Math.floor(diffMs / 60000);
	
	if (diffMin < 1) return "ahora mismo";
	if (diffMin < 60) return `hace ${diffMin} min`;
	if (diffMin < 1440) return `hace ${Math.floor(diffMin / 60)} horas`;
	return `hace ${Math.floor(diffMin / 1440)} días`;
}

// Función para exportar PDF
async function exportarPDF() {
	if (exportando) return;
	exportando = true;
	try {
		window.open('/api/export/pdf', '_blank');
		setTimeout(() => {
			exportando = false;
		}, 1000);
	} catch (e) {
		console.error("Error al exportar:", e);
		exportando = false;
	}
}

function limpiarIntervalos() {
	if (intervalEscaneos) clearInterval(intervalEscaneos);
	if (intervalEmpleados) clearInterval(intervalEmpleados);
	if (intervalEstadisticas) clearInterval(intervalEstadisticas);
	intervalEscaneos = null;
	intervalEmpleados = null;
	intervalEstadisticas = null;
}

onMount(() => {
	const auth = localStorage.getItem('panel_auth');
	const authCookie = tieneCookieAuth();
	if (!auth || auth !== 'true' || !authCookie) {
		window.location.href = '/login';
		return;
	}

	const savedTheme = localStorage.getItem('theme');
	isDark = savedTheme === 'dark';

	cargarTodo();
	intervalEscaneos = setInterval(cargarEscaneos, 5000);
	intervalEmpleados = setInterval(cargarEmpleados, 10000);
	intervalEstadisticas = setInterval(cargarEstadisticas, 5000);

	return () => {
		limpiarIntervalos();
	};
});
</script>

<div class="panel-root" class:dark={isDark} class:light={!isDark}>
	<header class="panel-header">
		<div class="panel-title-wrap">
			<h1>Panel de Control</h1>
			<p>Monitoreo en tiempo real del kiosco</p>
		</div>
		<div class="panel-actions">
			<button class="theme-btn" onclick={toggleTheme} title="Cambiar tema">
				{#if isDark}
					<svg fill="none" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
						<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
					</svg>
				{:else}
					<svg fill="none" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
						<circle cx="12" cy="12" r="5"/>
						<line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
						<line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
						<line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
						<line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
					</svg>
				{/if}
			</button>
			<button
				onclick={exportarPDF}
				disabled={exportando}
				class="btn btn-report"
			>
				<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
					<polyline points="7 10 12 15 17 10"/>
					<line x1="12" x2="12" y1="15" y2="3"/>
				</svg>
				{exportando ? 'Generando...' : 'Reporte PDF'}
			</button>
			<button onclick={cerrarSesion} class="btn btn-logout">
				<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
					<polyline points="16 17 21 12 16 7"/>
					<line x1="21" x2="9" y1="12" y2="12"/>
				</svg>
				Salir
			</button>
		</div>
	</header>

	<main class="panel-main">
		<div class="grid-cards">
			<div class="panel-card">
				<div class="card-head">
					<div class="card-label">Estado del Kiosco</div>
					<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="icon-muted">
						<circle cx="12" cy="12" r="10"/>
						<line x1="12" x2="12" y1="8" y2="12"/>
						<line x1="12" x2="12.01" y1="16" y2="16"/>
					</svg>
				</div>
				<div class="status-line">
					<div class={`dot ${estadisticas.estadoKiosco === 'online' ? 'dot-online' : 'dot-offline'}`}></div>
					<span class="stat-big capitalize">{estadisticas.estadoKiosco}</span>
				</div>
			</div>

			<div class="panel-card">
				<div class="card-head">
					<div class="card-label">Total Escaneos</div>
					<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="icon-blue">
						<path d="M3 3v16a2 2 0 0 0 2 2h16"/>
						<path d="m7 15 3-3 2 2 4-4"/>
					</svg>
				</div>
				<div class="stat-big text-blue">{estadisticas.totalEscaneos}</div>
			</div>

			<div class="panel-card">
				<div class="card-head">
					<div class="card-label">Escaneos Hoy</div>
					<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="icon-green">
						<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
						<line x1="16" x2="16" y1="2" y2="6"/>
						<line x1="8" x2="8" y1="2" y2="6"/>
						<line x1="3" x2="21" y1="10" y2="10"/>
					</svg>
				</div>
				<div class="stat-big text-green">{estadisticas.escaneosHoy}</div>
			</div>

			<div class="panel-card">
				<div class="card-head">
					<div class="card-label">Pendientes</div>
					<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class={estadisticas.pendientesSincronizar > 0 ? 'icon-yellow' : 'icon-green'}>
						<circle cx="12" cy="12" r="10"/>
						<path d="M12 6v6l4 2"/>
					</svg>
				</div>
				<div class={`stat-big ${estadisticas.pendientesSincronizar > 0 ? 'text-yellow' : 'text-green'}`}>
					{estadisticas.pendientesSincronizar}
				</div>
			</div>
		</div>

		<div class="grid-columns">
			<div class="panel-card panel-card-lg">
				<div class="section-head">
					<div class="icon-pill icon-pill-blue">
						<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M12 20v-6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2Z"/>
							<path d="M18 20v-6a2 2 0 0 0-2-2h-6"/>
							<path d="M22 20v-6a2 2 0 0 0-2-2h-6"/>
							<circle cx="12" cy="5" r="3"/>
						</svg>
					</div>
					<h2>Últimos Escaneos</h2>
				</div>
				<div class="list-wrap custom-scrollbar">
					{#if escaneos.length === 0}
						<div class="empty-state">
							<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
								<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>
							</svg>
							<p>Sin escaneos recientes</p>
						</div>
					{:else}
						{#each escaneos as scan}
							<div class="list-item">
								<div>
									<p class="item-title">{scan.name}</p>
									<p class="item-sub">{formatearFecha(scan.scanned_at)}</p>
								</div>
								<div class="item-time">{formatearHoraRelativa(scan.scanned_at)}</div>
							</div>
						{/each}
					{/if}
				</div>
			</div>

			<div class="panel-card panel-card-lg">
				<div class="section-head section-head-between">
					<div class="section-head">
						<div class="icon-pill icon-pill-green">
							<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
								<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
								<circle cx="12" cy="7" r="4"/>
							</svg>
						</div>
						<h2>Empleados</h2>
					</div>
					<div class="tag-wrap">
						<span class="tag tag-active">Activos: {estadisticas.empleadosActivos}</span>
						<span class="tag tag-inactive">Inactivos: {estadisticas.empleadosInactivos}</span>
					</div>
				</div>
				<div class="list-wrap custom-scrollbar">
					{#if empleados.length === 0}
						<div class="empty-state">
							<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
								<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
								<circle cx="9" cy="7" r="4"/>
								<path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
								<path d="M16 3.13a4 4 0 0 1 0 7.75"/>
							</svg>
							<p>No hay empleados registrados</p>
						</div>
					{:else}
						{#each empleados as emp}
							<div class="list-item">
								<div>
									<div class="item-sub mono">{emp.badge_code}</div>
									<div class="item-title">{emp.name}</div>
								</div>
								<span class={`tag ${emp.active ? 'tag-active' : 'tag-inactive'}`}>
									{emp.active ? 'Activo' : 'Inactivo'}
								</span>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		</div>

		<div class="grid-footer">
			<div class="panel-card mini-card">
				<div class="card-label">Último Escaneo</div>
				<div class="mini-value">{estadisticas.ultimoEscaneo ? formatearHoraRelativa(estadisticas.ultimoEscaneo) : '---'}</div>
			</div>

			<div class="panel-card mini-card">
				<div class="card-label">Total Empleados</div>
				<div class="mini-value text-blue">{empleados.length}</div>
			</div>

			<div class="panel-card mini-card">
				<div class="card-label">Última Actualización</div>
				<div class="mini-value mono">{new Date().toLocaleTimeString('es-MX', { hour12: false })}</div>
			</div>
		</div>
	</main>
</div>

<style>
	.panel-root {
		min-height: 100vh;
		font-family: 'DM Sans', sans-serif;
		transition: background 0.25s ease, color 0.25s ease;
	}

	.light {
		background: radial-gradient(circle at top right, #e7f0ff 0%, #f6f9ff 42%, #f3f7fc 100%);
		color: #0f172a;
		--header-bg: linear-gradient(90deg, #f9fbff 0%, #edf4ff 100%);
		--header-border: #dbeafe;
		--text-main: #0f172a;
		--text-muted: #64748b;
		--card-bg: #f9fbff;
		--card-border: #dbeafe;
		--card-hover-border: #93c5fd;
		--item-bg: #f3f8ff;
		--item-hover: #eaf2ff;
		--icon-blue: #2563eb;
		--icon-green: #16a34a;
		--icon-yellow: #ca8a04;
		--btn-ghost-bg: #eaf2ff;
		--btn-ghost-color: #1e3a8a;
		--scroll-track: #e2e8f0;
		--scroll-thumb: #93c5fd;
		--scroll-thumb-hover: #60a5fa;
	}

	.dark {
		background: #0f172a;
		color: #f8fafc;
		--header-bg: linear-gradient(90deg, #1e293b 0%, #0f172a 100%);
		--header-border: rgba(255, 255, 255, 0.06);
		--text-main: #f8fafc;
		--text-muted: #94a3b8;
		--card-bg: #1e293b;
		--card-border: rgba(255, 255, 255, 0.06);
		--card-hover-border: rgba(255, 255, 255, 0.14);
		--item-bg: #2a3a4f;
		--item-hover: #33475e;
		--icon-blue: #60a5fa;
		--icon-green: #4ade80;
		--icon-yellow: #facc15;
		--btn-ghost-bg: rgba(255, 255, 255, 0.05);
		--btn-ghost-color: #cbd5e1;
		--scroll-track: #1e293b;
		--scroll-thumb: #3b4a5c;
		--scroll-thumb-hover: #4a5a6e;
	}

	.panel-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 1.25rem 2rem;
		background: var(--header-bg);
		border-bottom: 1px solid var(--header-border);
		gap: 1rem;
	}

	.panel-title-wrap h1 {
		font-size: 1.9rem;
		font-weight: 700;
		letter-spacing: -0.02em;
		color: var(--text-main);
	}

	.panel-title-wrap p {
		color: var(--text-muted);
		font-size: 0.9rem;
		margin-top: 0.25rem;
	}

	.panel-actions {
		display: flex;
		gap: 0.65rem;
		align-items: center;
	}

	.theme-btn {
		width: 40px;
		height: 40px;
		border-radius: 999px;
		border: 1px solid var(--card-border);
		background: var(--card-bg);
		color: var(--text-muted);
		display: grid;
		place-items: center;
		cursor: pointer;
		transition: transform 0.2s ease;
	}

	.theme-btn:hover {
		transform: scale(1.04);
	}

	.theme-btn svg {
		width: 18px;
		height: 18px;
		stroke: currentColor;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.86rem;
		font-weight: 700;
		padding: 0.65rem 1rem;
		border-radius: 0.75rem;
		border: none;
		cursor: pointer;
		transition: transform 0.2s ease, opacity 0.2s ease;
	}

	.btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.btn:active {
		transform: scale(0.98);
	}

	.btn-report {
		background: linear-gradient(180deg, #3b82f6 0%, #2563eb 100%);
		color: #ffffff;
	}

	.btn-report:hover {
		background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%);
	}

	.btn-logout {
		background: #e11d48;
		color: #ffffff;
	}

	.btn-logout:hover {
		background: #be123c;
	}

	.panel-main {
		padding: 2rem;
	}

	.grid-cards {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.panel-card {
		background: var(--card-bg);
		border: 1px solid var(--card-border);
		border-radius: 1rem;
		padding: 1.25rem;
		transition: border-color 0.2s ease;
	}

	.panel-card:hover {
		border-color: var(--card-hover-border);
	}

	.panel-card-lg {
		padding: 1.4rem;
	}

	.card-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 0.75rem;
	}

	.card-label {
		font-size: 0.82rem;
		color: var(--text-muted);
		font-weight: 600;
	}

	.stat-big {
		font-size: 2rem;
		font-weight: 800;
		line-height: 1.1;
	}

	.status-line {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}

	.dot {
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 999px;
	}

	.dot-online {
		background: #22c55e;
		box-shadow: 0 0 8px #22c55e;
	}

	.dot-offline {
		background: #ef4444;
		animation: pulse 1.6s infinite;
	}

	@keyframes pulse {
		0% { opacity: 1; }
		50% { opacity: 0.5; }
		100% { opacity: 1; }
	}

	.icon-muted { color: var(--text-muted); }
	.icon-blue { color: var(--icon-blue); }
	.icon-green { color: var(--icon-green); }
	.icon-yellow { color: var(--icon-yellow); }
	.text-blue { color: var(--icon-blue); }
	.text-green { color: var(--icon-green); }
	.text-yellow { color: var(--icon-yellow); }

	.grid-columns {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1rem;
	}

	.section-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 1rem;
	}

	.section-head-between {
		justify-content: space-between;
	}

	.section-head h2 {
		font-size: 1.15rem;
		font-weight: 700;
	}

	.icon-pill {
		width: 2rem;
		height: 2rem;
		border-radius: 0.6rem;
		display: grid;
		place-items: center;
	}

	.icon-pill-blue {
		background: color-mix(in oklab, var(--icon-blue) 20%, transparent);
		color: var(--icon-blue);
	}

	.icon-pill-green {
		background: color-mix(in oklab, var(--icon-green) 20%, transparent);
		color: var(--icon-green);
	}

	.tag-wrap {
		display: flex;
		gap: 0.5rem;
		font-size: 0.76rem;
	}

	.tag {
		padding: 0.3rem 0.55rem;
		border-radius: 999px;
		font-size: 0.76rem;
		font-weight: 700;
	}

	.tag-active {
		background: color-mix(in oklab, #22c55e 18%, transparent);
		color: #22c55e;
	}

	.tag-inactive {
		background: color-mix(in oklab, #ef4444 18%, transparent);
		color: #ef4444;
	}

	.list-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		max-height: 24rem;
		overflow-y: auto;
	}

	.list-item {
		background: var(--item-bg);
		border-radius: 0.8rem;
		padding: 0.9rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		transition: background 0.2s ease;
	}

	.list-item:hover {
		background: var(--item-hover);
	}

	.item-title {
		font-weight: 700;
	}

	.item-sub {
		font-size: 0.75rem;
		color: var(--text-muted);
		margin-top: 0.15rem;
	}

	.item-time {
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--icon-blue);
	}

	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 3rem 0;
		opacity: 0.45;
		color: var(--text-muted);
	}

	.empty-state p {
		margin-top: 0.7rem;
		font-size: 0.86rem;
	}

	.grid-footer {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem;
		margin-top: 1rem;
	}

	.mini-card {
		padding: 1rem 1.1rem;
	}

	.mini-value {
		font-size: 1.05rem;
		font-weight: 700;
		margin-top: 0.35rem;
	}

	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace;
	}

	.custom-scrollbar::-webkit-scrollbar {
		width: 4px;
	}
	.custom-scrollbar::-webkit-scrollbar-track {
		background: var(--scroll-track);
		border-radius: 10px;
	}
	.custom-scrollbar::-webkit-scrollbar-thumb {
		background: var(--scroll-thumb);
		border-radius: 10px;
	}
	.custom-scrollbar::-webkit-scrollbar-thumb:hover {
		background: var(--scroll-thumb-hover);
	}

	@media (max-width: 1200px) {
		.grid-cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.grid-columns {
			grid-template-columns: 1fr;
		}

		.grid-footer {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 768px) {
		.panel-header {
			flex-direction: column;
			align-items: flex-start;
			padding: 1rem 1rem;
		}

		.panel-actions {
			width: 100%;
			flex-wrap: wrap;
		}

		.panel-main {
			padding: 1rem;
		}

		.grid-cards {
			grid-template-columns: 1fr;
		}
	}
</style>