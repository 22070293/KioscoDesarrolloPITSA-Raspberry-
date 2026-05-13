<script lang="ts">
	// ==================== ESTADO DEL KIOSCO ====================
	let estado = $state<"idle" | "loading" | "success" | "error">("idle");
	let nombre = $state("");
	let horaEscaneo = $state("");
	let fechaEscaneo = $state("");
	let input = $state("");
	let inputRef = $state<HTMLInputElement | null>(null);
	let ultimosEscaneos = $state<{ nombre: string; fecha: string; hora: string }[]>([]);
	let lastScanTime = $state(0);
	let isProcessing = $state(false);
	let lastProcessedCode = $state("");
	let motivoError = $state("");
	let detalleError = $state("");
	let manualTyping = $state(false);
	let scanTimeout: ReturnType<typeof setTimeout> | null = null;

	// ==================== ESTADO DE RED Y RELOJ ====================
	let horaActual = $state("");
	let fechaActual = $state("");
	let estadoRed = $state<"online" | "offline" | "checking">("checking");
	let mqttEstado = $state<"connected" | "disconnected" | "unknown">("unknown");
	let escaneosPendientes = $state(0);

	// ==================== MODAL ADMIN ====================
	let mostrarModalAdmin = $state(false);
	let contrasenaAdmin = $state("");
	let errorContrasena = $state("");

	// ==================== TIMERS ====================
	let timeoutId: ReturnType<typeof setTimeout> | null = null;
	let relojInterval: ReturnType<typeof setInterval> | null = null;
	let healthInterval: ReturnType<typeof setInterval> | null = null;
	let focusInterval: ReturnType<typeof setInterval> | null = null;

	// ==================== CONSTANTES ====================
	const API_URL = "http://localhost:3000/api";
	const DEBOUNCE_MS = 1000;
	const SCAN_DELAY_MS = 150;

	// ==================== FUNCIONES ====================
	function actualizarReloj() {
		const ahora = new Date();
		horaActual = ahora.toLocaleTimeString("es-MX", { hour12: false });
		fechaActual = ahora.toLocaleDateString("es-MX", {
			weekday: "long",
			year: "numeric",
			month: "long",
			day: "numeric"
		});
	}

	async function verificarEstadoRed() {
		try {
			const response = await fetch(`${API_URL}/health`);
			if (response.ok) {
				estadoRed = "online";
				
				// Consultar estado MQTT
				try {
					const mqttRes = await fetch(`${API_URL}/mqtt/status`);
					if (mqttRes.ok) {
						const mqttData = await mqttRes.json();
						mqttEstado = mqttData.mqtt === "connected" ? "connected" : "disconnected";
					} else {
						mqttEstado = "disconnected";
					}
				} catch (mqttError) {
					console.log("MQTT no disponible");
					mqttEstado = "disconnected";
				}
			} else {
				estadoRed = "offline";
				mqttEstado = "disconnected";
			}
		} catch (error) {
			estadoRed = "offline";
			mqttEstado = "disconnected";
		}
		
		// Contar escaneos pendientes
		try {
			const response = await fetch(`${API_URL}/pending`);
			if (response.ok) {
				const data = await response.json();
				escaneosPendientes = data.count;
			}
		} catch (error) {}
	}

	function limpiarTimeout() { 
		if (timeoutId) clearTimeout(timeoutId); 
		timeoutId = null; 
	}
	
	function limpiarScanTimeout() { 
		if (scanTimeout) clearTimeout(scanTimeout); 
		scanTimeout = null; 
	}

	function mostrarError(motivo: string, detalle: string, duracionMs = 3000) {
		motivoError = motivo;
		detalleError = detalle;
		estado = "error";
		limpiarTimeout();
		timeoutId = setTimeout(() => {
			estado = "idle";
			motivoError = "";
			detalleError = "";
			lastProcessedCode = "";
		}, duracionMs);
	}

	async function procesarEscaneo(codigo: string) {
		const codigoLimpio = codigo.trim().replace(/[\r\n\t]/g, '');
		if (!codigoLimpio || isProcessing) return;
		
		if (codigoLimpio === lastProcessedCode && Date.now() - lastScanTime < 2000) { 
			mostrarError(
				"Lectura demasiado r\u00e1pida",
				"Escaneaste muy r\u00e1pido. Espera un momento y vuelve a intentar.",
				2500
			);
			input = "";
			return; 
		}
		
		const now = Date.now();
		if (now - lastScanTime < DEBOUNCE_MS) { 
			mostrarError(
				"Lectura demasiado r\u00e1pida",
				"Escaneaste muy r\u00e1pido. Espera un momento y vuelve a intentar.",
				2500
			);
			input = "";
			return; 
		}
		
		lastScanTime = now;
		lastProcessedCode = codigoLimpio;
		isProcessing = true;
		estado = "loading";

		try {
			const response = await fetch(`${API_URL}/scan`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ badge_code: codigoLimpio })
			});
			
			let data: any = {};
			try {
				data = await response.json();
			} catch {
				data = {};
			}
			
			if (response.ok && data.success) {
				motivoError = "";
				detalleError = "";
				nombre = data.employee_name;
				const ahora = new Date();
				horaEscaneo = ahora.toLocaleTimeString("es-MX", { hour12: false });
				fechaEscaneo = ahora.toLocaleDateString("es-MX", { 
					day: "2-digit", 
					month: "2-digit", 
					year: "numeric" 
				});
				estado = "success";
				
				ultimosEscaneos = [
					{ nombre: data.employee_name, fecha: fechaEscaneo, hora: horaEscaneo }, 
					...ultimosEscaneos.slice(0, 9)
				];
				
				limpiarTimeout();
				timeoutId = setTimeout(() => { 
					estado = "idle"; 
					nombre = ""; 
					lastProcessedCode = ""; 
				}, 5000);
				
				verificarEstadoRed();
			} else {
				const backendError = String(data?.error || "").toLowerCase();

				if (response.status === 404 || backendError.includes("no reconocida") || backendError.includes("no encontrada")) {
					mostrarError("Credencial no encontrada", "Contacta con tu supervisor");
				} else if (response.status === 403 || backendError.includes("desactivada")) {
					mostrarError("Credencial no encontrada", "Contacta con tu supervisor");
				} else {
					mostrarError("Lectura no v\u00e1lida", "Escaneo no procesado. Intenta nuevamente.");
				}
			}
		} catch (error) {
			console.error("Error:", error);
			mostrarError("Error de conexi\u00f3n", "No se pudo validar la credencial. Intenta de nuevo.");
		}
		
		input = "";
		isProcessing = false;
	}

	function handleInput(e: Event) {
		const target = e.target as HTMLInputElement;
		input = target.value;
		
		if (manualTyping) { 
			limpiarScanTimeout(); 
			return; 
		}
		
		if (input.length > 3 && !input.includes(' ')) {
			limpiarScanTimeout();
			scanTimeout = setTimeout(() => {
				if (input.length > 3 && !manualTyping) {
					procesarEscaneo(input);
					input = "";
				}
				scanTimeout = null;
			}, SCAN_DELAY_MS);
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key !== "Enter" && e.key !== "Shift" && e.key !== "Control" && e.key !== "Alt") {
			manualTyping = true;
			if (scanTimeout) { 
				clearTimeout(scanTimeout); 
				scanTimeout = null; 
			}
			setTimeout(() => { manualTyping = false; }, 500);
		}
		
		if (e.key === "Enter") {
			e.preventDefault();
			limpiarScanTimeout();
			if (input.trim()) { 
				procesarEscaneo(input); 
				input = ""; 
			}
			manualTyping = false;
		}
	}

	function handleContainerClick() { 
		if (!mostrarModalAdmin) inputRef?.focus(); 
	}
	
	function asegurarEnfoque() { 
		if (!mostrarModalAdmin && inputRef && document.activeElement !== inputRef) {
			inputRef.focus();
		}
	}
	
	function verificarAccesoAdmin() {
		window.location.href = "/login";
	}
	
	function cerrarModal() { 
		mostrarModalAdmin = false; 
		contrasenaAdmin = ""; 
		errorContrasena = ""; 
	}

	// ==================== INICIALIZACIÓN ====================
	actualizarReloj();
	verificarEstadoRed();
	
	relojInterval = setInterval(actualizarReloj, 1000);
	healthInterval = setInterval(verificarEstadoRed, 30000);
	focusInterval = setInterval(asegurarEnfoque, 500);

	// ==================== LIMPIEZA ====================
	$effect(() => {
		return () => {
			if (relojInterval) clearInterval(relojInterval);
			if (healthInterval) clearInterval(healthInterval);
			if (timeoutId) clearTimeout(timeoutId);
			if (focusInterval) clearInterval(focusInterval);
			if (scanTimeout) clearTimeout(scanTimeout);
		};
	});
