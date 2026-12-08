---
trigger: always_on
---

# ME3105 Permanent Guardrails — Portal METEODAY

Aturan ini **WAJIB DIPATUHI DI SEMUA SESI** selama perancangan, pengolahan data, penulisan kode, pengujian, dan dokumentasi proyek tugas besar **METEODAY**. Pelanggaran terhadap salah satu butir di bawah ini tidak diperbolehkan.

---

## 1. Stack Keras (Hard Tech Stack)

- **Frontend Murni**:
  - **HTML5 semantik** (`<header>`, `<nav>`, `<main>`, `<section>`, `<aside>`, `<article>`, `<figure>`, `<footer>`, form controls native HTML5).
  - **CSS3 eksternal** pada `css/style.css` menggunakan **Flexbox**, **CSS Grid**, **CSS Custom Properties (`:root`)**, dan **`@media` queries** responsif.
  - **Vanilla JavaScript (ES6)** murni pada `js/logic.js`, `js/map.js`, `js/charts.js`, dan `js/app.js` dimuat berurutan tanpa build step.
- **Pustaka Eksternal Frontend HANYA 2 Pustaka via CDN**:
  1. **Leaflet.js v1.9.4** (CSS + JS via CDN resmi)
  2. **Chart.js v4** (JS via CDN resmi)
  *(Tipografi `IBM Plex Sans` dan `IBM Plex Mono` boleh dimuat via Google Fonts dengan fallback system sans-serif/monospace).*
- **LARANGAN KERAS (Hard Ban)**:
  - **DILARANG** menggunakan React, Vue, Angular, Svelte, Solid, Alpine, atau framework/library UI JS lainnya.
  - **DILARANG** menggunakan Tailwind CSS, Bootstrap, Bulma, Materialize, atau framework CSS lainnya.
  - **DILARANG** menggunakan jQuery, D3.js, Highcharts, Plotly, Mapbox GL, OpenLayers, Three.js, atau library pihak ketiga tambahan di browser.
  - **DILARANG** menggunakan bundler/transpiler (Vite, Webpack, Parcel, Rollup, Babel, esbuild, TypeScript compile step, atau `node_modules` untuk frontend).
- **Pipeline Pengolahan Data & Backend Lokal**:
  - Pengolahan data, interpolasi IDW, ekstraksi/pengolahan LST, pembuatan plot `windrose` dan `boxplot`, serta ekspor JSON/GeoJSON dilakukan secara **offline** di `python_pipeline/` menggunakan Python 3 (`pandas`, `numpy`, `geopandas`, `matplotlib`, `sqlite3`).
  - Opsi utama web berjalan **tanpa server backend wajib** (membaca `data/*.json` & `data/zona.geojson` via `fetch()` + menyimpan laporan warga di `localStorage`). `backend/server.py` (Python lokal + SQLite `data/schema.sql`) bersifat jalur aktif opsional yang kompatibel penuh dengan kontrak data yang sama.

---

## 2. Batasan Ruang Lingkup Keras (Hard Scope Boundaries)

- **TIDAK ADA** fitur login, register, manajemen akun pengguna, autentikasi, atau role/session management.
- **TIDAK ADA** database cloud berbayar (Firebase, Supabase, AWS RDS, MongoDB Atlas, PlanetScale, dll.). Basis data relasional 3NF hanya dibangun secara lokal di SQLite (`data/schema.sql`) lalu diekspor menjadi berkas statis di `data/`.
- **TIDAK ADA** model Machine Learning / Deep Learning / prediksi neural di frontend maupun backend. Penilaian kelayakan 5 aktivitas harian wajib menggunakan logika deterministik berbasis percabangan `if-else` dan operator logika (`&&`, `||`) sesuai materi Minggu 09 ME3105.
- **TIDAK ADA** visualisasi 3D WebGL, Cesium, Deck.gl, atau terrain 3D.
- **TIDAK ADA** pemrosesan citra satelit secara live di server ataupun pemanggilan runtime Google Earth Engine dari browser. Skrip `python_pipeline/gee_lst_bandung.js` dijalankan offline di GEE Code Editor / pipeline offline dan hasilnya disajikan sebagai raster PNG statis (`img/raster_lst.png`) melalui `L.imageOverlay`.

---

## 3. Standar Spasial & Kartografi

- **Sistem Referensi Koordinat**: Seluruh data vektor, titik lokasi, poligon zona, dan bounding box raster wajib menggunakan **WGS 84 (`EPSG:4326`)**.
- **Format Koordinat**:
  - Disimpan dan dipertukarkan dalam **Decimal Degrees (DD)** (`lat_dd`, `lon_dd`) dengan presisi 6 desimal untuk titik master lokasi.
  - Wajib menyediakan konversi presisi **DD ke DMS** (*Degrees-Minutes-Seconds*, presisi detik 2 desimal, hemisfer `LU/LS` dan `BT/BB`) setiap kali lokasi dipilih atau peta diklik.
