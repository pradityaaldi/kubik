# Kubix

Tutorial interaktif menyelesaikan kubus Rubik 3×3 dari acakan apa pun, dengan metode pemula (layer-by-layer), dibangun dengan SvelteKit + Svelte 5.

## Fitur

- **Acakan berbeda setiap kali** — tombol acak, input acakan sendiri, dan URL yang bisa dibagikan (`?s=R U2 F' ...`).
- **Scan kubus asli** — kubus yang sudah teracak (acakan tak diketahui) bisa discan lewat kamera (6 sisi, deteksi warna otomatis + koreksi manual) atau diisi manual di editor jaring; state divalidasi (komposisi kepingan + uji-solve) lalu tutorial dimulai langsung dari kondisi kubusmu. URL: `?st=<54 huruf warna>`.
- **Solver metode pemula 7 tahap**: palang putih → sudut lapisan pertama → lapisan kedua → palang kuning → posisi palang kuning → posisi sudut kuning → orientasi sudut kuning.
- **Kubus 3D CSS** dengan animasi putaran layer, bisa diseret untuk melihat sisi lain, plus jaring 2D.
- **Ikuti di kubus asli**: terapkan acakan ke kubus yang sudah jadi (kuning di atas, hijau di depan), lalu ikuti langkah demi langkah. Keyboard: `←` `→` maju/mundur, `spasi` putar langkah.

## Menjalankan

```bash
npm install
npm run dev      # development
npm run build    # produksi
npm run preview  # pratinjau build
```

## Verifikasi solver

Solver diuji properti: ribuan acakan acak harus terselesaikan dan replay langkah harus menghasilkan kubus utuh.

```bash
npx tsx scripts/test-solver.ts 1000
```

## Struktur

- `src/lib/cube.ts` — model facelet 54 stiker; tabel gerakan dibangkitkan dari geometri (rotasi vektor), bukan ditulis tangan.
- `src/lib/solver.ts` — solver 7 tahap: BFS per kepingan untuk palang putih, algoritma standar (sexy move, sisip kanan/kiri, Sune, `R' D' R D`) untuk sisanya, dengan aksi algoritma diverifikasi lewat simulasi saat inisialisasi.
- `src/lib/player.svelte.ts` — state pemutaran tutorial (runes).
- `src/lib/components/Cube3D.svelte`, `CubeNet.svelte` — visualisasi.