</script>

<div
	class="h-screen w-screen flex flex-col bg-[#0f172a] text-white font-sans overflow-hidden"
	onclick={handleContainerClick}
>
	<!-- HEADER - BARRA SUPERIOR -->
	<header class="h-20 flex items-center justify-between px-10 bg-gradient-to-r from-[#1e293b] to-[#0f172a] shadow-lg">
		<div class="flex items-center gap-8">
			<div class="flex items-center gap-2">
				<div class="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg shadow-blue-900/20">
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
						<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>
					</svg>
				</div>
				<span class="text-3xl font-black tracking-tighter italic">PITSA</span>
			</div>
			
			<div class="flex items-center gap-6 text-sm font-medium">
				<div class="flex items-center gap-2">
					<div class="w-2 h-2 rounded-full {estadoRed === 'online' ? 'bg-green-500 shadow-[0_0_8px_#22c55e]' : 'bg-red-500 animate-pulse'}"></div>
					<span class={estadoRed === 'online' ? 'text-green-500' : 'text-red-500'}>
						{estadoRed === 'online' ? 'SISTEMA ONLINE' : 'SISTEMA OFFLINE'}
					</span>
				</div>
				
				<div class="flex items-center gap-2 text-gray-400">
					<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>
					</svg>
					<span class="text-[10px] uppercase tracking-widest font-bold">MQTT Gateway</span>
					<span class="bg-gray-800 text-gray-300 px-2 py-0.5 rounded text-[10px] border border-white/5">
						{mqttEstado === 'connected' ? 'Activo' : 'Inactivo'}
					</span>
				</div>

				{#if escaneosPendientes > 0}
					<div class="flex items-center gap-2 bg-amber-500/10 text-amber-500 px-3 py-1 rounded-md border border-amber-500/20">
						<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
						</svg>
						<span class="text-xs font-bold">{escaneosPendientes} Pendientes</span>
					</div>
				{/if}
			</div>
		</div>

		<div class="flex items-center gap-10">
			<div class="text-right border-l border-gray-800 pl-8">
				<div class="text-3xl font-bold font-mono tracking-tight text-blue-100">{horaActual}</div>
				<div class="text-[10px] text-gray-500 uppercase tracking-widest">{fechaActual}</div>
			</div>
		</div>
	</header>

	<!-- MAIN CONTENT -->
	<main class="flex flex-1 overflow-hidden">
		<!-- COLUMNA IZQUIERDA - ESTADO PRINCIPAL -->
		<section class="flex-[1.5] flex flex-col items-center justify-center relative bg-[#f8fafc]">
			<div class="max-w-xl w-full text-center px-10">
				{#if estado === "idle"}
					<h1 class="text-5xl font-extrabold text-[#1e293b] mb-4 tracking-tight">Registro de Acceso</h1>
					<p class="text-[#64748b] text-lg mb-12">Presente su identificación frente al lector de código de barras</p>
					
					<div class="flex flex-col items-center">
						<div class="w-48 h-48 bg-white rounded-3xl flex flex-col items-center justify-center mb-8 shadow-2xl border border-gray-100 relative overflow-hidden group">
							<div class="absolute inset-0 bg-blue-50 opacity-0 group-hover:opacity-100 transition-opacity"></div>
							<svg class="relative z-10 text-blue-600" xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
								<path d="M18 11V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/><path d="M10 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/><path d="M18 16.1A5 5 0 0 1 18 20"/><path d="M22 15a5 5 0 0 1 0 5"/><path d="M6 15h8"/><path d="M6 19h5"/>
							</svg>
						</div>
						<div class="bg-blue-600 text-white font-black px-8 py-3 rounded-full mb-3 text-sm tracking-widest uppercase shadow-lg shadow-blue-200">
							Esperando Lectura
						</div>
						<p class="text-blue-400/60 text-xs font-mono animate-pulse uppercase tracking-tighter italic">Scanner Active & Ready</p>
					</div>

				{:else if estado === "loading"}
					<div class="flex flex-col items-center gap-6">
						<div class="w-24 h-24 border-[6px] border-blue-500/20 border-t-blue-600 rounded-full animate-spin"></div>
						<p class="text-2xl font-black text-[#1e293b] tracking-tighter">CONSULTANDO BASE DE DATOS</p>
					</div>

				{:else if estado === "success"}
					<div class="flex flex-col items-center animate-bounce-short">
						<div class="w-32 h-32 bg-green-500 text-white rounded-full flex items-center justify-center mb-6 shadow-xl shadow-green-200">
							<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
								<path d="M20 6 9 17l-5-5"/>
							</svg>
						</div>
						<h1 class="text-6xl font-black text-[#1e293b] uppercase tracking-tight mb-2">{nombre}</h1>
						<div class="bg-slate-900 text-green-400 font-bold px-10 py-3 rounded-xl text-xl border-2 border-green-500/30">
							ACCESO AUTORIZADO
						</div>
						<p class="text-[#64748b] mt-6 font-mono text-xl font-bold italic">{horaEscaneo} HRS</p>
					</div>

				{:else if estado === "error"}
					<div class="flex flex-col items-center animate-shake">
						<div class="w-32 h-32 bg-red-600 text-white rounded-full flex items-center justify-center mb-6 shadow-xl shadow-red-200">
							<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
								<path d="m18 6-12 12"/><path d="m6 6 12 12"/>
							</svg>
						</div>
						<h1 class="text-5xl font-black text-red-600 mb-2 tracking-tighter">DENEGADO</h1>
						<p class="text-[#1e293b] text-2xl font-bold uppercase opacity-80">{motivoError || "Credencial no encontrada"}</p>
						<p class="text-[#334155] text-lg font-semibold mt-2">{detalleError || "Contacta con tu supervisor"}</p>
						<button class="mt-8 font-bold text-blue-600 hover:text-blue-800 transition-colors uppercase text-sm tracking-widest" onclick={() => estado = "idle"}>
							Intentar de nuevo
						</button>
					</div>
				{/if}
			</div>

			<!-- INPUT DE TEXTO MANUAL -->
			<div class="absolute bottom-10 left-10 right-10 flex justify-center">
				<div class="relative w-full max-w-2xl group">
					<div class="absolute left-5 top-1/2 -translate-y-1/2 opacity-30 group-focus-within:text-blue-600 group-focus-within:opacity-100 transition-all">
						<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
							<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M7 8h.01"/><path d="M12 8h.01"/><path d="M17 8h.01"/><path d="M7 12h.01"/><path d="M12 12h.01"/><path d="M17 12h.01"/><path d="M7 16h10"/>
						</svg>
					</div>
					<input
						bind:this={inputRef}
						bind:value={input}
						oninput={handleInput}
						onkeydown={handleKeyDown}
						type="text"
						class="w-full bg-white border border-gray-200 py-5 pl-14 pr-6 rounded-2xl text-gray-800 text-lg shadow-2xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all placeholder:text-gray-300 font-medium"
						placeholder="Entrada manual de código..."
						autocomplete="off"
					/>
				</div>
			</div>
		</section>

		<!-- COLUMNA DERECHA - HISTORIAL RECIENTE -->
		<aside class="flex-1 bg-[#1e293b] p-8 flex flex-col border-l border-white/5">
			<h2 class="text-xs font-black text-gray-500 mb-8 flex items-center gap-2 uppercase tracking-[0.2em]">
				<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
					<path d="M12 20v-6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2Z"/><path d="M18 20v-6a2 2 0 0 0-2-2h-6"/><path d="M22 20v-6a2 2 0 0 0-2-2h-6"/><circle cx="12" cy="5" r="3"/>
				</svg>
				Historial Reciente
			</h2>
			
			<div class="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
				{#if ultimosEscaneos.length === 0}
					<div class="h-full flex flex-col items-center justify-center opacity-20 italic">
						<svg class="mb-4" xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
							<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>
						</svg>
						<p class="text-xs font-bold uppercase tracking-widest">Sin registros</p>
					</div>
				{:else}
					{#each ultimosEscaneos as escaneo (escaneo.hora + escaneo.nombre)}
						<div class="bg-[#2a3a4f]/50 p-4 rounded-xl flex items-center gap-4 border border-white/5 hover:bg-[#2a3a4f] transition-all group">
							<div class="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center font-black text-blue-400 border border-blue-500/20 shrink-0 text-xs">
								{escaneo.nombre.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase()}
							</div>
							<div class="flex-1 min-w-0">
								<p class="font-bold text-gray-100 truncate text-sm uppercase tracking-tight">{escaneo.nombre}</p>
								<div class="flex items-center gap-2 text-[9px] text-gray-500 mt-1 uppercase tracking-widest font-bold">
									<span class="flex items-center gap-1">
										<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
											<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>
										</svg>
										{escaneo.fecha}
									</span>
								</div>
							</div>
							<div class="text-blue-400 font-mono text-xs font-black bg-blue-500/5 px-2 py-1 rounded border border-blue-500/10">
								{escaneo.hora}
							</div>
						</div>
					{/each}
				{/if}
			</div>
		</aside>
	</main>

	<!-- MODAL ADMINISTRADOR -->
	{#if mostrarModalAdmin}
		<div class="fixed inset-0 bg-[#0f172a]/95 backdrop-blur-md flex items-center justify-center z-50 p-6">
			<div class="bg-[#1e293b] rounded-[2rem] p-12 w-full max-w-md shadow-2xl border border-white/10 animate-in fade-in zoom-in duration-200">
				<div class="w-16 h-16 bg-blue-600/20 text-blue-500 rounded-2xl flex items-center justify-center mb-6">
					<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
						<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
					</svg>
				</div>
				<h2 class="text-3xl font-black mb-2 tracking-tighter">MODO ADMINISTRADOR</h2>
				<p class="text-gray-400 mb-10 text-sm font-medium uppercase tracking-wide">Autenticación requerida para configuración</p>
				
				<input
					type="password"
					bind:value={contrasenaAdmin}
					onkeydown={(e) => { if (e.key === "Enter") verificarAccesoAdmin(); }}
					class="w-full bg-[#0f172a] border-2 border-white/5 rounded-2xl px-6 py-5 mb-6 focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all text-center text-2xl tracking-[0.5em]"
					placeholder="••••"
					autofocus
				/>

				{#if errorContrasena}
					<p class="text-red-400 text-xs mb-6 font-bold bg-red-400/10 py-3 rounded-xl text-center uppercase tracking-widest border border-red-400/20">
						Acceso Denegado
					</p>
				{/if}
				
				<div class="flex flex-col gap-3">
					<button onclick={verificarAccesoAdmin} class="w-full bg-blue-600 hover:bg-blue-500 py-5 rounded-2xl font-black transition-all shadow-xl shadow-blue-500/20 uppercase tracking-widest text-sm">
						Validar Credenciales
					</button>
					<button onclick={cerrarModal} class="w-full bg-transparent hover:bg-white/5 py-4 rounded-2xl font-bold transition-all text-gray-500 text-xs uppercase tracking-widest">
						Regresar al Escáner
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	:global(body) { margin: 0; padding: 0; }
	.custom-scrollbar::-webkit-scrollbar { width: 4px; }
	.custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
	
	@keyframes shake {
		0%, 100% { transform: translateX(0); }
		25% { transform: translateX(-10px); }
		75% { transform: translateX(10px); }
	}
	.animate-shake { animation: shake 0.4s ease-in-out; }
	
	@keyframes bounce-short {
		0%, 100% { transform: translateY(0); }
		50% { transform: translateY(-10px); }
	}
	.animate-bounce-short { animation: bounce-short 2s infinite; }
</style>