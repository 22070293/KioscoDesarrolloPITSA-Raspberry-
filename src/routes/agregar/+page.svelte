<script lang="ts">
import { onMount } from "svelte";

let empleados = $state<any[]>([]);
let nuevoCodigo = $state("");
let nuevoNombre = $state("");
let loading = $state(false);
let mensaje = $state("");
let mensajeTipo = $state<"success" | "error">("success");
let busqueda = $state("");
let filtroEstado = $state<"todos" | "activos" | "inactivos">("todos");
let orden = $state<"codigo" | "nombre">("codigo");
let modoClaro = $state(false);
let nuevoPuesto = $state("");
let fotoCredencial = $state<string | null>(null);
let credencialesLocales = $state<Record<string, { puesto: string; foto: string | null }>>({});
let escaneosHistoricos = $state<any[]>([]);
let resumenEscaneos = $state<Record<string, { ultimo_escaneo: string | null; total_escaneos: number; escaneos_hoy: number }>>({});
let notasRH = $state<Record<string, { texto: string; fecha: string }>>({});
let notaRHSeleccionada = $state("");
let fechaNotaSeleccionada = $state("");
let modalAbierto = $state(false);
let empleadoSeleccionado = $state<any | null>(null);
let mostrarPanelRH = $state(false);

// Estados de validación
let validacionCodigo = $state<{ valido: boolean; mensaje: string }>({ valido: false, mensaje: "" });
let validacionNombre = $state<{ valido: boolean; mensaje: string }>({ valido: false, mensaje: "" });
let validacionPuesto = $state<{ valido: boolean; mensaje: string }>({ valido: true, mensaje: "" });

const API_URL = "http://localhost:3000/api";
const CREDENCIALES_STORAGE_KEY = "rh_credenciales_locales";
const NOTAS_RH_STORAGE_KEY = "rh_notas_empleados";

async function cargarEmpleados() {
	try {
		const res = await fetch(`${API_URL}/employees`);
		if (res.ok) {
			empleados = await res.json();
			if (!nuevoCodigo.trim()) {
				prepararNuevoCodigo();
			}
		}
	} catch (e) {
		console.error("Error al cargar empleados:", e);
	}
}

async function cargarEscaneos() {
	try {
		const res = await fetch(`${API_URL}/scans/all?limit=1000`);
		if (!res.ok) return;

		const scans = await res.json();
		escaneosHistoricos = Array.isArray(scans) ? scans : [];
		const hoy = new Date().toISOString().slice(0, 10);
		const resumen: Record<string, { ultimo_escaneo: string | null; total_escaneos: number; escaneos_hoy: number }> = {};

		for (const scan of Array.isArray(scans) ? scans : []) {
			const codigo = String(scan.badge_code ?? "").trim().toUpperCase();
			const fecha = String(scan.scanned_at ?? "").trim();

			if (!codigo || !fecha) continue;

			const actual = resumen[codigo] ?? { ultimo_escaneo: null, total_escaneos: 0, escaneos_hoy: 0 };
			actual.total_escaneos += 1;
			if (!actual.ultimo_escaneo || fecha > actual.ultimo_escaneo) {
				actual.ultimo_escaneo = fecha;
			}
			if (fecha.slice(0, 10) === hoy) {
				actual.escaneos_hoy += 1;
			}
			resumen[codigo] = actual;
		}

		resumenEscaneos = resumen;
	} catch (e) {
		console.error("Error al cargar escaneos:", e);
	}
}

function validarNombre(nombre: string): { valido: boolean; mensaje: string } {
	const trimmed = nombre.trim();
	
	if (!trimmed) {
		return { valido: false, mensaje: "El nombre es requerido" };
	}
	
	if (trimmed.length < 3) {
		return { valido: false, mensaje: "Mínimo 3 caracteres" };
	}
	
	if (trimmed.length > 80) {
		return { valido: false, mensaje: "Máximo 80 caracteres" };
	}
	
	const regex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s\-']+$/;
	if (!regex.test(trimmed)) {
		return { valido: false, mensaje: "Solo letras, espacios, guiones y apóstrofes permitidos" };
	}
	
	if (/\s{2,}/.test(trimmed)) {
		return { valido: false, mensaje: "Sin espacios múltiples" };
	}
	
	return { valido: true, mensaje: "Nombre válido" };
}

function validarCodigo(codigo: string): { valido: boolean; mensaje: string } {
	const trimmed = codigo.trim().toUpperCase();
	
	if (!trimmed) {
		return { valido: false, mensaje: "El código es requerido" };
	}
	
	const regex = /^EMP\d{3}$/;
	if (!regex.test(trimmed)) {
		return { valido: false, mensaje: "Formato: EMP001" };
	}
	
	const existe = empleados.some(emp => emp.badge_code === trimmed);
	if (existe) {
		return { valido: false, mensaje: "Código ya existe" };
	}
	
	return { valido: true, mensaje: "Código disponible" };
}

function validarPuesto(puesto: string): { valido: boolean; mensaje: string } {
	const trimmed = puesto.trim();
	
	if (!trimmed) {
		return { valido: true, mensaje: "" };
	}
	
	if (trimmed.length > 50) {
		return { valido: false, mensaje: "Máximo 50 caracteres" };
	}
	
	if (!/^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s\-/()]+$/.test(trimmed)) {
		return { valido: false, mensaje: "Caracteres no permitidos" };
	}
	
	return { valido: true, mensaje: "" };
}

function manejarCambioNombre() {
	validacionNombre = validarNombre(nuevoNombre);
}

function manejarCambioCodigo() {
	validacionCodigo = validarCodigo(nuevoCodigo);
}

function manejarCambioPuesto() {
	validacionPuesto = validarPuesto(nuevoPuesto);
}

function capitalizarTexto(texto: string): string {
	// Capitalizar cada palabra y manejar correctamente los apóstrofes
	return texto.trim().replace(/\b\w/g, l => l.toUpperCase());
}

function extraerNumeroCodigo(codigo: string): number | null {
	const coincidencia = codigo.trim().toUpperCase().match(/^EMP(\d{3,})$/);
	if (!coincidencia) {
		return null;
	}

	const numero = Number.parseInt(coincidencia[1], 10);
	return Number.isFinite(numero) ? numero : null;
}

function generarSiguienteCodigo(): string {
	const mayorCodigo = empleados.reduce((mayor, emp) => {
		const numero = extraerNumeroCodigo(emp.badge_code ?? "");
		return numero !== null && numero > mayor ? numero : mayor;
	}, 0);

	return `EMP${String(mayorCodigo + 1).padStart(3, "0")}`;
}

function prepararNuevoCodigo() {
	nuevoCodigo = generarSiguienteCodigo();
}

function cargarCredencialesLocales() {
	if (typeof window === "undefined") return;

	try {
		const raw = localStorage.getItem(CREDENCIALES_STORAGE_KEY);
		credencialesLocales = raw ? JSON.parse(raw) : {};
	} catch (error) {
		console.error("Error al cargar credenciales locales:", error);
		credencialesLocales = {};
	}
}

