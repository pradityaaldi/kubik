<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		COLORS,
		COLOR_NAME_ID,
		FACES,
		FACE_COLOR,
		type Color,
		type CubeState,
		type Face,
		validateState
	} from '$lib/cube';
	import { solveFromState } from '$lib/solver';

	let {
		onResult,
		onClose
	}: { onResult: (state: CubeState) => void; onClose: () => void } = $props();

	// scan order + how to hold the cube for each shot (yellow up, green front baseline)
	const SCAN_STEPS: { face: Face; color: Color; hold: string }[] = [
		{ face: 'F', color: 'G', hold: 'Kuning di atas, sisi HIJAU menghadap kamera.' },
		{ face: 'R', color: 'O', hold: 'Putar kubus ke kiri: sisi ORANYE menghadap kamera. Kuning tetap di atas.' },
		{ face: 'B', color: 'B', hold: 'Putar ke kiri lagi: sisi BIRU menghadap kamera. Kuning tetap di atas.' },
		{ face: 'L', color: 'R', hold: 'Putar ke kiri lagi: sisi MERAH menghadap kamera. Kuning tetap di atas.' },
		{ face: 'U', color: 'Y', hold: 'Kembalikan hijau ke depan, lalu miringkan ke depan: sisi KUNING menghadap kamera, hijau menghadap lantai.' },
		{ face: 'D', color: 'W', hold: 'Dari hijau di depan, miringkan ke belakang: sisi PUTIH menghadap kamera, hijau menghadap atas.' }
	];

	type Phase = 'camera' | 'review';
	let phase = $state<Phase>('camera');
	let stepIdx = $state(0);
	let camError = $state('');
	let centerWarn = $state('');

	let justCaptured = $state(false);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;
	// front camera: mirrored preview feels natural; rear camera: unmirrored.
	// Display-only — detection always reads the raw frame.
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

	// ---- camera ----
	let videoEl: HTMLVideoElement | undefined = $state();
	let stream: MediaStream | null = null;

	async function startCam() {
		camError = '';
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
			camError =
				'Kamera tidak tersedia atau izin ditolak. Isi warna kubusmu secara manual di bawah.';
			phase = 'review';
		}
	}

	function stopCam() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	onMount(startCam);
	onDestroy(() => {
		stopCam();
		clearTimeout(flashTimer);
	});

	$effect(() => {
		if (phase === 'review') stopCam();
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

	/** Read the 3x3 grid inside the guide box from the raw (unmirrored) frame. */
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

	/**
	 * Reclassify every scanned sticker against this cube's own center colors.
	 * The 6 centers are known (color scheme), so their sampled RGB values are
	 * calibration anchors — robust to dingy whites, dark yellows, bad lighting.
	 */
	function recalibrate() {
		const anchors: { color: Color; c: [number, number, number] }[] = [];
		for (let fi = 0; fi < 6; fi++) {
			const raw = raws[fi * 9 + 4];
			if (!raw) return; // need all 6 centers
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
				const d =
					(f[0] - fa[0]) ** 2 + (f[1] - fa[1]) ** 2 + 0.15 * (f[2] - fa[2]) ** 2;
				if (d < bestD) {
					bestD = d;
					best = a.color;
				}
			}
			cells[i] = best;
		}
	}

	function commitFace(got: Color[], raw: [number, number, number][]) {
		const step = SCAN_STEPS[stepIdx];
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
		if (stepIdx < SCAN_STEPS.length - 1) stepIdx++;
		else {
			recalibrate();
			phase = 'review';
		}
	}

	function captureManual() {
		const sample = sampleGrid();
		if (!sample) return;
		const step = SCAN_STEPS[stepIdx];
		const warn =
			sample.colors[4] !== step.color
				? `Center terdeteksi ${COLOR_NAME_ID[sample.colors[4]]}, seharusnya ${COLOR_NAME_ID[step.color]}. Hasil tetap disimpan — perbaiki nanti di editor kalau salah.`
				: '';
		commitFace(sample.colors, sample.raw);
		centerWarn = warn;
	}

	function retake(i: number) {
		stepIdx = i;
		centerWarn = '';
		if (phase === 'review') {
			phase = 'camera';
			startCam();
		}
	}

	function skipToManual() {
		phase = 'review';
	}

	// ---- review / manual editing ----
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
		if (i % 9 === 4) return; // center locked
		cells[i] = brush;
	}

	const filled = $derived(cells.every((c) => c !== null));
	const check = $derived.by((): { errors: string[]; moveCount: number | null } => {
		if (!filled) {
			const missing = cells.filter((c) => c === null).length;
			return { errors: [`Masih ada ${missing} stiker yang belum diisi.`], moveCount: null };
		}
		const state = cells as CubeState;
		const errors = validateState(state);
		if (errors.length) return { errors, moveCount: null };
		try {
			const sol = solveFromState(state);
			return { errors: [], moveCount: sol.moveCount };
		} catch {
			return {
				errors: [
					'Kombinasi ini tidak mungkin dari kubus normal (biasanya ada stiker salah scan). Periksa lagi warnanya.'
				],
				moveCount: null
			};
		}
	});

	function start() {
		if (check.errors.length) return;
		onResult([...(cells as CubeState)]);
	}

	function faceDone(face: Face): boolean {
		const fi = FACES.indexOf(face);
		return cells.slice(fi * 9, fi * 9 + 9).every((c) => c !== null);
	}
