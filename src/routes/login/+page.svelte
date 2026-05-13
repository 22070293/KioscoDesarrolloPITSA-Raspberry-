<script lang="ts">
	import { onMount } from 'svelte';

	let usuario = $state("");
	let contrasena = $state("");
	let error = $state("");
	let loading = $state(false);

	// 👇 inicia en modo claro
	let isDark = $state(false);

	const ADMIN_USER = "EMP001";
	const ADMIN_PASS = "admin123";

	onMount(() => {
		const savedTheme = localStorage.getItem("theme");
		if (savedTheme) {
			isDark = savedTheme === "dark";
		}
	});

	function toggleTheme() {
		isDark = !isDark;
		localStorage.setItem("theme", isDark ? "dark" : "light");
	}

	function iniciarSesion() {
		if (!usuario.trim() || !contrasena.trim()) {
			error = "Por favor ingrese usuario y contraseña";
			setTimeout(() => error = "", 3000);
			return;
		}
		loading = true;
		setTimeout(() => {
			if (usuario === ADMIN_USER && contrasena === ADMIN_PASS) {
				localStorage.setItem("panel_auth", "true");
				localStorage.setItem("panel_user", usuario);
				document.cookie = "panel_auth=1; Path=/; Max-Age=28800; SameSite=Strict";
				window.location.href = "/panel";
			} else {
				error = "Usuario o contraseña incorrectos";
				setTimeout(() => error = "", 3000);
				loading = false;
			}
		}, 500);
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === "Enter") iniciarSesion();
	}
</script>