function cargarNotasRH() {
	if (typeof window === "undefined") return;

	try {
		const raw = localStorage.getItem(NOTAS_RH_STORAGE_KEY);
		notasRH = raw ? JSON.parse(raw) : {};
	} catch (error) {
		console.error("Error al cargar notas RH:", error);
		notasRH = {};
	}
}

function guardarNotasRH() {
	if (typeof window === "undefined") return;
	localStorage.setItem(NOTAS_RH_STORAGE_KEY, JSON.stringify(notasRH));
}

function guardarCredencialesLocales() {
	if (typeof window === "undefined") return;
	localStorage.setItem(CREDENCIALES_STORAGE_KEY, JSON.stringify(credencialesLocales));
}

function registrarMetaCredencial(codigo: string, puesto: string, foto: string | null) {
	const clave = codigo.trim().toUpperCase();
	credencialesLocales = {
		...credencialesLocales,
		[clave]: {
			puesto: puesto.trim() || "Empleado",
			foto,
		},
	};
	guardarCredencialesLocales();
}

function obtenerMetaCredencial(codigo: string) {
	return credencialesLocales[codigo.trim().toUpperCase()] ?? null;
}

function obtenerClaveEmpleado(codigo: string) {
	return codigo.trim().toUpperCase();
}

function obtenerResumenEscaneo(codigo: string) {
	return resumenEscaneos[obtenerClaveEmpleado(codigo)] ?? { ultimo_escaneo: null, total_escaneos: 0, escaneos_hoy: 0 };
}

function obtenerNotaRH(codigo: string) {
	const dato = notasRH[obtenerClaveEmpleado(codigo)];
	return dato?.texto ?? "";
}

function obtenerFechaNotaRH(codigo: string) {
	const dato = notasRH[obtenerClaveEmpleado(codigo)];
	return dato?.fecha ?? new Date().toISOString().split('T')[0];
}

function guardarNotaRH(codigo: string, nota: string, fecha: string) {
	const clave = obtenerClaveEmpleado(codigo);
	const limpia = nota.trim();
	const fechaValida = fecha || new Date().toISOString().split('T')[0];

	if (limpia) {
		notasRH = {
			...notasRH,
			[clave]: { texto: limpia, fecha: fechaValida },
		};
	} else {
		const { [clave]: _omit, ...resto } = notasRH;
		notasRH = resto;
	}

	guardarNotasRH();
	mensaje = limpia ? "Nota RH guardada" : "Nota RH eliminada";
	mensajeTipo = "success";
	setTimeout(() => (mensaje = ""), 2200);
}

