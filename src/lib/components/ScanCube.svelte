<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import {
		COLORS,
		COLOR_NAME_ID,
		FACES,
		FACE_COLOR,
		type Color,
		type CubeState,
		type Face,
		validateStateDetailed
	} from '$lib/cube';
	import { solveFromState } from '$lib/solver';

	let {
		onResult,
		onClose
	}: { onResult: (state: CubeState) => void; onClose: () => void } = $props();

	// face order + how to hold the cube (yellow up, green front baseline)
	const STEPS: { face: Face; color: Color; holdCam: string; holdManual: string }[] = [
		{
			face: 'F',
			color: 'G',
			holdCam: 'Kuning di atas, sisi HIJAU menghadap kamera.',
			holdManual: 'Kuning di atas, sisi HIJAU menghadap kamu. Isi persis seperti yang terlihat.'
		},
		{
			face: 'R',
			color: 'O',
			holdCam: 'Putar kubus ke kiri: sisi ORANYE menghadap kamera. Kuning tetap di atas.',
			holdManual: 'Putar kubus ke kiri: sisi ORANYE menghadap kamu. Kuning tetap di atas.'
		},
		{
			face: 'B',
			color: 'B',
			holdCam: 'Putar ke kiri lagi: sisi BIRU menghadap kamera. Kuning tetap di atas.',
			holdManual: 'Putar ke kiri lagi: sisi BIRU menghadap kamu. Kuning tetap di atas.'
		},
		{
			face: 'L',
			color: 'R',
			holdCam: 'Putar ke kiri lagi: sisi MERAH menghadap kamera. Kuning tetap di atas.',
			holdManual: 'Putar ke kiri lagi: sisi MERAH menghadap kamu. Kuning tetap di atas.'
		},
		{
			face: 'U',
			color: 'Y',
			holdCam:
				'Kembalikan hijau ke depan, lalu miringkan ke depan: sisi KUNING menghadap kamera, hijau menghadap lantai.',
			holdManual:
				'Kembalikan hijau ke depan, lalu miringkan ke depan: sisi KUNING menghadap kamu, hijau menghadap lantai.'
		},
		{
			face: 'D',
			color: 'W',
			holdCam:
				'Dari hijau di depan, miringkan ke belakang: sisi PUTIH menghadap kamera, hijau menghadap atas.',
			holdManual:
				'Dari hijau di depan, miringkan ke belakang: sisi PUTIH menghadap kamu, hijau menghadap atas.'
		}
	];

	type Phase = 'choose' | 'camera' | 'wizard' | 'review';
	let phase = $state<Phase>('choose');
	let stepIdx = $state(0);
	let camError = $state('');
	let centerWarn = $state('');
	let justCaptured = $state(false);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;
	let mirrored = $state(true);

	// 54 editable stickers; centers fixed by the color scheme
	let cells = $state<(Color | null)[]>(initCells());
	let brush = $state<Color>('W');
	// raw RGB per sticker, kept for center-calibrated reclassification
	let raws: ([number, number, number] | null)[] = Array(54).fill(null);

	function initCells(): (Color | null)[] {
		const arr: (Color | null)[] = Array(54).fill(null);
		FACES.forEach((f, fi) => (arr[fi * 9 + 4] = FACE_COLOR[f]));
		return arr;
	}

	const counts = $derived.by(() => {
		const m = Object.fromEntries(COLORS.map((c) => [c, 0])) as Record<Color, number>;
		for (const c of cells) if (c) m[c]++;
		return m;
	});

	function faceDone(face: Face): boolean {
		const fi = FACES.indexOf(face);
		return cells.slice(fi * 9, fi * 9 + 9).every((c) => c !== null);
	}

	// ---- camera ----
	let videoEl: HTMLVideoElement | undefined = $state();
	let stream: MediaStream | null = null;

	async function startCam() {
		camError = '';
		phase = 'camera';
		await tick();
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment', width: { ideal: 1280 } },
				audio: false
			});
			if (videoEl) {
				videoEl.srcObject = stream;
				await videoEl.play();
			}
			const facing = stream.getVideoTracks()[0]?.getSettings().facingMode;
			mirrored = facing !== 'environment';
		} catch {
			camError = 'Kamera tidak tersedia atau izin ditolak. Pakai isi manual saja.';
			phase = 'wizard';
		}
	}

	function stopCam() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	onDestroy(() => {
		stopCam();
		clearTimeout(flashTimer);
	});

	$effect(() => {
		if (phase !== 'camera') stopCam();
	});

	function rgb2hsv(r: number, g: number, b: number): [number, number, number] {
		r /= 255;
		g /= 255;
		b /= 255;
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const d = max - min;
		let h = 0;
		if (d > 0) {
			if (max === r) h = ((g - b) / d) % 6;
			else if (max === g) h = (b - r) / d + 2;
			else h = (r - g) / d + 4;
			h *= 60;
			if (h < 0) h += 360;
		}
		return [h, max === 0 ? 0 : d / max, max];
	}

	function classify(r: number, g: number, b: number): Color {
		const [h, s, v] = rgb2hsv(r, g, b);
		if (s < 0.28 && v > 0.5) return 'W';
		if (h < 15 || h >= 335) return 'R';
		if (h < 45) return 'O';
		if (h < 78) return 'Y';
		if (h < 170) return 'G';
		if (h < 275) return 'B';
		return 'R';
	}

	let sampleCanvas: HTMLCanvasElement | null = null;

	function sampleGrid(): { colors: Color[]; raw: [number, number, number][] } | null {
		if (!videoEl || videoEl.videoWidth === 0) return null;
		const w = videoEl.videoWidth;
		const h = videoEl.videoHeight;
		sampleCanvas ??= document.createElement('canvas');
		sampleCanvas.width = w;
		sampleCanvas.height = h;
		const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;
		ctx.drawImage(videoEl, 0, 0);
		const side = Math.min(w, h) * 0.55;
		const x0 = (w - side) / 2;
		const y0 = (h - side) / 2;
		const got: Color[] = [];
		const raw: [number, number, number][] = [];
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) {
				const cx = Math.round(x0 + ((c + 0.5) * side) / 3);
				const cy = Math.round(y0 + ((r + 0.5) * side) / 3);
				const n = 8;
				const data = ctx.getImageData(cx - n, cy - n, n * 2, n * 2).data;
				let rr = 0;
				let gg = 0;
				let bb = 0;
				const px = data.length / 4;
				for (let i = 0; i < data.length; i += 4) {
					rr += data[i];
					gg += data[i + 1];
					bb += data[i + 2];
				}
				raw.push([rr / px, gg / px, bb / px]);
				got.push(classify(rr / px, gg / px, bb / px));
			}
		}
		return { colors: got, raw };
	}

	/** Reclassify scanned stickers against this cube's own sampled center colors. */
	function recalibrate() {
		const anchors: { color: Color; c: [number, number, number] }[] = [];
		for (let fi = 0; fi < 6; fi++) {
			const raw = raws[fi * 9 + 4];
			if (!raw) return;
			anchors.push({ color: FACE_COLOR[FACES[fi]], c: raw });
		}
		const feat = ([r, g, b]: [number, number, number]) => {
			const sum = Math.max(1, r + g + b);
			return [r / sum, g / sum, (r + g + b) / 765];
		};
		for (let i = 0; i < 54; i++) {
			const raw = raws[i];
			if (!raw || i % 9 === 4) continue;
			const f = feat(raw);
			let best: Color = anchors[0].color;
			let bestD = Infinity;
			for (const a of anchors) {
				const fa = feat(a.c);
				const d = (f[0] - fa[0]) ** 2 + (f[1] - fa[1]) ** 2 + 0.15 * (f[2] - fa[2]) ** 2;
				if (d < bestD) {
					bestD = d;
					best = a.color;
				}
			}
			cells[i] = best;
		}
	}

	function commitFace(got: Color[], raw: [number, number, number][]) {
		const step = STEPS[stepIdx];
		const fi = FACES.indexOf(step.face);
		got[4] = step.color;
		for (let k = 0; k < 9; k++) {
			cells[fi * 9 + k] = got[k];
			raws[fi * 9 + k] = raw[k];
		}
		centerWarn = '';
		justCaptured = true;
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => (justCaptured = false), 700);
		if (stepIdx < STEPS.length - 1) stepIdx++;
		else {
			recalibrate();
			phase = 'review';
		}
	}

	function captureManual() {
		const sample = sampleGrid();
		if (!sample) return;
		const step = STEPS[stepIdx];
		const warn =
			sample.colors[4] !== step.color
				? `Center terdeteksi ${COLOR_NAME_ID[sample.colors[4]]}, seharusnya ${COLOR_NAME_ID[step.color]}. Hasil tetap disimpan — perbaiki nanti di editor kalau salah.`
				: '';
		commitFace(sample.colors, sample.raw);
		centerWarn = warn;
	}

	function gotoFace(i: number, target: Phase) {
		stepIdx = i;
		centerWarn = '';
		if (target === 'camera' && phase !== 'camera') startCam();
		else phase = target;
	}

	// ---- wizard (manual per-face input) ----
	function wizardPaint(k: number) {
		if (k === 4) return;
		const fi = FACES.indexOf(STEPS[stepIdx].face);
		cells[fi * 9 + k] = brush;
		raws[fi * 9 + k] = null;
	}

	const wizardFace = $derived.by(() => {
		const fi = FACES.indexOf(STEPS[stepIdx].face);
		return cells.slice(fi * 9, fi * 9 + 9);
	});

	function wizardNext() {
		if (stepIdx < STEPS.length - 1) stepIdx++;
		else phase = 'review';
	}

	// ---- review / validation ----
	const OFFSET: Record<string, [number, number]> = {
		U: [0, 3],
		L: [3, 0],
		F: [3, 3],
		R: [3, 6],
		B: [3, 9],
		D: [6, 3]
	};

	function cellPos(i: number): { r: number; c: number } {
		const face = FACES[Math.floor(i / 9)];
		const [ro, co] = OFFSET[face];
		const k = i % 9;
		return { r: ro + Math.floor(k / 3) + 1, c: co + (k % 3) + 1 };
	}

	function paint(i: number) {
		if (i % 9 === 4) return;
		cells[i] = brush;
		raws[i] = null;
	}

	const filled = $derived(cells.every((c) => c !== null));
	const check = $derived.by(
		(): { errors: string[]; bad: Set<number>; moveCount: number | null } => {
			if (!filled) {
				const missing = cells.filter((c) => c === null).length;
				return {
					errors: [`Masih ada ${missing} stiker yang belum diisi.`],
					bad: new Set(),
					moveCount: null
				};
			}
			const state = cells as CubeState;
			const issues = validateStateDetailed(state);
			if (issues.length) {
				return {
					errors: [...new Set(issues.map((i) => i.msg))],
					bad: new Set(issues.flatMap((i) => i.stickers)),
					moveCount: null
				};
			}
			try {
				const sol = solveFromState(state);
				return { errors: [], bad: new Set(), moveCount: sol.moveCount };
			} catch {
				return {
					errors: [
						'Kombinasi ini tidak mungkin dari kubus normal — biasanya satu-dua stiker keliru. Periksa lagi warnanya.'
					],
					bad: new Set(),
					moveCount: null
				};
			}
		}
	);

	function start() {
		if (check.errors.length) return;
		onResult([...(cells as CubeState)]);
	}