</script>

<div class="overlay" role="dialog" aria-modal="true" aria-label="Scan kubus">
	<div class="panel">
		<div class="head">
			<h2>📷 Scan kubusmu</h2>
			<button class="close" onclick={onClose} aria-label="Tutup">✕</button>
		</div>

		{#if phase === 'camera'}
			<p class="instruction">
				<strong>Sisi {stepIdx + 1}/6 — {COLOR_NAME_ID[SCAN_STEPS[stepIdx].color]}.</strong>
				{SCAN_STEPS[stepIdx].hold}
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
				<div class="frame" style:--fc={`var(--c-${SCAN_STEPS[stepIdx].color})`}>
					<span class="frame-label">
						<span class="frame-dot"></span>
						Sisi {COLOR_NAME_ID[SCAN_STEPS[stepIdx].color]}
					</span>
				</div>
				{#if justCaptured}
					<div class="captured">✓</div>
				{/if}
			</div>
			<p class="autostatus">
				Posisikan sisi {COLOR_NAME_ID[SCAN_STEPS[stepIdx].color]} memenuhi bingkai, lalu tekan
				Ambil.
			</p>
			{#if centerWarn}
				<p class="warn">{centerWarn}</p>
			{/if}
			<div class="row">
				<button class="primary" onclick={captureManual}>
					📸 Ambil sisi {COLOR_NAME_ID[SCAN_STEPS[stepIdx].color]}
				</button>
				<button onclick={skipToManual}>Isi manual saja</button>
			</div>
			<div class="facechips">
				{#each SCAN_STEPS as s, i}
					<button
						class="fchip"
						class:now={i === stepIdx}
						class:ok={faceDone(s.face)}
						style:--fc={`var(--c-${s.color})`}
						onclick={() => retake(i)}
						title={`Scan ulang sisi ${COLOR_NAME_ID[s.color]}`}
					>
						{s.color}
					</button>
				{/each}
			</div>
		{:else}
			{#if camError}
				<p class="warn">{camError}</p>
			{:else}
				<p class="instruction">
					Periksa hasil scan. Salah warna? Pilih warna di bawah lalu klik stikernya. Center
					terkunci (patokan pegangan).
				</p>
			{/if}
			<div class="editor">
				<div class="net">
					{#each cells as color, i}
						{@const p = cellPos(i)}
						<button
							class="cell"
							class:empty={color === null}
							class:center={i % 9 === 4}
							style:grid-row={p.r}
							style:grid-column={p.c}
							style:background={color ? `var(--c-${color})` : 'var(--surface2)'}
							onclick={() => paint(i)}
							aria-label={`Stiker ${i}`}
						></button>
					{/each}
				</div>
				<div class="palette">
					{#each COLORS as c}
						<button
							class="swatch"
							class:sel={brush === c}
							style:background={`var(--c-${c})`}
							onclick={() => (brush = c)}
							aria-label={COLOR_NAME_ID[c]}
							title={COLOR_NAME_ID[c]}
						></button>
					{/each}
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
				<button onclick={() => retake(0)}>Scan ulang dengan kamera</button>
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
		width: min(620px, 100%);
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
	.autostatus {
		color: var(--muted);
		font-size: 13.5px;
		margin: 10px 0 0;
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
	.palette {
		display: grid;
		grid-template-columns: repeat(3, 34px);
		gap: 6px;
	}
	.swatch {
		height: 34px;
		padding: 0;
		border-radius: 6px;
		border: 2px solid transparent;
	}
	.swatch.sel {
		border-color: #fff;
		outline: 2px solid var(--accent);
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