function formatearFechaEscaneo(valor: string | null) {
	if (!valor) return "Sin acceso";

	const fecha = new Date(valor);
	if (Number.isNaN(fecha.getTime())) return "Sin acceso";

	return fecha.toLocaleString("es-MX", {
		day: "2-digit",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function resumenEscaneoHoy(codigo: string) {
	return obtenerResumenEscaneo(codigo).escaneos_hoy > 0;
}

function contarEmpleadosConEscaneoHoy() {
	return empleados.filter((emp) => resumenEscaneoHoy(emp.badge_code)).length;
}

function contarEscaneosHoy() {
	return Object.values(resumenEscaneos).reduce((total, item) => total + item.escaneos_hoy, 0);
}

function contarEmpleadosSinEscaneoHoy() {
	return Math.max(empleados.length - contarEmpleadosConEscaneoHoy(), 0);
}

function contarSinAccesoHistorico() {
	return empleados.filter((emp) => obtenerResumenEscaneo(emp.badge_code).total_escaneos === 0).length;
}

function obtenerTasaActividadHoy() {
	if (!empleados.length) return 0;
	return Math.round((contarEmpleadosConEscaneoHoy() / empleados.length) * 100);
}

function obtenerGraficaSemanal() {
	const dias: { fecha: string; etiqueta: string; total: number }[] = [];
	const hoy = new Date();

	for (let i = 6; i >= 0; i -= 1) {
		const fecha = new Date(hoy);
		fecha.setDate(hoy.getDate() - i);
		dias.push({
			fecha: fecha.toISOString().slice(0, 10),
			etiqueta: fecha.toLocaleDateString("es-MX", { weekday: "short" }),
			total: 0,
		});
	}

	for (const scan of escaneosHistoricos) {
		const fecha = String(scan?.scanned_at ?? "").slice(0, 10);
		const dia = dias.find((item) => item.fecha === fecha);
		if (dia) dia.total += 1;
	}

	const maximo = Math.max(...dias.map((item) => item.total), 1);
	return dias.map((item) => ({ ...item, porcentaje: Math.round((item.total / maximo) * 100) }));
}

function obtenerTopActividad(cantidad = 5) {
	const top = [...empleados]
		.map((emp) => ({ emp, resumen: obtenerResumenEscaneo(emp.badge_code) }))
		.sort((a, b) => b.resumen.total_escaneos - a.resumen.total_escaneos)
		.slice(0, cantidad);

	const maximo = Math.max(...top.map((item) => item.resumen.total_escaneos), 1);
	return top.map((item) => ({ ...item, porcentaje: Math.round((item.resumen.total_escaneos / maximo) * 100) }));
}

function togglePanelRH() {
	mostrarPanelRH = !mostrarPanelRH;
}

function convertirArchivoADataUrl(archivo: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const lector = new FileReader();
		lector.onload = () => resolve(String(lector.result ?? ""));
		lector.onerror = () => reject(new Error("No se pudo leer la fotografía"));
		lector.readAsDataURL(archivo);
	});
}

async function manejarFotoSeleccionada(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const archivo = input.files?.[0];

	if (!archivo) {
		fotoCredencial = null;
		return;
	}

	try {
		fotoCredencial = await convertirArchivoADataUrl(archivo);
	} catch (error) {
		console.error(error);
		fotoCredencial = null;
	}
}

function escaparXml(valor: string): string {
	return String(valor ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/\"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function obtenerIniciales(nombre: string): string {
	const partes = nombre
		.trim()
		.split(/\s+/)
		.filter(Boolean);

	return partes.slice(0, 2).map((parte) => parte[0]?.toUpperCase() ?? "").join("") || "RH";
}

function formatearNombreCredencial(nombre: string): { linea1: string; linea2: string; tamano: number } {
	const limpio = nombre.trim();
	if (limpio.length <= 24) {
		return { linea1: limpio, linea2: "", tamano: 30 };
	}

	const partes = limpio.split(/\s+/).filter(Boolean);
	let linea1 = "";
	let linea2 = "";

	for (const parte of partes) {
		const candidato = linea1 ? `${linea1} ${parte}` : parte;
		if (candidato.length <= 22 || !linea1) {
			linea1 = candidato;
		} else {
			linea2 = linea2 ? `${linea2} ${parte}` : parte;
		}
	}

	if (!linea2 && linea1.length > 24) {
		const mitad = Math.ceil(linea1.length / 2);
		const corte = linea1.lastIndexOf(" ", mitad);
		if (corte > 0) {
			linea2 = linea1.slice(corte + 1);
			linea1 = linea1.slice(0, corte);
		}
	}

	return {
		linea1,
		linea2,
		tamano: linea2 ? 24 : 30,
	};
}

function colorDeApoyo(codigo: string): string {
	const paleta = ["#1d4ed8", "#0f766e", "#7c3aed", "#b45309", "#dc2626", "#2563eb"];
	const suma = Array.from(codigo).reduce((total, caracter) => total + caracter.charCodeAt(0), 0);
	return paleta[suma % paleta.length];
}

function generarBarcodeSvg(codigo: string): string {
	const base = codigo.trim().toUpperCase();
	const hash = Array.from(base).reduce((total, caracter) => total + caracter.charCodeAt(0), 0);
	let barras = "";
	let posicion = 0;

	for (let indice = 0; indice < 24; indice += 1) {
		const ancho = 2 + ((hash + indice * 7) % 3);
		const alto = 54 + ((hash + indice * 11) % 14);
		const gap = 2;
		if (indice % 2 === 0) {
			barras += `<rect x="${posicion}" y="${72 - alto}" width="${ancho}" height="${alto}" fill="#0f172a" />`;
		}
		posicion += ancho + gap;
	}

	return `
		<svg xmlns="http://www.w3.org/2000/svg" width="290" height="92" viewBox="0 0 290 92">
			<rect width="290" height="92" fill="#ffffff" />
			${barras}
			<text x="145" y="88" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" letter-spacing="4" fill="#0f172a">${escaparXml(base)}</text>
		</svg>
	`;
}

function generarCredencialSvg(
	empleado: { badge_code: string; name: string },
	opciones: { puesto?: string; foto?: string | null } = {},
) {
	const meta = obtenerMetaCredencial(empleado.badge_code);
	const puesto = opciones.puesto ?? meta?.puesto ?? "Empleado";
	const foto = opciones.foto ?? meta?.foto ?? null;
	const iniciales = obtenerIniciales(empleado.name);
	const nombreFormateado = formatearNombreCredencial(empleado.name);
	const color = colorDeApoyo(empleado.badge_code);
	const fechaEmision = new Date().toLocaleDateString("es-MX");
	const fotoBloque = foto
		? `<image href="${escaparXml(foto)}" x="100" y="100" width="180" height="180" preserveAspectRatio="xMidYMid slice" clip-path="url(#fotoClip)" />`
		: `<rect x="100" y="100" width="180" height="180" rx="18" fill="${color}20" /><text x="190" y="205" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="800" fill="${color}">${escaparXml(iniciales)}</text>`;
	const logoEmpresa = `<image href="/PITZA-LOGO.jpg" x="18" y="18" width="36" height="36" preserveAspectRatio="xMidYMid meet" />`;
	const nombreSvg = nombreFormateado.linea2
		? `<text x="20" y="336" font-family="Arial, Helvetica, sans-serif" font-size="${nombreFormateado.tamano}" font-weight="500" fill="#0f172a">
			<tspan x="20" dy="0">${escaparXml(nombreFormateado.linea1)}</tspan>
			<tspan x="20" dy="32">${escaparXml(nombreFormateado.linea2)}</tspan>
		</text>`
		: `<text x="20" y="344" font-family="Arial, Helvetica, sans-serif" font-size="${nombreFormateado.tamano}" font-weight="500" fill="#0f172a">${escaparXml(nombreFormateado.linea1)}</text>`;
	const yPuesto = nombreFormateado.linea2 ? 402 : 390;
	const yId = nombreFormateado.linea2 ? 452 : 438;
	const yLinea = nombreFormateado.linea2 ? 474 : 460;
	const yBarcode = nombreFormateado.linea2 ? 500 : 486;
	const yPie = nombreFormateado.linea2 ? 598 : 586;

	return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
		<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600">
			<defs>
				<clipPath id="fotoClip"><rect x="100" y="100" width="180" height="180" rx="18" /></clipPath>
			</defs>
			<rect width="400" height="600" fill="#ffffff" />
			<rect width="400" height="80" fill="#1e3a5f" />
			${logoEmpresa}
			<text x="22" y="34" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="700" fill="#ffffff">PITZA</text>
			<text x="378" y="34" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#ffffff">Emisión: ${escaparXml(fechaEmision)}</text>
			${fotoBloque}
			<rect x="100" y="100" width="180" height="180" rx="18" fill="none" stroke="#1e3a5f" stroke-width="4" />
			${nombreSvg}
			<text x="20" y="${yPuesto}" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#7c7c7c">${escaparXml(puesto)}</text>
			<text x="20" y="${yId}" font-family="Arial, Helvetica, sans-serif" font-size="24" fill="#0f172a">ID: ${escaparXml(empleado.badge_code.toUpperCase())}</text>
			<line x1="20" y1="${yLinea}" x2="380" y2="${yLinea}" stroke="#c4c4c4" stroke-width="2" />
			<g transform="translate(55 ${yBarcode})">${generarBarcodeSvg(empleado.badge_code)}</g>
			<text x="20" y="${yPie}" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#7c7c7c">© PITZA - Credencial de Acceso</text>
		</svg>
	`)}`;
}

function imprimirCredencial(empleado: { badge_code: string; name: string }) {
	const credencial = generarCredencialSvg(empleado);
	const ventana = window.open("", "_blank", "width=920,height=1100");

	if (!ventana) {
		mensaje = "No se pudo abrir la ventana de impresión";
		mensajeTipo = "error";
		return;
	}

	ventana.document.write(`
		<!DOCTYPE html>
		<html>
			<head>
				<meta charset="UTF-8" />
				<title>Credencial ${escaparXml(empleado.badge_code)}</title>
				<style>
					body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; }
					img { width: 400px; height: auto; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.2); }
					@media print { body { background: white; } img { box-shadow: none; } }
				</style>
			</head>
			<body>
				<img src="${credencial}" alt="Credencial de ${escaparXml(empleado.name)}" />
			</body>
		</html>
	`);
	ventana.document.close();
	ventana.focus();
	setTimeout(() => {
		ventana.print();
	}, 100);
}

function normalizarTexto(texto: string): string {
	return texto
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}

function obtenerEmpleadosFiltrados() {
	const termino = normalizarTexto(busqueda.trim());

	return [...empleados]
		.filter((emp) => {
			const cumpleEstado =
				filtroEstado === "todos"
					? true
					: filtroEstado === "activos"
						? !!emp.active
						: !emp.active;

			if (!cumpleEstado) return false;
			if (!termino) return true;

			const codigo = normalizarTexto(emp.badge_code ?? "");
			const nombre = normalizarTexto(emp.name ?? "");
			return codigo.includes(termino) || nombre.includes(termino);
		})
		.sort((a, b) => {
			if (orden === "nombre") {
				return String(a.name ?? "").localeCompare(String(b.name ?? ""), "es");
			}
			return String(a.badge_code ?? "").localeCompare(String(b.badge_code ?? ""), "es");
		});
}

function contarActivos() {
	return empleados.filter((emp) => !!emp.active).length;
}

function contarInactivos() {
	return empleados.filter((emp) => !emp.active).length;
}

function limpiarFiltros() {
	busqueda = "";
	filtroEstado = "todos";
	orden = "codigo";
}

function escaparHTML(valor: string) {
	return String(valor ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function etiquetaFiltroEstado() {
	if (filtroEstado === "activos") return "Solo activos";
	if (filtroEstado === "inactivos") return "Solo inactivos";
	return "Todos";
}

function toggleModo() {
	modoClaro = !modoClaro;
	localStorage.setItem("rh_theme", modoClaro ? "light" : "dark");
}

function exportarExcel() {
	const filas = obtenerEmpleadosFiltrados();
	if (!filas.length) {
		mensaje = "No hay datos para exportar";
		mensajeTipo = "error";
		setTimeout(() => (mensaje = ""), 2500);
		return;
	}

	const fecha = new Date();
	const fechaReporte = fecha.toLocaleString("es-MX", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit"
	});

	const filasHtml = filas
		.map((emp, index) => {
			const estado = emp.active ? "Activo" : "Inactivo";
			const estadoClase = emp.active ? "estado-ok" : "estado-off";
			const filaClase = emp.active ? "fila-ok" : "fila-off";
			const resumen = obtenerResumenEscaneo(emp.badge_code);
			const puesto = obtenerMetaCredencial(emp.badge_code)?.puesto ?? "Sin puesto";
			const nota = obtenerNotaRH(emp.badge_code) || "Sin nota";
			return `
				<tr class="${filaClase}">
					<td>${index + 1}</td>
					<td>${escaparHTML(emp.badge_code)}</td>
					<td>${escaparHTML(emp.name)}</td>
					<td>${escaparHTML(puesto)}</td>
					<td>${escaparHTML(formatearFechaEscaneo(resumen.ultimo_escaneo))}</td>
					<td>${resumen.escaneos_hoy > 0 ? "Sí" : "No"}</td>
					<td>${resumen.total_escaneos}</td>
					<td>${resumen.escaneos_hoy}</td>
					<td>${escaparHTML(nota)}</td>
					<td><span class="estado ${estadoClase}">${estado}</span></td>
				</tr>
			`;
		})
		.join("");

	const htmlExcel = `
		<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
			<head>
				<meta charset="UTF-8" />
				<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Empleados RH</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
				<style>
					body { font-family: Segoe UI, Calibri, Arial, sans-serif; color: #0f172a; background: #f3f7ff; }
					.banner { background: linear-gradient(90deg, #1d4ed8 0%, #0f172a 62%, #0b1229 100%); color: #fff; padding: 18px 20px; border-radius: 12px; margin-bottom: 14px; }
					.brand { font-size: 24px; font-weight: 800; font-style: italic; letter-spacing: 0.5px; }
					.subtitle { font-size: 12px; opacity: 0.92; margin-top: 4px; }
					.meta { width: 100%; border-collapse: collapse; margin: 8px 0 14px 0; }
					.meta td { border: 1px solid #c7d3ea; padding: 8px; font-size: 12px; }
					.meta .k { background: #dbe8ff; color: #12327a; font-weight: 700; width: 180px; }
					table.data { width: 100%; border-collapse: collapse; table-layout: fixed; }
					table.data th { background: #1e3a8a; color: #fff; text-align: left; padding: 10px; font-size: 12px; border: 1px solid #183170; }
					table.data td { border: 1px solid #cfd8ec; padding: 9px 10px; font-size: 12px; }
					table.data th:nth-child(1), table.data td:nth-child(1) { width: 44px; text-align: center; }
					table.data th:nth-child(2), table.data td:nth-child(2) { width: 110px; }
					table.data th:nth-child(3), table.data td:nth-child(3) { width: 280px; }
					table.data th:nth-child(4), table.data td:nth-child(4) { width: 150px; }
					table.data th:nth-child(5), table.data td:nth-child(5) { width: 140px; text-align: center; }
					table.data th:nth-child(6), table.data td:nth-child(6) { width: 90px; text-align: center; }
					table.data th:nth-child(7), table.data td:nth-child(7) { width: 90px; text-align: center; }
					table.data th:nth-child(8), table.data td:nth-child(8) { width: 280px; }
					table.data th:nth-child(9), table.data td:nth-child(9) { width: 100px; text-align: center; }
					table.data tr:nth-child(odd) td { background: #ffffff; }
					table.data tr:nth-child(even) td { background: #f3f7ff; }
					table.data tr:hover td { background: #ebf2ff; }
					.fila-ok td { background-color: #eefdf4 !important; }
					.fila-off td { background-color: #fff1f2 !important; }
					.estado { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
					.estado-ok { background: #16a34a; color: #ffffff; border: 1px solid #15803d; }
					.estado-off { background: #dc2626; color: #ffffff; border: 1px solid #b91c1c; }
				</style>
			</head>
			<body>
				<div class="banner">
					<div class="brand">PITSA | Recursos Humanos</div>
					<div class="subtitle">Reporte operativo de credenciales de personal</div>
				</div>

				<table class="meta">
					<tr><td class="k">Fecha de reporte</td><td>${escaparHTML(fechaReporte)}</td></tr>
					<tr><td class="k">Filtro estado</td><td>${escaparHTML(etiquetaFiltroEstado())}</td></tr>
					<tr><td class="k">Búsqueda aplicada</td><td>${escaparHTML(busqueda.trim() || "Sin búsqueda")}</td></tr>
					<tr><td class="k">Registros exportados</td><td>${filas.length}</td></tr>
					<tr><td class="k">Escaneos hoy</td><td>${contarEscaneosHoy()}</td></tr>
					<tr><td class="k">Empleados con escaneo hoy</td><td>${contarEmpleadosConEscaneoHoy()}</td></tr>
				</table>

				<table class="data">
					<thead>
						<tr>
							<th>#</th>
							<th>Código</th>
							<th>Nombre</th>
							<th>Puesto</th>
							<th>Último escaneo</th>
							<th>Hoy</th>
							<th>Total</th>
							<th>Hoy accesos</th>
							<th>Nota RH</th>
							<th>Estado</th>
						</tr>
					</thead>
					<tbody>${filasHtml}</tbody>
				</table>
			</body>
		</html>
	`;

	const blob = new Blob(["\uFEFF" + htmlExcel], { type: "application/vnd.ms-excel;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `reporte_rh_${new Date().toISOString().slice(0, 10)}.xls`;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);

	mensaje = "Reporte Excel generado correctamente";
	mensajeTipo = "success";
	setTimeout(() => (mensaje = ""), 2500);
}

async function agregarEmpleado() {
	// Validar código
	const codigoValidacion = validarCodigo(nuevoCodigo);
	if (!codigoValidacion.valido) {
		mensaje = codigoValidacion.mensaje;
		mensajeTipo = "error";
		setTimeout(() => mensaje = "", 3000);
		return;
	}
	
	// Validar nombre
	const nombreValidacion = validarNombre(nuevoNombre);
	if (!nombreValidacion.valido) {
		mensaje = nombreValidacion.mensaje;
		mensajeTipo = "error";
		setTimeout(() => mensaje = "", 3000);
		return;
	}
	
	// Capitalizar nombre
	const nombreCapitalizado = capitalizarTexto(nuevoNombre);
	const codigoFormateado = nuevoCodigo.trim().toUpperCase();
	
	loading = true;
	try {
		const res = await fetch(`${API_URL}/employees`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				badge_code: codigoFormateado,
				name: nombreCapitalizado,
				active: true
			})
		});
		
		const data = await res.json();
		
		if (res.ok) {
			mensaje = `${nombreCapitalizado} - Credencial generada exitosamente`;
			mensajeTipo = "success";
			registrarMetaCredencial(codigoFormateado, nuevoPuesto, fotoCredencial);
			nuevoCodigo = "";
			nuevoNombre = "";
			nuevoPuesto = "";
			fotoCredencial = null;
			cargarEmpleados();
				cargarEscaneos();
		} else {
			mensaje = data.error || "Error al agregar empleado";
			mensajeTipo = "error";
		}
	} catch (e) {
		mensaje = "Error de conexión con el servidor";
		mensajeTipo = "error";
		console.error(e);
	} finally {
		loading = false;
		setTimeout(() => mensaje = "", 4000);
	}
}

async function toggleEmpleado(badge_code: string, activo: boolean) {
	try {
		const res = await fetch(`${API_URL}/employees/${badge_code}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ active: activo ? 0 : 1 })
		});
		
		const data = await res.json();
		
		if (res.ok) {
			mensaje = `Empleado ${activo ? "desactivado" : "activado"} correctamente`;
			mensajeTipo = "success";
			cargarEmpleados();
				cargarEscaneos();
		} else {
			mensaje = data.error || "Error al actualizar estado";
			mensajeTipo = "error";
		}
	} catch (e) {
		mensaje = "Error de conexión al actualizar";
		mensajeTipo = "error";
		console.error(e);
	}
	setTimeout(() => mensaje = "", 3000);
}

async function eliminarEmpleado(badge_code: string, nombre: string) {
	if (confirm(`¿Eliminar a ${nombre}?\n\nEsta acción no se puede deshacer.`)) {
		try {
			const res = await fetch(`${API_URL}/employees/${badge_code}`, {
				method: "DELETE"
			});
			
			const data = await res.json();
			
			if (res.ok) {
				mensaje = `${nombre} - Eliminado del sistema`;
				mensajeTipo = "success";
				cargarEmpleados();
				cargarEscaneos();
			} else {
				mensaje = data.error || "Error al eliminar empleado";
				mensajeTipo = "error";
			}
		} catch (e) {
			mensaje = "Error de conexión al eliminar";
			mensajeTipo = "error";
			console.error(e);
		}
		setTimeout(() => mensaje = "", 3000);
	}
}

function volverAlKiosco() {
	window.location.href = "/";
}

function abrirModalCredencial(empleado: any) {
	empleadoSeleccionado = empleado;
	notaRHSeleccionada = obtenerNotaRH(empleado.badge_code);
	fechaNotaSeleccionada = obtenerFechaNotaRH(empleado.badge_code);
	modalAbierto = true;
}

function cerrarModal() {
	modalAbierto = false;
	empleadoSeleccionado = null;
	notaRHSeleccionada = "";
}

function guardarNotaModal() {
	if (!empleadoSeleccionado) return;
	guardarNotaRH(empleadoSeleccionado.badge_code, notaRHSeleccionada, fechaNotaSeleccionada);
}

function imprimirDelModal() {
	if (empleadoSeleccionado) {
		imprimirCredencial(empleadoSeleccionado);
		cerrarModal();
	}
}

onMount(() => {
	const tema = localStorage.getItem("rh_theme");
	modoClaro = tema === "light";
	cargarCredencialesLocales();
		cargarNotasRH();
	cargarEmpleados();
		cargarEscaneos();
	prepararNuevoCodigo();
});
</script>

<div class={`min-h-screen p-6 transition-colors duration-300 ${modoClaro
	? "text-slate-900 bg-[radial-gradient(circle_at_top_left,_#60a5fa33,_transparent_30%),linear-gradient(180deg,#eef4ff_0%,#e6efff_55%,#dfe9fb_100%)]"
	: "text-white bg-[radial-gradient(circle_at_top_left,_#1e3a8a33,_transparent_30%),linear-gradient(180deg,#07122b_0%,#08142f_45%,#0a1733_100%)]"}`}>
	<div class="max-w-[1500px] mx-auto">
		<div class="flex flex-wrap justify-between items-center mb-6 gap-4">
			<div class="flex items-center gap-3">
				<div class={`w-10 h-10 rounded-lg overflow-hidden border ${modoClaro ? "bg-white border-slate-300" : "bg-white/95 border-white/40"}`}>
					<img src="/PI.png" alt="Logo PITZA" class="w-full h-full object-contain p-1" />
				</div>
				<div>
					<div class="text-xl font-bold">RH • Control de Credenciales</div>
					<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>Sistema PITZA</p>
				</div>
			</div>

			<button
				onclick={toggleModo}
				class={`w-10 h-10 rounded-full border shadow-sm transition-all duration-200 flex items-center justify-center hover:-translate-y-0.5 hover:shadow-md ${modoClaro ? "bg-slate-800 text-amber-300 border-slate-700 hover:bg-slate-700" : "bg-white text-slate-900 border-slate-200 hover:bg-slate-50"}`}
				title={modoClaro ? "Modo oscuro" : "Modo claro"}
			>
				{#if modoClaro}
					<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>
					</svg>
				{:else}
					<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9"/>
					</svg>
				{/if}
			</button>
		</div>
	
		{#if mensaje}
			<div class="fixed top-4 right-4 z-50 animate-pulse">
				<div class={`px-6 py-3 rounded-lg shadow-lg text-white ${mensajeTipo === "success" ? "bg-green-600" : "bg-red-600"}`}>
					{mensaje}
				</div>
			</div>
		{/if}

		<div class="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-6">
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Total</p>
				<p class="text-xl font-bold mt-1">{empleados.length}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Activos</p>
				<p class="text-xl font-bold text-green-500 mt-1">{contarActivos()}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Inactivos</p>
				<p class="text-xl font-bold text-red-500 mt-1">{contarInactivos()}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Mostrando</p>
				<p class="text-xl font-bold text-blue-500 mt-1">{obtenerEmpleadosFiltrados().length}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Escaneos hoy</p>
				<p class="text-xl font-bold text-cyan-500 mt-1">{contarEscaneosHoy()}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Con escaneo hoy</p>
				<p class="text-xl font-bold text-emerald-500 mt-1">{contarEmpleadosConEscaneoHoy()}</p>
			</div>
			<div class={`rounded-lg p-3 border text-center ${modoClaro ? "bg-white/85 border-slate-300" : "bg-slate-800/50 border-slate-700"}`}>
				<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-400"}`}>Sin escaneo hoy</p>
				<p class="text-xl font-bold text-amber-500 mt-1">{contarEmpleadosSinEscaneoHoy()}</p>
			</div>
		</div>

		<!-- Formulario de Agregación -->
		<div class={`rounded-lg p-5 border mb-6 shadow-[0_12px_30px_rgba(2,6,23,0.25)] ${modoClaro ? "bg-white/90 border-slate-300" : "bg-[#1d2a44d9] border-blue-200/15"}`}>
			<h2 class="text-lg font-bold mb-4">Nuevo Empleado</h2>
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
				<!-- Código -->
				<div>
					<div class="flex gap-2 mb-1">
						<input 
							type="text" 
							bind:value={nuevoCodigo} 
							oninput={manejarCambioCodigo}
							placeholder="Código" 
							class={`flex-1 border rounded px-3 py-2 text-sm uppercase font-mono transition ${validacionCodigo.valido || !nuevoCodigo ? (modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60") : "border-red-500 bg-red-50/20"}`} 
						/>
						<button type="button" onclick={prepararNuevoCodigo} class={`px-3 py-2 rounded-lg text-sm font-semibold transition-all duration-200 shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 ${modoClaro ? "bg-gradient-to-br from-slate-700 to-slate-900 text-white border border-slate-600 hover:from-slate-600 hover:to-slate-800" : "bg-gradient-to-br from-slate-100 to-white text-slate-900 border border-slate-200 hover:from-white hover:to-slate-50"}`}>
							Auto
						</button>
					</div>
					{#if nuevoCodigo}
						<p class={`text-xs ${validacionCodigo.valido ? "text-green-600" : "text-red-600"}`}>
							{validacionCodigo.mensaje}
						</p>
					{:else}
						<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Formato: EMP###</p>
					{/if}
				</div>

				<!-- Nombre -->
				<div>
					<input 
						type="text" 
						bind:value={nuevoNombre} 
						oninput={manejarCambioNombre}
						placeholder="Nombre completo" 
						class={`w-full border rounded px-3 py-2 text-sm transition ${validacionNombre.valido || !nuevoNombre ? (modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60") : "border-red-500 bg-red-50/20"}`} 
					/>
					{#if nuevoNombre}
						<p class={`text-xs mt-1 ${validacionNombre.valido ? "text-green-600" : "text-red-600"}`}>
							{validacionNombre.mensaje}
						</p>
					{:else}
						<p class={`text-xs mt-1 ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Mínimo 3 caracteres</p>
					{/if}
				</div>

				<!-- Puesto -->
				<div>
					<input 
						type="text" 
						bind:value={nuevoPuesto} 
						oninput={manejarCambioPuesto}
						placeholder="Puesto (opcional)" 
						class={`w-full border rounded px-3 py-2 text-sm transition ${validacionPuesto.valido ? (modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60") : "border-red-500 bg-red-50/20"}`} 
					/>
					{#if nuevoPuesto}
						<p class={`text-xs mt-1 ${validacionPuesto.valido ? "text-green-600" : "text-red-600"}`}>
							{validacionPuesto.mensaje || "Puesto válido"}
						</p>
					{:else}
						<p class={`text-xs mt-1 ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Opcional</p>
					{/if}
				</div>

				<!-- Foto -->
				<div>
					<input 
						type="file" 
						accept="image/*" 
						onchange={manejarFotoSeleccionada} 
						class={`w-full border rounded px-3 py-2 text-sm ${modoClaro ? "bg-white border-slate-300 file:bg-slate-800 file:text-white file:border-0 file:px-2 file:py-1 file:rounded file:cursor-pointer" : "bg-slate-700/90 border-slate-500/60"}`} 
					/>
					<p class={`text-xs mt-1 ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>{fotoCredencial ? "✓ Cargada" : "Opcional"}</p>
				</div>

				<!-- Botón Guardar -->
				<div class="flex flex-col">
					<button 
						onclick={agregarEmpleado} 
						disabled={loading || !validacionCodigo.valido || !validacionNombre.valido || !validacionPuesto.valido}
						class="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-500 disabled:cursor-not-allowed text-white disabled:opacity-50 px-4 py-2 rounded-lg font-semibold border border-emerald-700/40 shadow-sm transition-colors duration-200"
					>
						{loading ? "Guardando..." : "Guardar"}
					</button>
					{#if validacionCodigo.valido && validacionNombre.valido}
						<p class="text-xs mt-1 text-green-600 font-semibold">✓ Listo para guardar</p>
					{:else}
						<p class={`text-xs mt-1 ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Completa los campos</p>
					{/if}
				</div>
			</div>
		</div>

		<!-- Lista de Empleados -->
		<div class={`rounded-lg p-6 border shadow-[0_12px_30px_rgba(2,6,23,0.25)] ${modoClaro ? "bg-white/90 border-slate-300" : "bg-[#1d2a44d9] border-blue-200/15"}`}>
			<div class="flex items-center justify-between mb-4 gap-3 flex-wrap">
				<div>
					<h2 class="text-lg font-bold">Gestión de Trabajadores ({obtenerEmpleadosFiltrados().length})</h2>
					<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>Control operativo de credenciales y personal</p>
				</div>
				<div class="flex gap-2 flex-wrap">
					<button onclick={togglePanelRH} class={`text-xs px-3 py-2 rounded-lg border transition-colors duration-200 shadow-sm ${modoClaro ? "bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900" : "bg-slate-800 hover:bg-slate-700 border-slate-600 text-white"}`}>
						Resumen RH
					</button>
					<button onclick={exportarExcel} class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg transition-colors duration-200 shadow-sm border border-blue-700/30">Exportar Excel</button>
				</div>
			</div>

			<div class="grid grid-cols-1 md:grid-cols-3 gap-2 mb-4">
				<input
					type="text"
					bind:value={busqueda}
					placeholder="Buscar por código o nombre..."
					class={`border rounded px-3 py-2 text-sm ${modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60"}`}
				/>
				<select bind:value={filtroEstado} class={`border rounded px-3 py-2 text-sm ${modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60"}`}>
					<option value="todos">Todos los estados</option>
					<option value="activos">Solo activos</option>
					<option value="inactivos">Solo inactivos</option>
				</select>
				<select bind:value={orden} class={`border rounded px-3 py-2 text-sm ${modoClaro ? "bg-white border-slate-300" : "bg-slate-700/90 border-slate-500/60"}`}>
					<option value="codigo">Ordenar por código</option>
					<option value="nombre">Ordenar por nombre</option>
				</select>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead class={modoClaro ? "border-b border-slate-300 bg-slate-50" : "border-b border-slate-600 bg-slate-900/30"}>
						<tr class={`text-left font-semibold ${modoClaro ? "text-slate-700" : "text-slate-300"}`}>
							<th class="pb-3 pr-3 w-8">#</th>
							<th class="pb-3 w-24">Código</th>
							<th class="pb-3">Nombre / RH</th>
							<th class="pb-3 w-40">Último chequeo</th>
							<th class="pb-3 w-20">Hoy</th>
							<th class="pb-3 w-72">Nota RH</th>
							<th class="pb-3 w-20">Estado</th>
							<th class="pb-3">Acciones</th>
						</tr>
					</thead>
					<tbody>
						{#each obtenerEmpleadosFiltrados() as emp, index}
							{@const resumen = obtenerResumenEscaneo(emp.badge_code)}
							<tr class={`border-b transition-colors ${modoClaro ? "border-slate-200 hover:bg-sky-50/50" : "border-slate-700/70 hover:bg-white/5"}`}>
								<td class={`py-2 pr-3 text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>{index + 1}</td>
								<td class="py-2 font-mono font-semibold">{emp.badge_code}</td>
								<td class="py-2">
									<div class="font-medium">{emp.name}</div>
									<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>
										{obtenerMetaCredencial(emp.badge_code)?.puesto ?? "Sin puesto asignado"}
									</p>
								</td>
								<td class={`py-2 text-xs ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>
									<div class="font-semibold">{formatearFechaEscaneo(resumen.ultimo_escaneo)}</div>
									{#if resumen.ultimo_escaneo}
										<div class={`mt-1 text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>
											{resumen.ultimo_escaneo.slice(11, 16)}
										</div>
									{/if}
								</td>
								<td class="py-2">
									<span class={`px-2 py-1 rounded text-xs font-semibold text-white inline-block ${resumen.escaneos_hoy > 0 ? "bg-emerald-600" : "bg-slate-500"}`}>
										{resumen.escaneos_hoy > 0 ? "Sí" : "No"}
									</span>
									<div class={`mt-1 text-[11px] ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>
										{resumen.escaneos_hoy > 0 ? `${resumen.escaneos_hoy} hoy` : "Sin acceso hoy"}
									</div>
								</td>
								<td class="py-2 align-top">
									<div class={`text-xs leading-5 line-clamp-2 ${modoClaro ? "text-slate-600" : "text-slate-300"}`} title={obtenerNotaRH(emp.badge_code)}>
										{#if obtenerNotaRH(emp.badge_code)}
											<span>{obtenerNotaRH(emp.badge_code)}</span>
											<br>
											<span class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>📅 {obtenerFechaNotaRH(emp.badge_code)}</span>
										{:else}
											Sin nota
										{/if}
									</div>
								</td>
								<td class="py-2">
									<span class={`px-2 py-1 rounded text-xs font-semibold text-white inline-block ${emp.active ? "bg-green-600" : "bg-red-600"}`}>
										{emp.active ? "Activo" : "Inactivo"}
									</span>
								</td>
								<td class="py-2">
									<div class="flex gap-1">
											<button type="button" onclick={() => abrirModalCredencial(emp)} class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded-lg transition-colors duration-200 shadow-sm border border-blue-700/30">
											Ficha
										</button>
											<button onclick={() => toggleEmpleado(emp.badge_code, emp.active)} class="text-xs bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg transition-colors duration-200 shadow-sm border border-amber-700/30">
											{emp.active ? "Pausar" : "Activar"}
										</button>
											<button onclick={() => eliminarEmpleado(emp.badge_code, emp.name)} class="text-xs bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg transition-colors duration-200 shadow-sm border border-red-700/30">
											Eliminar
										</button>
									</div>
								</td>
							</tr>
						{:else}
							<tr>
									<td colspan="8" class={`py-8 text-center ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>
									No hay empleados que coincidan con los filtros
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</div>
</div>

{#if modalAbierto && empleadoSeleccionado}
	<div class="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4" onclick={cerrarModal}>
		<div class={`rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden ${modoClaro ? "bg-white text-slate-900" : "bg-slate-800 text-slate-100"}`} onclick={(e) => e.stopPropagation()}>
			<div class={`p-6 border-b ${modoClaro ? "border-slate-200 bg-slate-50" : "border-slate-700 bg-slate-900"}`}>
				<div class="flex items-center justify-between gap-4">
					<div>
						<h3 class="font-bold text-2xl">{empleadoSeleccionado.name}</h3>
						<p class={`text-base ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>{empleadoSeleccionado.badge_code}</p>
					</div>
					<button type="button" onclick={cerrarModal} class={`px-3 py-2 rounded-lg transition ${modoClaro ? "hover:bg-slate-200" : "hover:bg-slate-700"}`}>
						✕
					</button>
				</div>
			</div>

			<div class="p-6 grid gap-4 grid-cols-1 md:grid-cols-[0.8fr_1.2fr]">
				<div class="flex flex-col items-center">
					<img
						src={generarCredencialSvg(empleadoSeleccionado)}
						alt={`Credencial de ${empleadoSeleccionado.name}`}
						class="w-full rounded-lg border-2 mb-4 max-w-xs"
					/>
					<button
						type="button"
						onclick={imprimirDelModal}
							class="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-xl transition-colors duration-200 shadow-sm border border-blue-700/30 text-base"
					>
						Imprimir Credencial
					</button>
				</div>

				<div class={`rounded-lg border p-5 ${modoClaro ? "border-slate-200 bg-slate-50" : "border-slate-700 bg-slate-900/40"}`}>
					<h4 class={`font-bold mb-4 text-lg ${modoClaro ? "text-slate-900" : "text-slate-100"}`}>Resumen RH</h4>
					<div class="grid grid-cols-2 gap-3 mb-5">
						<div class={`rounded-lg p-3 ${modoClaro ? "bg-white border border-slate-200" : "bg-slate-800 border border-slate-700 text-slate-100"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-300"}`}>Último escaneo</p>
							<p class={`font-semibold text-sm mt-1 ${modoClaro ? "text-slate-900" : "text-slate-100"}`}>{formatearFechaEscaneo(obtenerResumenEscaneo(empleadoSeleccionado.badge_code).ultimo_escaneo)}</p>
						</div>
						<div class={`rounded-lg p-3 ${modoClaro ? "bg-white border border-slate-200" : "bg-slate-800 border border-slate-700 text-slate-100"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-300"}`}>Escaneos hoy</p>
							<p class={`font-semibold text-sm mt-1 ${modoClaro ? "text-slate-900" : "text-slate-100"}`}>{obtenerResumenEscaneo(empleadoSeleccionado.badge_code).escaneos_hoy}</p>
						</div>
						<div class={`rounded-lg p-3 ${modoClaro ? "bg-white border border-slate-200" : "bg-slate-800 border border-slate-700 text-slate-100"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-300"}`}>Total accesos</p>
							<p class={`font-semibold text-sm mt-1 ${modoClaro ? "text-slate-900" : "text-slate-100"}`}>{obtenerResumenEscaneo(empleadoSeleccionado.badge_code).total_escaneos}</p>
						</div>
						<div class={`rounded-lg p-3 ${modoClaro ? "bg-white border border-slate-200" : "bg-slate-800 border border-slate-700 text-slate-100"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-300"}`}>Hoy</p>
							<p class={`font-semibold text-sm mt-1 ${modoClaro ? "text-slate-900" : "text-slate-100"}`}>{resumenEscaneoHoy(empleadoSeleccionado.badge_code) ? "Sí escaneó" : "Sin escaneo"}</p>
						</div>
					</div>

					<label class={`block text-base font-bold mb-3 ${modoClaro ? "text-slate-900" : "text-slate-100"}`} for="nota-rh">📝 Nota RH</label>
					<div class="mb-3 grid grid-cols-1 gap-2">
					<div>
						<label class={`block text-sm font-medium mb-1 ${modoClaro ? "text-slate-700" : "text-slate-300"}`} for="fecha-nota">📅 Fecha</label>
						<input
							type="date"
							id="fecha-nota"
							bind:value={fechaNotaSeleccionada}
							class={`w-full rounded-lg border px-3 py-2 text-base ${modoClaro ? "bg-white border-slate-300" : "bg-slate-800 border-slate-600 text-slate-100"}`}
						/>
					</div>
				</div>
				<textarea
					id="nota-rh"
					bind:value={notaRHSeleccionada}
					rows="5"
					placeholder="Escribe una observación, pendiente o seguimiento del empleado..."
					class={`w-full rounded-lg border px-3 py-2 text-base resize-y ${modoClaro ? "bg-white border-slate-300" : "bg-slate-800 border-slate-600 text-slate-100 placeholder:text-slate-400"}`}
				></textarea>
				<div class="flex gap-2 mt-4">
						<button
							type="button"
							onclick={guardarNotaModal}
							class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 rounded-xl transition-colors duration-200 shadow-sm border border-emerald-700/30 text-base"
						>
							Guardar nota
						</button>
						<button
							type="button"
							onclick={() => {
								notaRHSeleccionada = "";
								guardarNotaModal();
							}}
							class={`px-4 py-2 rounded-xl transition-colors duration-200 text-base font-semibold shadow-sm border ${modoClaro ? "bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-300" : "bg-slate-700 hover:bg-slate-600 text-white border-slate-600"}`}
						>
							Limpiar
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}

{#if mostrarPanelRH}
	<div class="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onclick={togglePanelRH}>
		<div class={`w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden ${modoClaro ? "bg-white text-slate-900" : "bg-slate-900 text-slate-100"}`} onclick={(e) => e.stopPropagation()}>
			<div class={`p-5 border-b ${modoClaro ? "border-slate-200 bg-slate-50" : "border-slate-700 bg-slate-950"}`}>
				<div class="flex items-center justify-between gap-4">
					<div>
						<h3 class="text-xl font-bold">Resumen RH</h3>
						<p class={`text-sm ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>Métricas derivadas de empleados y escaneos existentes</p>
					</div>
					<button type="button" onclick={togglePanelRH} class={`px-3 py-2 rounded-lg border transition-colors duration-200 ${modoClaro ? "bg-white hover:bg-slate-100 border-slate-300" : "bg-slate-800 hover:bg-slate-700 border-slate-600"}`}>
						Cerrar
					</button>
				</div>
			</div>

			<div class="p-5 grid gap-4 lg:grid-cols-3">
				<div class={`rounded-xl border p-4 ${modoClaro ? "bg-slate-50 border-slate-200" : "bg-slate-800/60 border-slate-700"}`}>
					<div class="flex items-center justify-between mb-4">
						<div>
							<h4 class="font-bold">Actividad semanal</h4>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Escaneos por día</p>
						</div>
						<span class={`text-xs px-2 py-1 rounded-full border ${modoClaro ? "bg-white border-slate-200" : "bg-slate-900 border-slate-700"}`}>{escaneosHistoricos.length} total</span>
					</div>
					<div class="flex items-end gap-2 h-44">
						{#each obtenerGraficaSemanal() as dia}
							<div class="flex-1 flex flex-col items-center justify-end gap-2 h-full">
								<div class={`w-full rounded-t-lg ${dia.total > 0 ? "bg-blue-600" : "bg-slate-400/40"}`} style={`height: ${Math.max(dia.porcentaje, 8)}%; min-height: 8px;`}></div>
								<p class={`text-[11px] uppercase font-semibold ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>{dia.etiqueta}</p>
								<p class={`text-xs ${modoClaro ? "text-slate-600" : "text-slate-300"}`}>{dia.total}</p>
							</div>
						{/each}
					</div>
				</div>

				<div class={`rounded-xl border p-4 ${modoClaro ? "bg-slate-50 border-slate-200" : "bg-slate-800/60 border-slate-700"}`}>
					<div class="flex items-center justify-between mb-4">
						<div>
							<h4 class="font-bold">Top actividad</h4>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Empleados con más accesos</p>
						</div>
						<span class={`text-xs px-2 py-1 rounded-full border ${modoClaro ? "bg-white border-slate-200" : "bg-slate-900 border-slate-700"}`}>{obtenerTasaActividadHoy()}% hoy</span>
					</div>
					<div class="space-y-3">
						{#each obtenerTopActividad() as item}
							<div>
								<div class="flex items-center justify-between mb-1 text-xs gap-3">
									<span class={`font-medium ${modoClaro ? "text-slate-700" : "text-slate-200"}`}>{item.emp.name}</span>
									<span class={modoClaro ? "text-slate-500" : "text-slate-400"}>{item.resumen.total_escaneos}</span>
								</div>
								<div class={`h-2 rounded-full overflow-hidden ${modoClaro ? "bg-slate-200" : "bg-slate-700"}`}>
									<div class="h-full rounded-full bg-blue-600" style={`width: ${item.porcentaje}%`}></div>
								</div>
							</div>
						{/each}
					</div>
				</div>

				<div class={`rounded-xl border p-4 ${modoClaro ? "bg-slate-50 border-slate-200" : "bg-slate-800/60 border-slate-700"}`}>
					<h4 class="font-bold mb-4">Resumen rápido</h4>
					<div class="grid gap-3">
						<div class={`p-3 rounded-lg border ${modoClaro ? "bg-white border-slate-200" : "bg-slate-900/50 border-slate-700"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Sin acceso histórico</p>
							<p class="text-lg font-bold mt-1">{contarSinAccesoHistorico()}</p>
						</div>
						<div class={`p-3 rounded-lg border ${modoClaro ? "bg-white border-slate-200" : "bg-slate-900/50 border-slate-700"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Escaneos hoy</p>
							<p class="text-lg font-bold mt-1">{contarEscaneosHoy()}</p>
						</div>
						<div class={`p-3 rounded-lg border ${modoClaro ? "bg-white border-slate-200" : "bg-slate-900/50 border-slate-700"}`}>
							<p class={`text-xs ${modoClaro ? "text-slate-500" : "text-slate-400"}`}>Empleados con acceso hoy</p>
							<p class="text-lg font-bold mt-1">{contarEmpleadosConEscaneoHoy()}</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}