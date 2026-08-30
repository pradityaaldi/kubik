<script lang="ts">
	import { onMount } from 'svelte';
	import {
		findPiece,
		parseAlg,
		randomScramble,
		stateFromString,
		stateToString,
		validateState,
		type CubeState
	} from '$lib/cube';
	import { Player } from '$lib/player.svelte';
	import Cube3D from '$lib/components/Cube3D.svelte';
	import CubeNet from '$lib/components/CubeNet.svelte';
	import ScanCube from '$lib/components/ScanCube.svelte';

	const player = new Player();

	let ready = $state(false);
	let showScan = $state(false);
	let customInput = $state('');
	let inputError = $state('');
	let showNet = $state(true);

	const STAGE_DOT: Record<string, string> = {
		scramble: 'var(--muted)',
		cross: 'var(--c-W)',
		corners1: 'var(--c-W)',
		middle: 'var(--c-O)',
		yellowcross: 'var(--c-Y)',
		yellowedges: 'var(--c-Y)',
		cornerpos: 'var(--c-Y)',
		cornertwist: 'var(--c-Y)'
	};

	const NOTATION: [string, string][] = [
		['U', 'lapisan atas (Up)'],
		['D', 'lapisan bawah (Down)'],
		['F', 'sisi depan (Front)'],
		['B', 'sisi belakang (Back)'],
		['R', 'sisi kanan (Right)'],
		['L', 'sisi kiri (Left)']
	];

	function syncUrl(scramble: string[]) {
		const url = new URL(location.href);
		url.searchParams.set('s', scramble.join(' '));
		url.searchParams.delete('st');
		history.replaceState(null, '', url);
	}

	function loadScramble(moves: string[]) {
		player.load(moves);
		syncUrl(moves);
		inputError = '';
	}

	function applyScanned(state: CubeState) {
		player.loadFromState(state);
		const url = new URL(location.href);
		url.searchParams.set('st', stateToString(state));
		url.searchParams.delete('s');
		history.replaceState(null, '', url);
		inputError = '';
		showScan = false;
	}

	function newScramble() {
		loadScramble(randomScramble(22));
	}

	function applyCustom() {
		try {
			const moves = parseAlg(customInput);
			if (moves.length === 0) throw new Error('kosong');
			loadScramble(moves);
			customInput = '';
		} catch {
			inputError =
				'Acakan tidak valid. Pakai notasi standar, contoh: R U2 F\' L D2 B (dipisah spasi).';
		}
	}

	onMount(() => {
		const params = new URL(location.href).searchParams;
		const st = params.get('st');
		const q = params.get('s');
		try {
			if (st) {
				const state = stateFromString(st);
				if (validateState(state).length) throw new Error('invalid');
				player.loadFromState(state);
			} else if (q) {
				loadScramble(parseAlg(q));
			} else {
				newScramble();
			}
		} catch {
			newScramble();
		}
		ready = true;
	});

	function onKey(e: KeyboardEvent) {
		if (e.target instanceof HTMLInputElement) return;
		if (e.key === 'ArrowRight') {
			e.preventDefault();
			player.nextMove();
		} else if (e.key === 'ArrowLeft') {
			e.preventDefault();
			player.prevMove();
		} else if (e.key === ' ') {
			e.preventDefault();
			player.playStep();
		}
	}

	const meta = $derived(player.currentMeta);
	const stepMoves = $derived(player.currentStep?.moves ?? []);
	const stepAt = $derived(meta ? player.pointer - meta.start : 0);
	const progress = $derived(player.total ? player.pointer / player.total : 0);
	// sticker indices of the pieces this step talks about; follows the pieces as they move
	const highlight = $derived.by(() => {
		const focus = player.currentStep?.focus;
		const set = new Set<number>();
		if (!focus || player.done) return set;
		for (const colors of focus) {
			for (const i of findPiece(player.state, colors).stickerIdx) set.add(i);
		}
		return set;
	});
	const stageMoveCount = (si: number) =>
		player.stages[si].steps.reduce((n, s) => n + s.moves.length, 0);
</script>

<svelte:window onkeydown={onKey} />

