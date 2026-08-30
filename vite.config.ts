import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter({ fallback: undefined }),
			paths: {
				// GitHub Pages serves the site under /<repo>; CI sets BASE_PATH=/kubik
				base: (process.env.BASE_PATH ?? '') as '' | `/${string}`
			}
		})
	]
});