- **Konvensi Urutan Koordinat (Kritis Anti-Bug)**:
  - **GeoJSON (RFC 7946)**: urutan pasangan adalah `[lon_dd, lat_dd]`.
  - **Leaflet.js API (`L.marker`, `L.circle`, `L.polyline`, `L.imageOverlay`)**: urutan pasangan adalah `[lat_dd, lon_dd]`.
- **Wilayah Kajian Terkunci**: Tepat **10 titik strategis Cekungan Bandung (`LOC01`–`LOC10`)** yang terpetakan ke **8 zona kecamatan (`Z01`–`Z08`)** sebagaimana dikunci di `.agent/rules/02-contracts.md`.
- **Anatomi Peta Wajib**: Skala metrik (`L.control.scale({ metric: true, imperial: false })`), arah utara kartografis, legenda dinamis, serta atribusi sumber peta & data.

---

## 4. Keamanan, Normalisasi Data & Integritas Kode

- **Keamanan DOM / Anti-XSS Mutlak**:
  - **DILARANG KERAS** memasukkan data input pengguna (seperti `nama_pelapor`, `catatan`, `kondisi`) atau string dinamis apa pun yang memuat data warga ke `innerHTML`, `outerHTML`, `insertAdjacentHTML`, atau `document.write()`.
  - **WAJIB** membangun node DOM secara aman menggunakan `document.createElement()`, `textContent`, dan `setAttribute()`, termasuk untuk isi popup Leaflet laporan warga dan baris daftar laporan.
- **Validasi Ganda Formulir**: Formulir laporan cuaca warga wajib menggunakan atribut validasi HTML5 (`required`, `minlength`, `maxlength`) sekaligus validasi JavaScript (`MeteoLogic.validasiLaporanWarga`) sebelum disimpan.
- **Single Source of Truth Lock**:
  - **DILARANG** mengubah nama key JSON/GeoJSON, nama tabel/kolom SQL, ID elemen DOM HTML, atau nama/parameter/return-value fungsi publik (`window.MeteoLogic`, `window.MeteoMap`, `window.MeteoCharts`, `window.MeteoApp`) tanpa terlebih dahulu memperbarui `.agent/rules/02-contracts.md` dan menyinkronkan seluruh modul terdampak.
- **Normalisasi Basis Data 3NF**: `data/schema.sql` wajib mempertahankan tepat 5 tabel 3NF (`tb_zona`, `tb_lokasi`, `tb_cuaca`, `tb_aturan_aktivitas`, `tb_laporan_warga`) dengan kunci primer (PK) dan kunci asing (FK) yang valid tanpa ketergantungan transitif.
- **Panduan Estetika & Visualisasi**:
  - Saat mengedit HTML/CSS, wajib merujuk `.agent/skills/meteoday-editorial-ui/SKILL.md`.
  - Saat membuat/mengedit plot Matplotlib, raster, atau konfigurasi Chart.js, wajib merujuk `.agent/skills/meteo-scientific-viz/SKILL.md`.

---

## 5. Identitas Resmi Proyek & Tim

Seluruh halaman web (footer/tentang), dokumentasi, dan header skrip wajib konsisten menggunakan metadata resmi berikut:

- **Nama Portal**: METEODAY — *Portal Informasi Meteorologi untuk Perencanaan Aktivitas Harian di Wilayah Cekungan Bandung*
- **Mata Kuliah**: ME3105 Sistem Informasi Meteorologi
- **Program Studi / Fakultas / Institusi**: Program Studi Meteorologi, Fakultas Ilmu dan Teknologi Kebumian (FITB), Institut Teknologi Bandung (ITB)
- **Tahun**: 2026
- **Dosen Pengampu**: Mamad Tamamadin, S.Si., M.Si., Ph.D. dan Rachmy Fitriani, S.Si., M.Si.
- **Tim Penyusun — Kelompok 8**:

| No | Nama Lengkap | NIM | Peran Utama (Laporan Bab IV) |
|---:|---|---|---|
| 1 | Atiqah Azalia Nibroos | 12824054 | Pengolahan Data & Python/GEE |
| 2 | Gias Sabik Putra Ellegi | 12824055 | Antarmuka UI/CSS & Chart.js |
| 3 | Yohanida Azahra Rahmadewi | 12824056 | Pengolahan Data & Python/GEE |
| 4 | Desi Natalia Sagala | 12824057 | Basis Data & Logika JavaScript |
| 5 | Ghazazka Razki Gunawan | 12824058 | Basis Data & Logika JavaScript |
| 6 | Muhammad Asyrofi | 12824059 | WebGIS & Pemetaan Leaflet |
| 7 | Abiel Diva Ayu Nurani | 12824064 | WebGIS & Pemetaan Leaflet |