<div class="login-root" class:dark={isDark} class:light={!isDark}>
	<div class="card">
		<div class="card-glow"></div>
		<button class="toggle-btn" onclick={toggleTheme} title="Cambiar tema">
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

		<div class="icon-wrap">
			<img src="/PI.png" alt="Logo" class="logo-img"/>
		</div>

		<h1 class="card-title">Panel de Control</h1>
		<p class="card-sub">Acceso restringido · Personal autorizado</p>
		<div class="divider"></div>

		<div class="field">
			<label>Usuario</label>
			<input
				type="text"
				bind:value={usuario}
				onkeydown={handleKeyDown}
				placeholder="Ingrese su usuario"
				autofocus
			/>
		</div>

		<div class="field">
			<label>Contraseña</label>
			<input
				type="password"
				bind:value={contrasena}
				onkeydown={handleKeyDown}
				placeholder="Ingrese su contraseña"
			/>
		</div>

		{#if error}
			<div class="error-box">{error}</div>
		{/if}

		<button class="btn" onclick={iniciarSesion} disabled={loading}>
			{loading ? "Validando..." : "Iniciar Sesión"}
		</button>
		<p class="foot-note">Sistema Kiosco PITZA</p>
	</div>
</div>

<style>
	@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display&display=swap');

	*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

	.login-root {
		position: relative;
		display: flex; align-items: center; justify-content: center;
		min-height: 100vh; padding: 2rem;
		font-family: 'DM Sans', sans-serif;
		transition: background 0.4s;
	}

	/* 🌞 MODO CLARO SUAVIZADO */
	.light {
		background: radial-gradient(circle at top right, #e7f0ff 0%, #f6f9ff 42%, #f3f7fc 100%);

		--card-bg: #f9fbff;
		--card-border: #dbeafe;

		--label: #64748b;
		--title: #0f172a;
		--sub: #64748b;

		--input-bg: #f3f8ff;
		--input-border: #cbdcf7;
		--input-focus: #60a5fa;
		--input-text: #0f172a;

		--btn-bg: #2563eb;
		--btn-hover: #1d4ed8;
		--btn-text: #ffffff;

		--err-bg: #fff1f2;
		--err-border: #fecdd3;
		--err-text: #be123c;

		--icon-bg: #dbeafe;
		--icon-color: #1e3a8a;

		--toggle-bg: #eaf2ff;
		--toggle-icon: #334155;

		--divider: #dbeafe;
		--shadow: 0 24px 70px rgba(37, 99, 235, 0.12);
	}

	/* 🌙 MODO OSCURO */
	.dark {
		background: #0f172a;

		--card-bg: #1e293b;
		--card-border: rgba(255,255,255,0.06);

		--label: #94a3b8;
		--title: #f1f5f9;
		--sub: #64748b;

		--input-bg: #0f172a;
		--input-border: #334155;
		--input-focus: #3b82f6;
		--input-text: #f1f5f9;

		--btn-bg: #3b82f6;
		--btn-hover: #2563eb;
		--btn-text: #fff;

		--err-bg: rgba(239,68,68,0.08);
		--err-border: rgba(239,68,68,0.2);
		--err-text: #f87171;

		--icon-bg: #1e3a5f;
		--icon-color: #93c5fd;

		--toggle-bg: rgba(255,255,255,0.07);
		--toggle-icon: #94a3b8;

		--divider: rgba(255,255,255,0.06);
		--shadow: 0 24px 70px rgba(2, 6, 23, 0.55);
	}

	.toggle-btn {
		position: absolute; top: 1.2rem; right: 1.2rem;
		width: 38px; height: 38px; border-radius: 50%;
		border: 1.5px solid var(--divider);
		background: var(--toggle-bg);
		cursor: pointer; display: flex; align-items: center; justify-content: center;
		transition: transform 0.2s;
	}
	.toggle-btn:hover { transform: scale(1.08); }
	.toggle-btn svg { width: 17px; height: 17px; stroke: var(--toggle-icon); fill: none; }

	.card {
		z-index: 1;
		width: 100%; max-width: 420px; position: relative;
		background: var(--card-bg);
		border: 1px solid var(--card-border);
		border-radius: 24px;
		padding: 2.7rem 2.1rem;
		transition: all 0.4s;
		box-shadow: var(--shadow);
		backdrop-filter: blur(8px);
	}

	.card-glow {
		position: absolute;
		inset: -1px;
		border-radius: 24px;
		pointer-events: none;
		background: linear-gradient(130deg, color-mix(in srgb, var(--input-focus) 16%, transparent), transparent 48%);
		opacity: 0.85;
		mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
		mask-composite: exclude;
		padding: 1px;
	}

	.icon-wrap {
		width: 70px; height: 70px; border-radius: 18px;
		background: var(--icon-bg);
		border: 1px solid var(--divider);
		display: flex; align-items: center; justify-content: center;
		margin: 0 auto 1.3rem;
		box-shadow: inset 0 -10px 20px rgba(255, 255, 255, 0.08);
	}
	.icon-wrap svg { width: 30px; height: 30px; stroke: var(--icon-color); }

	.card-title {
		font-family: 'DM Serif Display', serif;
		font-size: 1.95rem;
		color: var(--title);
		text-align: center;
		margin-bottom: 0.3rem;
		letter-spacing: 0.01em;
	}

	.card-sub {
		font-size: 0.84rem;
		color: var(--sub);
		text-align: center;
		margin-bottom: 1.8rem;
	}

	.divider { height: 1px; background: var(--divider); margin-bottom: 2rem; }

	.field { margin-bottom: 1.2rem; }

	.field label {
		font-size: 0.72rem;
		color: var(--label);
		margin-bottom: 0.5rem;
		display: block;
	}

	.field input {
		width: 100%;
		padding: 0.78rem 1rem;
		background: var(--input-bg);
		border: 1.5px solid var(--input-border);
		border-radius: 10px;
		color: var(--input-text);
		transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
	}

	.field input:focus {
		outline: none;
		border-color: var(--input-focus);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--input-focus) 25%, transparent);
		transform: translateY(-1px);
	}

	.error-box {
		background: var(--err-bg);
		border: 1px solid var(--err-border);
		border-radius: 9px;
		padding: 0.65rem 1rem;
		margin-bottom: 1rem;
		font-size: 0.8rem;
		color: var(--err-text);
		text-align: center;
	}

	.btn {
		width: 100%;
		padding: 0.8rem;
		background: var(--btn-bg);
		color: var(--btn-text);
		border: none;
		border-radius: 10px;
		cursor: pointer;
		font-weight: 700;
		letter-spacing: 0.01em;
		transition: transform 0.2s, filter 0.2s, box-shadow 0.2s;
		box-shadow: 0 10px 20px color-mix(in srgb, var(--btn-bg) 35%, transparent);
	}

	.btn:hover {
		transform: translateY(-1px);
		filter: brightness(1.03);
	}

	.btn:active {
		transform: translateY(0);
	}

	.btn:disabled {
		opacity: 0.75;
		cursor: wait;
	}
	
	.logo-img {
		width: 62px;
		height: 62px;
		object-fit: contain;
		object-position: center;
	}

	.foot-note {
		margin-top: 1rem;
		text-align: center;
		font-size: 0.72rem;
		color: var(--sub);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	@media (max-width: 520px) {
		.login-root {
			padding: 1.1rem;
		}

		.card {
			padding: 2.2rem 1.2rem;
			border-radius: 20px;
		}

		.card-title {
			font-size: 1.7rem;
		}
	}
</style>