<div class="app">
	<header>
		<div class="brand">
			<div class="logo" aria-hidden="true">
				{#each ['var(--c-G)', 'var(--c-Y)', 'var(--c-O)', 'var(--c-R)', 'var(--c-W)', 'var(--c-B)', 'var(--c-Y)', 'var(--c-G)', 'var(--c-O)'] as c}
					<span style:background={c}></span>
				{/each}
			</div>
			<div>
				<h1>KUBIX</h1>
				<p class="tagline">tutorial interaktif rubik 3×3 — metode pemula</p>
			</div>
		</div>
		<div class="scrambler">
			<button class="primary" onclick={newScramble}>🎲 Acakan baru</button>
			<button onclick={() => (showScan = true)}>🧩 Masukkan kubusku</button>
			<div class="custom">
				<input
					placeholder="atau tulis acakanmu: R U2 F' …"
					bind:value={customInput}
					onkeydown={(e) => e.key === 'Enter' && applyCustom()}
					aria-label="Acakan kustom"
				/>
				<button onclick={applyCustom}>Pakai</button>
			</div>
		</div>
	</header>

	{#if inputError}
		<p class="error" role="alert">{inputError}</p>
	{/if}

	{#if showScan}
		<ScanCube onResult={applyScanned} onClose={() => (showScan = false)} />
	{/if}

	{#if ready && player.stages.length > 0}
		<div class="scramble-strip">
			{#if player.scramble.length > 0}
				<span class="strip-label">Acakan</span>
				<div class="strip-moves">
					{#each player.scramble as m, i}
						<span class="chip small" class:done={i < Math.min(player.pointer, player.scramble.length)}>{m}</span>
					{/each}
				</div>
			{:else}
				<span class="strip-label">Kubus hasil scan</span>
				<span class="strip-note">Mulai dari kondisi kubus aslimu — tak perlu diacak ulang.</span>
			{/if}
			<span class="strip-count">{player.pointer} / {player.total} gerakan</span>
		</div>

		<main>
			<aside>
				<ol class="stages">
					{#each player.stages as stage, si}
						<li>
							<button
								class="stage-row"
								class:active={player.stageActive(si)}
								class:complete={player.stageDone(si)}
								onclick={() => player.gotoStage(si)}
							>
								<span class="dot" style:background={STAGE_DOT[stage.key] ?? 'var(--muted)'}></span>
								<span class="stage-name">{stage.name}</span>
								<span class="stage-meta">
									{#if player.stageDone(si)}✓{:else}{stageMoveCount(si)}{/if}
								</span>
							</button>
							{#if player.stageActive(si)}
								<p class="stage-intro">{stage.intro}</p>
								{#if stage.steps.length === 0}
									<p class="stage-empty">Sudah beres dari acakan — lanjut!</p>
								{:else}
									<ul class="steps">
										{#each player.stepMetas.filter((m) => m.stage === si) as sm}
											<li>
												<button
													class="step-row"
													class:now={meta === sm}
													class:complete={player.stepDone(sm)}
													onclick={() => player.gotoStep(sm)}
												>
													<span class="tick">{player.stepDone(sm) ? '✓' : '•'}</span>
													{stage.steps[sm.step].label}
												</button>
											</li>
										{/each}
									</ul>
								{/if}
							{/if}
						</li>
					{/each}
				</ol>

				<details class="notation">
					<summary>Panduan notasi</summary>
					<p>
						Setiap huruf = putar sisi itu <strong>searah jarum jam</strong> (dilihat dari sisi
						tersebut). Tanda <code>'</code> = berlawanan arah. Angka <code>2</code> = putar dua kali.
					</p>
					<dl>
						{#each NOTATION as [k, v]}
							<div><dt>{k}</dt><dd>{v}</dd></div>
						{/each}
					</dl>
					<p>Pegangan tetap: kuning di atas, hijau menghadap kamu. Kubus tidak pernah diputar di tangan.</p>
				</details>
			</aside>

			<section class="stage-area">
				<div class="progress" aria-hidden="true">
					<div class="bar" style:width={`${progress * 100}%`}></div>
				</div>

				<Cube3D
					cube={player.state}
					anim={player.anim}
					speed={player.speed}
					{highlight}
					onDone={() => player.finishAnim()}
				/>

				{#if showNet}
					<div class="net-wrap"><CubeNet cube={player.state} {highlight} /></div>
				{/if}

				{#if player.done || player.total === 0}
					<div class="card done-card">
						<h2>{player.total === 0 ? 'Kubusmu sudah selesai! 🎉' : 'Selesai! 🎉'}</h2>
						<p>
							Kubusmu sudah kembali utuh. Coba lagi dengan acakan berbeda — makin sering diulang,
							makin hafal polanya.
						</p>
						<button class="primary" onclick={newScramble}>🎲 Acakan baru</button>
					</div>
				{:else if player.currentStep}
					<div class="card">
						<p class="crumb">{player.currentStage?.name}</p>
						<h2>{player.currentStep.label}</h2>
						{#if player.currentStep.detail}
							<p class="detail">{player.currentStep.detail}</p>
						{/if}
						{#if highlight.size > 0}
							<p class="focus-note">✦ Kepingan yang dimaksud berkedip di kubus &amp; jaring.</p>
						{/if}
						<div class="step-moves">
							{#each stepMoves as m, i}
								<span class="chip" class:done={i < stepAt} class:now={i === stepAt}>{m}</span>
							{/each}
						</div>
					</div>
				{/if}

				<div class="controls">
					<button onclick={() => player.restartStep()} title="Ulangi langkah ini">⟲</button>
					<button onclick={() => player.prevMove()} title="Mundur satu gerakan (←)">◀</button>
					<button class="primary play" onclick={() => player.playStep()} disabled={player.done}>
						{player.playing ? '⏸ Jeda' : '▶ Putar langkah'}
					</button>
					<button onclick={() => player.nextMove()} title="Maju satu gerakan (→)">▶</button>
					<button
						onclick={() => meta && player.gotoIndex(meta.end)}
						title="Lompat ke akhir langkah"
						disabled={player.done}>⏭</button
					>
					<label class="speed">
						Kecepatan
						<select bind:value={player.speed}>
							<option value={450}>santai</option>
							<option value={300}>normal</option>
							<option value={160}>cepat</option>
							<option value={0}>instan</option>
						</select>
					</label>
					<label class="netToggle">
						<input type="checkbox" bind:checked={showNet} /> jaring 2D
					</label>
				</div>
				<p class="hint">
					Kubus di layar = kondisi kubusmu sekarang. Seret kubus untuk melihat sisi lain. Tombol:
					← → untuk maju/mundur, spasi untuk putar.
				</p>
			</section>
		</main>
	{:else}
		<p class="loading">Menyiapkan kubus…</p>
	{/if}
</div>

<style>
	.app {
		max-width: 1180px;
		margin: 0 auto;
		padding: 20px clamp(12px, 3vw, 28px) 60px;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 6px 0 18px;
		border-bottom: 1px solid var(--line);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.logo {
		display: grid;
		grid-template-columns: repeat(3, 10px);
		grid-template-rows: repeat(3, 10px);
		gap: 2px;
		transform: rotate(-6deg);
	}
	.logo span {
		border-radius: 2px;
	}
	h1 {
		font-family: var(--font-display);
		font-weight: 900;
		font-size: 26px;
		letter-spacing: 0.06em;
		margin: 0;
		line-height: 1;
	}
	.tagline {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 13px;
	}

	.scrambler {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
	}
	.custom {
		display: flex;
		gap: 0;
	}
	.custom input {
		background: var(--surface);
		border: 1px solid var(--line);
		border-right: none;
		border-radius: 8px 0 0 8px;
		padding: 9px 12px;
		font-family: var(--font-mono);
		font-size: 12.5px;
		width: 220px;
	}
	.custom input::placeholder {
		font-family: var(--font-body);
		color: var(--muted);
	}
	.custom button {
		border-radius: 0 8px 8px 0;
	}

	button {
		background: var(--surface2);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 9px 14px;
		font-size: 14px;
		font-weight: 500;
	}
	button:hover:not(:disabled) {
		border-color: var(--line-strong);
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	button.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
		font-weight: 600;
	}
	button.primary:hover:not(:disabled) {
		filter: brightness(1.06);
	}

	.error {
		color: var(--c-R);
		margin: 10px 0 0;
	}
	.loading {
		color: var(--muted);
		padding: 60px 0;
		text-align: center;
	}

	.scramble-strip {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line);
		flex-wrap: wrap;
	}
	.strip-label {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.strip-moves {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		flex: 1;
	}
	.strip-count {
		color: var(--muted);
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
	}
	.strip-note {
		color: var(--muted);
		font-size: 13px;
		flex: 1;
	}

	.chip {
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: 14px;
		padding: 4px 9px;
		border-radius: 6px;
		background: var(--surface2);
		border: 1px solid var(--line);
		color: var(--text);
	}
	.chip.small {
		font-size: 11.5px;
		padding: 2px 6px;
	}
	.chip.done {
		opacity: 0.38;
	}
	.chip.now {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
	}

	main {
		display: grid;
		grid-template-columns: 320px 1fr;
		gap: 28px;
		padding-top: 20px;
	}

	.stages {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.stage-row {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 10px;
		text-align: left;
		background: none;
		border: 1px solid transparent;
		padding: 8px 10px;
	}
	.stage-row.active {
		background: var(--surface);
		border-color: var(--line);
	}
	.stage-row.complete .stage-name {
		color: var(--muted);
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		flex-shrink: 0;
	}
	.stage-name {
		font-weight: 600;
		flex: 1;
	}
	.stage-meta {
		color: var(--muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
	.stage-intro {
		color: var(--muted);
		font-size: 13px;
		margin: 6px 8px 8px 30px;
	}
	.stage-empty {
		color: var(--c-G);
		font-size: 13px;
		margin: 0 8px 8px 30px;
	}
	.steps {
		list-style: none;
		margin: 0 0 10px;
		padding: 0 0 0 22px;
	}
	.step-row {
		width: 100%;
		text-align: left;
		background: none;
		border: none;
		padding: 5px 8px;
		font-size: 13.5px;
		color: var(--muted);
		display: flex;
		gap: 8px;
		border-radius: 6px;
	}
	.step-row.now {
		color: var(--text);
		background: var(--surface2);
	}
	.step-row.complete {
		color: var(--muted);
	}
	.step-row.complete .tick {
		color: var(--c-G);
	}
	.tick {
		width: 14px;
		flex-shrink: 0;
	}

	.notation {
		margin-top: 22px;
		border-top: 1px solid var(--line);
		padding-top: 14px;
		font-size: 13.5px;
		color: var(--muted);
	}
	.notation summary {
		cursor: pointer;
		font-weight: 600;
		color: var(--text);
	}
	.notation dl {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 4px 14px;
		margin: 10px 0;
	}
	.notation dl div {
		display: flex;
		gap: 8px;
	}
	.notation dt {
		font-family: var(--font-mono);
		font-weight: 700;
		color: var(--accent);
	}
	.notation dd {
		margin: 0;
	}
	.notation code {
		font-family: var(--font-mono);
		color: var(--text);
	}

	.stage-area {
		min-width: 0;
	}
	.progress {
		height: 4px;
		border-radius: 2px;
		background: var(--surface2);
		overflow: hidden;
	}
	.bar {
		height: 100%;
		background: var(--accent);
		transition: width 0.25s ease;
	}
	.net-wrap {
		display: flex;
		justify-content: center;
		margin-bottom: 16px;
	}

	.card {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 18px 20px;
	}
	.crumb {
		font-family: var(--font-display);
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--accent);
		margin: 0 0 6px;
	}
	.card h2 {
		margin: 0 0 6px;
		font-size: 19px;
	}
	.detail {
		color: var(--muted);
		margin: 0 0 12px;
		font-size: 14px;
	}
	.focus-note {
		color: var(--accent);
		font-size: 12.5px;
		margin: -6px 0 12px;
	}
	.step-moves {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.done-card {
		text-align: center;
	}
	.done-card h2 {
		font-family: var(--font-display);
	}

	.controls {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 16px;
	}
	.controls .play {
		min-width: 150px;
	}
	.speed,
	.netToggle {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: 13px;
		margin-left: auto;
	}
	.netToggle {
		margin-left: 0;
	}
	.speed select {
		background: var(--surface2);
		color: var(--text);
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 6px 8px;
		font-family: inherit;
	}
	.hint {
		color: var(--muted);
		font-size: 12.5px;
		margin-top: 12px;
	}

	@media (max-width: 900px) {
		main {
			grid-template-columns: 1fr;
		}
		aside {
			order: 2;
		}
		.stage-area {
			order: 1;
		}
	}
</style>
