<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Kubix — Tutorial Interaktif Rubik 3×3</title>
	<meta
		name="description"
		content="Tutorial interaktif menyelesaikan kubus Rubik 3×3 dari acakan apa pun, langkah demi langkah dengan metode pemula."
	/>
</svelte:head>

{@render children()}