</script>

<div class="overlay" role="dialog" aria-modal="true" aria-label="Masukkan kubus">
	<div class="panel">
		<div class="head">
			<h2>🧩 Masukkan kubusmu</h2>
			<button class="close" onclick={onClose} aria-label="Tutup">✕</button>
		</div>

		{#if phase === 'choose'}
			<p class="instruction">
				Kubusmu sudah teracak dan mau diselesaikan? Beri tahu kondisinya dengan salah satu cara:
			</p>
			<div class="modes">
				<button class="mode" onclick={() => gotoFace(0, 'wizard')}>
					<span class="mode-icon">✏️</span>
					<span class="mode-title">Isi manual per sisi</span>
					<span class="mode-desc"
						>Ketuk warna satu per satu, sisi demi sisi. Paling akurat — ±2 menit.</span
					>
				</button>
				<button class="mode" onclick={() => gotoFace(0, 'camera')}>
					<span class="mode-icon">📷</span>
					<span class="mode-title">Scan kamera</span>
					<span class="mode-desc"
						>Foto 6 sisi, warna terdeteksi otomatis. Butuh pencahayaan bagus; hasil bisa
						dikoreksi.</span
					>
				</button>
			</div>
		{:else if phase === 'camera'}
			<p class="instruction">
				<strong>Sisi {stepIdx + 1}/6 — {COLOR_NAME_ID[STEPS[stepIdx].color]}.</strong>
				{STEPS[stepIdx].holdCam}
			</p>
			<div class="cam-wrap" class:flash={justCaptured}>
				<!-- svelte-ignore a11y_media_has_caption -->
				<video bind:this={videoEl} class:mirror={mirrored} playsinline muted></video>
				<button
					class="mirror-toggle"
					onclick={() => (mirrored = !mirrored)}
					title="Balik tampilan kamera (mirror)"
				>
					🔁 Mirror {mirrored ? 'on' : 'off'}
				</button>
				<div class="frame" style:--fc={`var(--c-${STEPS[stepIdx].color})`}>
					<span class="frame-label">
						<span class="frame-dot"></span>
						Sisi {COLOR_NAME_ID[STEPS[stepIdx].color]}
					</span>
				</div>
				{#if justCaptured}
					<div class="captured">✓</div>
				{/if}
			</div>
			<p class="autostatus">
				Posisikan sisi {COLOR_NAME_ID[STEPS[stepIdx].color]} memenuhi bingkai, lalu tekan Ambil.
			</p>
			{#if centerWarn}
				<p class="warn">{centerWarn}</p>
			{/if}
			<div class="row">
				<button class="primary" onclick={captureManual}>
					📸 Ambil sisi {COLOR_NAME_ID[STEPS[stepIdx].color]}
				</button>
				<button onclick={() => (phase = 'wizard')}>✏️ Isi manual saja</button>
			</div>
			<div class="facechips">
				{#each STEPS as s, i}
					<button
						class="fchip"
						class:now={i === stepIdx}
						class:ok={faceDone(s.face)}
						style:--fc={`var(--c-${s.color})`}
						onclick={() => gotoFace(i, 'camera')}
						title={`Scan ulang sisi ${COLOR_NAME_ID[s.color]}`}
					>
						{s.color}
					</button>
				{/each}
			</div>
		{:else if phase === 'wizard'}
			{#if camError}
				<p class="warn">{camError}</p>
			{/if}
			<p class="instruction">
				<strong>Sisi {stepIdx + 1}/6 — {COLOR_NAME_ID[STEPS[stepIdx].color]}.</strong>
				{STEPS[stepIdx].holdManual}
			</p>
			<div class="wizard">
				<div class="bigface" style:--fc={`var(--c-${STEPS[stepIdx].color})`}>
					{#each wizardFace as c, k}
						<button
							class="bigcell"
							class:empty={c === null}
							class:center={k === 4}
							style:background={c ? `var(--c-${c})` : 'var(--surface2)'}
							onclick={() => wizardPaint(k)}
							disabled={k === 4}
							aria-label={k === 4 ? 'Center (terkunci)' : `Stiker ${k + 1}`}
						>
							{#if k === 4}🔒{/if}
						</button>
					{/each}
				</div>
				<div class="wizard-side">
					<p class="palette-hint">Pilih warna, lalu ketuk stikernya:</p>
					<div class="palette">
						{#each COLORS as c}
							<button
								class="swatch"
								class:sel={brush === c}
								class:full={counts[c] >= 9}
								style:background={`var(--c-${c})`}
								onclick={() => (brush = c)}
								title={`${COLOR_NAME_ID[c]} (${counts[c]}/9)`}
							>
								<span class="swatch-count">{counts[c]}</span>
							</button>
						{/each}
					</div>
					<p class="palette-note">Angka = sudah terpakai (maks 9 per warna). Center terkunci.</p>
				</div>
			</div>
			<div class="row">
				<button onclick={() => stepIdx > 0 && stepIdx--} disabled={stepIdx === 0}>← Sisi sebelumnya</button>
				<button class="primary" onclick={wizardNext} disabled={!faceDone(STEPS[stepIdx].face)}>
					{stepIdx < STEPS.length - 1
						? `Lanjut: sisi ${COLOR_NAME_ID[STEPS[stepIdx + 1].color]} →`
						: 'Selesai — periksa semua'}
				</button>
			</div>
			<div class="facechips">
				{#each STEPS as s, i}
					<button
						class="fchip"
						class:now={i === stepIdx}
						class:ok={faceDone(s.face)}
						style:--fc={`var(--c-${s.color})`}
						onclick={() => gotoFace(i, 'wizard')}
					>
						{s.color}
					</button>
				{/each}
			</div>
		{:else}
			<p class="instruction">
				Periksa hasilnya. Stiker <span class="bad-demo">berkedip merah</span> = sumber masalah —
				pilih warna lalu ketuk untuk memperbaiki. Center terkunci.
			</p>
			<div class="editor">
				<div class="net">
					{#each cells as color, i}
						{@const p = cellPos(i)}
						<button
							class="cell"
							class:empty={color === null}
							class:center={i % 9 === 4}
							class:bad={check.bad.has(i)}
							style:grid-row={p.r}
							style:grid-column={p.c}
							style:background={color ? `var(--c-${color})` : 'var(--surface2)'}
							onclick={() => paint(i)}
							aria-label={`Stiker ${i}`}
						></button>
					{/each}
				</div>
				<div class="wizard-side">
					<div class="palette">
						{#each COLORS as c}
							<button
								class="swatch"
								class:sel={brush === c}
								class:full={counts[c] >= 9}
								style:background={`var(--c-${c})`}
								onclick={() => (brush = c)}
								title={`${COLOR_NAME_ID[c]} (${counts[c]}/9)`}
							>
								<span class="swatch-count">{counts[c]}</span>
							</button>
						{/each}
					</div>
					<p class="palette-note">Angka = terpakai (maks 9 per warna).</p>
				</div>
			</div>
			{#if check.errors.length}
				<ul class="errors">
					{#each check.errors.slice(0, 4) as e}
						<li>{e}</li>
					{/each}
				</ul>
			{:else}
				<p class="ok-msg">✔ Pola valid dan bisa diselesaikan — sekitar {check.moveCount} gerakan.</p>
			{/if}
			<div class="row">
				<button class="primary" disabled={check.errors.length > 0} onclick={start}>
					Mulai tutorial dari kubusku
				</button>
				<button onclick={() => gotoFace(0, 'wizard')}>✏️ Isi ulang per sisi</button>
				<button onclick={() => gotoFace(0, 'camera')}>📷 Scan kamera</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.overlay {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.65);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 50;
		padding: 16px;
	}
	.panel {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 18px 20px;
		width: min(640px, 100%);
		max-height: 92vh;
		overflow-y: auto;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 8px;
	}
	.head h2 {
		margin: 0;
		font-size: 18px;
	}
	.close {
		background: none;
		border: none;
		font-size: 16px;
		color: var(--muted);
		padding: 4px 8px;
	}
	.instruction {
		color: var(--muted);
		font-size: 14px;
		margin: 0 0 12px;
	}
	.instruction strong {
		color: var(--text);
	}

	.modes {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	@media (max-width: 540px) {
		.modes {
			grid-template-columns: 1fr;
		}
	}
	.mode {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		text-align: left;
		padding: 16px;
		background: var(--surface2);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.mode:hover {
		border-color: var(--accent);
	}
	.mode-icon {
		font-size: 26px;
	}
	.mode-title {
		font-weight: 600;
		font-size: 15px;
	}
	.mode-desc {
		color: var(--muted);
		font-size: 13px;
		line-height: 1.45;
	}

	.cam-wrap {
		position: relative;
		background: #000;
		border-radius: 10px;
		overflow: hidden;
		aspect-ratio: 4 / 3;
	}
	video {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	video.mirror {
		transform: scaleX(-1);
	}
	.mirror-toggle {
		position: absolute;
		right: 10px;
		bottom: 10px;
		z-index: 2;
		font-size: 12px;
		padding: 6px 10px;
		background: rgb(0 0 0 / 0.55);
		border: 1px solid rgb(255 255 255 / 0.25);
	}
	.cam-wrap.flash {
		animation: flash 0.7s ease-out;
	}
	@keyframes flash {
		0% {
			box-shadow: 0 0 0 3px var(--c-G);
		}
		100% {
			box-shadow: 0 0 0 3px transparent;
		}
	}
	.captured {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 64px;
		color: var(--c-G);
		background: rgb(0 0 0 / 0.35);
		pointer-events: none;
	}
	.frame {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		width: min(55%, 55vh);
		aspect-ratio: 1;
		border: 4px solid var(--fc);
		border-radius: 14px;
		box-shadow:
			0 0 0 9999px rgb(0 0 0 / 0.35),
			0 0 18px 1px var(--fc);
		pointer-events: none;
	}
	.frame-label {
		position: absolute;
		top: -14px;
		left: 50%;
		transform: translate(-50%, -100%);
		display: flex;
		align-items: center;
		gap: 7px;
		background: rgb(0 0 0 / 0.6);
		border: 1px solid var(--fc);
		border-radius: 999px;
		padding: 4px 12px;
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}
	.frame-dot {
		width: 11px;
		height: 11px;
		border-radius: 3px;
		background: var(--fc);
	}
	.autostatus {
		color: var(--muted);
		font-size: 13.5px;
		margin: 10px 0 0;
	}

	.row {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		margin-top: 12px;
	}
	button {
		background: var(--surface2);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 9px 14px;
		font-size: 14px;
	}
	button.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
		font-weight: 600;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.facechips {
		display: flex;
		gap: 6px;
		margin-top: 12px;
	}
	.fchip {
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: 12px;
		padding: 6px 10px;
		border-left: 10px solid var(--fc);
		opacity: 0.55;
	}
	.fchip.ok {
		opacity: 1;
	}
	.fchip.now {
		outline: 2px solid var(--accent);
		opacity: 1;
	}

	/* wizard */
	.wizard {
		display: flex;
		gap: 20px;
		align-items: flex-start;
		flex-wrap: wrap;
	}
	.bigface {
		display: grid;
		grid-template-columns: repeat(3, clamp(54px, 16vw, 76px));
		grid-template-rows: repeat(3, clamp(54px, 16vw, 76px));
		gap: 5px;
		padding: 10px;
		border: 3px solid var(--fc);
		border-radius: 14px;
		background: var(--plastic);
	}
	.bigcell {
		padding: 0;
		border: 1px solid rgb(0 0 0 / 0.45);
		border-radius: 8px;
		font-size: 15px;
	}
	.bigcell.empty {
		border: 2px dashed var(--line-strong);
	}
	.bigcell.center {
		cursor: not-allowed;
	}
	.wizard-side {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 200px;
	}
	.palette-hint {
		margin: 0;
		font-size: 13px;
		color: var(--muted);
	}
	.palette {
		display: grid;
		grid-template-columns: repeat(3, 44px);
		gap: 7px;
	}
	.swatch {
		position: relative;
		height: 44px;
		padding: 0;
		border-radius: 8px;
		border: 2px solid transparent;
	}
	.swatch.sel {
		border-color: #fff;
		outline: 2px solid var(--accent);
	}
	.swatch-count {
		position: absolute;
		right: 3px;
		bottom: 2px;
		font-size: 10.5px;
		font-family: var(--font-mono);
		font-weight: 700;
		color: rgb(0 0 0 / 0.65);
	}
	.swatch.full .swatch-count {
		color: rgb(0 0 0 / 1);
	}
	.palette-note {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}

	/* review */
	.editor {
		display: flex;
		gap: 18px;
		align-items: flex-start;
		flex-wrap: wrap;
	}
	.net {
		display: grid;
		grid-template-columns: repeat(12, 26px);
		grid-template-rows: repeat(9, 26px);
		gap: 3px;
	}
	.cell {
		padding: 0;
		border: 1px solid rgb(0 0 0 / 0.4);
		border-radius: 4px;
	}
	.cell.empty {
		border-style: dashed;
		border-color: var(--line-strong);
	}
	.cell.center {
		cursor: not-allowed;
		box-shadow: inset 0 0 0 2px rgb(0 0 0 / 0.45);
	}
	.cell.bad {
		animation: bad-pulse 0.9s ease-in-out infinite;
		z-index: 1;
	}
	@keyframes bad-pulse {
		0%,
		100% {
			outline: 2px solid var(--c-R);
			outline-offset: 1px;
		}
		50% {
			outline: 2px solid transparent;
			outline-offset: 1px;
		}
	}
	.bad-demo {
		color: var(--c-R);
		font-weight: 600;
	}

	.warn {
		color: var(--c-O);
		font-size: 13.5px;
		margin: 10px 0 0;
	}
	.errors {
		color: var(--c-R);
		font-size: 13.5px;
		margin: 12px 0 0;
		padding-left: 18px;
	}
	.ok-msg {
		color: var(--c-G);
		font-size: 13.5px;
		margin: 12px 0 0;
	}
</style>
