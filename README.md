# METEODAY — Portal Informasi Meteorologi untuk Perencanaan Aktivitas Harian di Wilayah Cekungan Bandung

Portal **WebGIS Meteorologi** berbasis standar *Swiss Atmospheric Instrument* untuk membantu sivitas akademika dan masyarakat Cekungan Bandung menilai kelayakan lima aktivitas harian secara spasial dan diurnal, memantau dinamika curah hujan serta suhu permukaan, dan melaporkan kondisi cuaca lapangan secara aman.

---

## 1. Identitas Proyek & Tim Penyusun

| Atribut | Keterangan |
|---|---|
| **Nama Portal** | **METEODAY** — *Portal Informasi Meteorologi untuk Perencanaan Aktivitas Harian di Wilayah Cekungan Bandung* |
| **Mata Kuliah** | **ME3105 Sistem Informasi Meteorologi** |
| **Program Studi / Fakultas** | Program Studi Meteorologi, Fakultas Ilmu dan Teknologi Kebumian (FITB) |
| **Institusi & Tahun** | Institut Teknologi Bandung (ITB) — 2026 |
| **Dosen Pengampu** | Mamad Tamamadin, S.Si., M.Si., Ph.D. &amp; Rachmy Fitriani, S.Si., M.Si. |
| **Wilayah Kajian** | Cekungan Bandung (`EPSG:4326` / WGS 84): **10 titik strategis (`LOC01`–`LOC10`)** pada **8 zona kecamatan (`Z01`–`Z08`)** |

### Daftar Anggota Kelompok 8

| No | Nama Lengkap | NIM | Peran Utama (Laporan Bab IV) |
|---:|---|---|---|
| 1 | Atiqah Azalia Nibroos | `12824054` | Pengolahan Data & Python/GEE |
| 2 | Gias Sabik Putra Ellegi | `12824055` | Antarmuka UI/CSS & Chart.js |
| 3 | Yohanida Azahra Rahmadewi | `12824056` | Pengolahan Data & Python/GEE |
| 4 | Desi Natalia Sagala | `12824057` | Basis Data & Logika JavaScript |
| 5 | Ghazazka Razki Gunawan | `12824058` | Basis Data & Logika JavaScript |
| 6 | Muhammad Asyrofi | `12824059` | WebGIS & Pemetaan Leaflet |
| 7 | Abiel Diva Ayu Nurani | `12824064` | WebGIS & Pemetaan Leaflet |

---

## 2. Arsitektur & Struktur Direktori

```text
meteoday/
├── .agent/
│   ├── rules/
│   │   ├── 01-me3105-guardrails.md      # Guardrail keras stack, CRS WGS 84, anti-XSS, identitas
│   │   └── 02-contracts.md              # Single Source of Truth (entitas, JSON, DOM ID, API JS)
│   └── skills/
│       ├── meteoday-editorial-ui/       # Panduan desain Swiss Atmospheric Instrument
│       └── meteo-scientific-viz/        # Standar palet, satuan SI & konvensi plot ilmiah
├── index.html                           # Struktur semantik HTML5 (zero inline JS/CSS, dilengkapi Panduan Pengguna)
├── css/
│   └── style.css                        # CSS3 eksternal murni (Grid, Flexbox, :root, @media responsif)
├── js/
│   ├── logic.js                         # window.MeteoLogic (skor 5 aktivitas, DD->DMS, Haversine, validasi)
│   ├── map.js                           # window.MeteoMap (Leaflet v1.9.4: 3 basemap, 4+1 overlay, rute)
│   ├── charts.js                        # window.MeteoCharts (Chart.js v4 Combo/Radar/Donut & Heatmap 7x24)
│   └── app.js                           # window.MeteoApp (Dual-Mode Data Adapter & orkestrasi state)
├── data/
│   ├── schema.sql                       # Skema SQLite 3NF (5 tabel, CHECK & FOREIGN KEY aktif)
│   ├── meteoday.db                      # Basis data SQLite terisi (1.680 observasi + master + laporan)
│   ├── seed_cuaca.sql                   # Cadangan SQL dump 1.680 observasi
│   ├── zona.geojson                     # 8 poligon kecamatan Voronoi non-overlapping (WGS 84)
│   ├── lokasi.json                      # 10 titik lokasi strategis + tautan plot analitik
│   ├── cuaca.json                       # 240 observasi Hari Aktif (10 lokasi x 24 jam WIB)
│   ├── aturan.json                      # Ambang batas 5 aktivitas (selaras tb_aturan_aktivitas)
│   ├── laporan_awal.json                # 5 laporan warga awal
│   ├── heatmap_mingguan.json            # Matriks curah hujan rerata 7 hari x 24 jam
│   ├── raster_meta.json                 # Bounding box [[-6.985, 107.560], [-6.780, 107.810]] & stops
│   └── ingest_meta.json                 # Metadata sumber ingesti (calibrated / openmeteo)
├── img/
│   ├── raster_idw.png                   # Raster curah hujan IDW 16:00 WIB (240x240, tanpa margin)
│   ├── raster_lst.png                   # Raster estimasi LST siang + UHI/elevasi (masker cekungan)
│   └── analitik/                        # 20 plot 180 DPI (windrose_LOC01..10.png, boxplot_LOC01..10.png)
├── python_pipeline/
│   ├── ingest_data.py                   # Ingesti dual-mode (Open-Meteo API / calibrated) ke SQLite
│   ├── olah_data.py                     # QC, Voronoi, uji Point-in-Polygon, raster IDW/LST, 20 plot, JSON
│   └── gee_lst_bandung.js               # Skrip Google Earth Engine MODIS/061/MOD11A2 Cekungan Bandung
└── backend/
    └── server.py                        # Server lokal opsional Flask + SQLite (/api/health, /api/cuaca, /api/laporan)
```

---

## 3. Matriks Pemenuhan Rubrik ME3105 (Minggu 01–13 & Modul Praktikum 2)

### A. Pemetaan Materi Kuliah terhadap Implementasi Kode

| Materi ME3105 | Implementasi di METEODAY | Lokasi Berkas & Simbol Kunci |
|---|---|---|
| **Minggu 01** — Konsep Sistem Informasi Meteorologi | Alur utuh *Data Acquisition → QC & 3NF Storage → Spatial & Diurnal Processing → WebGIS Decision Support* untuk 5 aktivitas harian | `python_pipeline/ingest_data.py`, `python_pipeline/olah_data.py`, `js/app.js` |
| **Minggu 02** — Basis Data Relasional 3NF | 5 tabel ternormalisasi 3NF (`PRAGMA foreign_keys = ON`), bebas ketergantungan transitif (`nama_kecamatan` hanya di `tb_zona`) | `data/schema.sql`, `data/meteoday.db` |
| **Minggu 03 & 04** — Sistem Koordinat WGS 84, DD↔DMS & Haversine | Penyimpanan `EPSG:4326` 6 desimal, konversi `DD → DMS` (`60-second carry-over guard`), jarak sferis Haversine (`R = 6371 km`), evaluasi rute terhadap buffer 2 km | `js/logic.js` (`konversiDDkeDMS`, `hitungJarakHaversine`, `evaluasiRisikoRute`), `js/map.js` |
| **Minggu 05** — Pengolahan Data Cuaca & QC | Quality Control 1.680 observasi (0 missing values, rentang fisis suhu/RH/hujan/angin/UV, validitas koordinat Cekungan Bandung) & agregasi diurnal 7×24 | `python_pipeline/olah_data.py` (`load_and_qc_database`) |
| **Minggu 06** — Penginderaan Jauh & GEE LST | Skrip GEE komposit `MODIS/061/MOD11A2` (`LST_Day_1km` ke °C) dan generasi raster termal `raster_lst.png` (`RdYlBu_r`, 21–35 °C) bermasker Cekungan Bandung | `python_pipeline/gee_lst_bandung.js`, `python_pipeline/olah_data.py` (`generate_dual_rasters`) |
| **Minggu 08 & Praktikum 2** — HTML5 Semantik & CSS3 | Tata letak *Map-First Split Workstation* responsif (`1440×900`, `1280×720`, `390×844`), Flexbox & CSS Grid, `Instrument Serif` + `General Sans` + `JetBrains Mono` (`tabular-nums`), nol framework | `index.html`, `css/style.css` |
| **Minggu 09** — Logika Keputusan Deterministik | Penilaian skor `0–100` dengan `if...else if...else`, operator `&&`/`||`, `Array.filter()` pada `filterLokasiAman`, dan validasi ganda form (HTML5 + JS) | `js/logic.js` (`hitungSkorAktivitas`, `filterLokasiAman`, `validasiLaporanWarga`) |
| **Minggu 13** — WebGIS Interaktif Leaflet & Keamanan | 3 basemap (`L.control.layers`), 4+1 overlay, kontrol skala metrik, panah utara SVG, legenda *collapsible*, dan anti-XSS murni (`createElement`/`textContent`, **0 `innerHTML`**) | `js/map.js`, `js/charts.js`, `js/app.js` |

### B. Pemetaan 8 Jenis Visualisasi Ilmiah

| No | Jenis Visualisasi | Pustaka / Pipeline | Sumber & Lokasi Implementasi |
|---:|---|---|---|
| 1 | **Peta Titik 10 Stasiun (`L.divIcon`)** | Leaflet v1.9.4 | `js/map.js` (`renderMarkers`), `data/lokasi.json` |
| 2 | **Peta Choropleth 8 Zona Kecamatan** | Leaflet v1.9.4 | `js/map.js` (`renderZonaChoropleth`), `data/zona.geojson` |
| 3 | **Dual Raster Overlay (IDW Hujan & LST Suhu)** | Matplotlib + `L.imageOverlay` | `python_pipeline/olah_data.py`, `img/raster_idw.png`, `img/raster_lst.png`, `js/map.js` (`setRasterLayer`) |
| 4 | **Buffer Hujan 2 km (`>= 5 mm/jam`) & Rute 2-Klik** | Leaflet (`L.circle`, `L.polyline`) | `js/map.js` (`renderBufferHujan`, `handleRoutePointSelection`) |
| 5 | **Grafik Kombinasi 24 Jam (Garis Suhu + Batang Hujan)** | Chart.js v4 | `js/charts.js` (`renderGrafikKombinasi`), kanvas `#chartKombinasi` |
| 6 | **Grafik Radar Profil 5 Aktivitas & Donat Proporsi 24 Jam** | Chart.js v4 | `js/charts.js` (`renderGrafikRadar`, `renderGrafikDonat`), `#chartRadar` & `#chartDonat` |
| 7 | **Matriks Heatmap Curah Hujan 7 Hari × 24 Jam** | DOM Murni + CSS Grid | `js/charts.js` (`renderHeatmapGrid`), `data/heatmap_mingguan.json`, `#heatmapGrid` |
| 8 | **Plot Analitik Klimatologi (10 Windrose + 10 Boxplot 180 DPI)** | Matplotlib (`Agg`) | `python_pipeline/olah_data.py` (`generate_windrose_plots`, `generate_boxplot_plots`), `img/analitik/*.png` |

---

## 4. Ringkasan Skema Basis Data 3NF & Dual-Mode Data Adapter

### Skema 3NF SQLite (`data/schema.sql`)

Seluruh relasi mengaktifkan `PRAGMA foreign_keys = ON;` dan memenuhi Bentuk Normal Ketiga (1NF–3NF):

1. **`tb_zona`** (`id_zona` PK, `nama_kecamatan` UNIQUE, `luas_km2`, `geom_polygon`) — 8 zona (`Z01`–`Z08`). Atribut kecamatan disimpan tunggal di sini agar tidak terjadi ketergantungan transitif di `tb_lokasi`.
2. **`tb_lokasi`** (`id_lokasi` PK, `id_zona` FK → `tb_zona`, `nama_lokasi`, `kategori`, `lat_dd`, `lon_dd`, `elevasi_m`) — 10 stasiun (`LOC01`–`LOC10`) dengan constraint batas koordinat Cekungan Bandung.
3. **`tb_cuaca`** (`id_obs` PK, `id_lokasi` FK → `tb_lokasi`, `tanggal`, `jam`, `waktu_wib`, `suhu_c`, `rh_pct`, `hujan_mm`, `kec_angin_ms`, `arah_angin_deg`, `indeks_uv`, `UNIQUE(id_lokasi, tanggal, jam)`) — 1.680 observasi (`10 lokasi × 7 hari × 24 jam`) dengan indeks komposit `idx_cuaca_lokasi_tgl_jam`.
4. **`tb_aturan_aktivitas`** (`id_aktivitas` PK, `nama_aktivitas`, ambang batas ideal/waspada, `catatan_bahaya`) — 5 aturan aktivitas harian yang diekspor ke `data/aturan.json`.
5. **`tb_laporan_warga`** (`id_laporan` PK, `id_lokasi` FK → `tb_lokasi`, `nama_pelapor`, `kondisi` CHECK enum 6 nilai, `catatan`, `waktu_lapor`) — 5 baris seed awal dan target `POST /api/laporan`.

### Arsitektur Dual-Mode Data Adapter (`js/app.js`)

Saat inisialisasi, `MeteoApp.init()` mengirim `HEAD /` (timeout `700 ms` via `AbortController`) tanpa memicu error `404` pada server statis:

- **Mode `flask` (`SQLite Live`)**: Jika respons membawa header `X-Meteoday-Backend: flask-sqlite` dan `GET /api/health` mengembalikan `200 OK`, `#dataSourceBadge` menampilkan `SQLite Live`. Cuaca diambil dari `/api/cuaca`, sedangkan laporan warga dibaca dan ditulis langsung ke SQLite melalui `GET/POST /api/laporan`.
- **Mode `static` (`Open-Meteo` / `Data Terkalibrasi`)**: Jika berjalan di atas server statis biasa (GitHub Pages / `http.server`), `#dataSourceBadge` menampilkan sumber data aktif beserta tanggalnya (`Open-Meteo · <tanggal>` atau `Data Terkalibrasi · <tanggal>`), seluruh 7 berkas di `data/` dimuat paralel via `Promise.all()`, dan laporan baru disimpan di `localStorage` peramban perangkat (`meteoday_laporan_v3`) dengan waktu pelaporan WIB aktual (*real-time*).

---

## 5. Panduan Menjalankan Portal & Pipeline Data

> **Catatan Windows**: Jika `python3` mengarah ke environment lain, gunakan `py -3.12` (pastikan berada di dalam direktori `meteoday/`).

### Opsi A — Mode Statis JSON (Rekomendasi Presentasi Cepat, Zero Backend)

```bash
cd meteoday
python3 -m http.server 8080
```
Buka `http://localhost:8080` di browser. Indikator `#dataSourceBadge` akan menampilkan sumber dataset statis aktif (`Open-Meteo` atau `Data Terkalibrasi`).

### Opsi B — Mode Backend Opsional Flask + SQLite Live

```bash
cd meteoday
pip install flask        # jika belum terpasang
python3 backend/server.py
```
Buka `http://127.0.0.1:5000` di browser. Indikator `#dataSourceBadge` otomatis beralih ke **`SQLite Live`**, dan laporan warga tersimpan permanen ke `data/meteoday.db`.

### Regenerasi Basis Data, Raster & 20 Plot Analitik

```bash
cd meteoday
# 1. Ingesti data terkalibrasi (atau ganti --source=openmeteo untuk tarikan live Open-Meteo API)
python3 python_pipeline/ingest_data.py --source=calibrated

# 2. QC, Voronoi poligon, uji Point-in-Polygon (10/10), ekspor JSON/GeoJSON, raster IDW/LST & 20 plot PNG
python3 python_pipeline/olah_data.py
```

---

## 6. Naskah Demo 5 Menit di Depan Dosen

- **Menit 0:00 – 1:00 (Pengantar Arsitektur, Panduan Pengguna & Mode Harian)**:
  *"Selamat pagi/siang Pak Mamad dan Ibu Rachmy. Kami dari Kelompok 8 mempersembahkan **METEODAY**, portal WebGIS untuk perencanaan 5 aktivitas harian di Cekungan Bandung berbasis 10 titik stasiun pada 8 zona kecamatan. Di bilah atas tersedia tombol **Panduan** bagi pengguna baru. Pada skenario konveksi sore, tampak gradien orografis yang realistis: kawasan utara seperti Lembang, Punclut, Dago Atas, dan Ciumbuleuit berstatus Merah Tidak Disarankan dengan lingkaran Buffer Hujan 2 km karena hujan konvektif `>= 5 mm/jam`, sedangkan dataran selatan yang kering berstatus Hijau Ideal."*
- **Menit 1:00 – 2:00 (Interaksi Diurnal, Aktivitas & Inspektor Grafik)**:
  *"Jika kami menggeser scrubber waktu (atau menekan panah kiri keyboard) ke `07:00 WIB`, seluruh buffer hujan sore menghilang dan 10/10 lokasi berubah Hijau Ideal. Di panel kanan, klik stasiun mana saja—misalnya `ITB Ganesha` atau `Lembang`—langsung menyinkronkan skor `0–100`, 4 parameter cuaca, rekomendasi operasional, serta 3 grafik Chart.js: tren diurnal 24 jam (garis suhu + batang hujan), radar 5 aktivitas, dan donat proporsi jam ideal. Kita juga bisa berganti tab aktivitas seperti `Komuter Motor` atau mengaktifkan filter `Hanya Ideal >= 75`."*
- **Menit 2:00 – 3:00 (Utilitas Geospasial: DD↔DMS & Ukur Jarak Rute)**:
  *"Untuk memenuhi aspek geodesi dan kartografi, klik di sembarang titik peta langsung mengonversi koordinat Decimal Degrees 6 desimal ke DMS beserta hemisfer LS/BT. Selanjutnya pada alat **Ukur Jarak Rute**, klik 2 titik lintas zona dari Bandung Selatan ke Utara akan menghitung jarak sferis Haversine (`km`) dan mengevaluasi jarak minimum koridor garis rute terhadap seluruh radius 2 km hujan lebat."*
- **Menit 3:00 – 4:00 (`Mode Analis`: Raster IDW/LST, Windrose, Boxplot & Heatmap 7×24)**:
  *"Mengaktifkan **Mode Analis** membuka overlay raster georeferensi `L.imageOverlay` dengan slider opasitas—kita dapat membandingkan sebaran hujan IDW `16:00 WIB` dan estimasi suhu permukaan lahan (LST) siang yang menampilkan fenomena Urban Heat Island di inti kota Bandung vs lereng dingin Lembang. Di bawahnya tersedia plot Matplotlib 180 DPI (Windrose 8 sektor arah asal angin dan Boxplot diurnal 3-jam) serta matriks Heatmap 7×24 jam yang dapat diswitch antara stasiun aktif dan rerata cekungan."*
- **Menit 4:00 – 5:00 (Matriks 10 Lokasi, Pelaporan Warga Anti-XSS & Penutup Dual-Mode)**:
  *"Di bagian bawah terdapat matriks perbandingan 10 lokasi yang bisa diurutkan dan diklik untuk `flyTo` ke stasiun, serta form laporan warga berstempel waktu WIB aktual dengan validasi ganda HTML5+JS dan konstruksi DOM murni tanpa `innerHTML` sehingga kebal serangan XSS. Portal ini berjalan penuh secara statis via JSON sekaligus siap tersambung ke backend `Flask + SQLite 3NF` (`SQLite Live`) untuk penyimpanan laporan bersama. Terima kasih, silakan apabila ada pertanyaan atau masukan, Pak dan Ibu."*

---

## 7. Antisipasi 6 Pertanyaan Kritis Dosen & Jawaban Teknis

1. **Mengapa `tb_zona` dan `tb_lokasi` dipisah dalam skema 3NF (`data/schema.sql`), tidak digabung satu tabel?**
   > Dalam relasi 1-ke-banyak (misalnya `Z01` Coblong menaungi `LOC01` ITB Ganesha dan `LOC07` Ciumbuleuit, serta `Z04` Cimenyan menaungi `LOC04` Dago Atas dan `LOC09` Punclut), penggabungan akan menyimpan `nama_kecamatan`, `luas_km2`, dan `geom_polygon` berulang kali di setiap titik lokasi. Hal itu menimbulkan ketergantungan transitif (`id_lokasi → id_zona → nama_kecamatan, geom_polygon`) yang melanggar **3NF** serta berisiko anomali pembaruan (*update anomaly*). Pemisahan tabel dengan foreign key `ON UPDATE CASCADE ON DELETE RESTRICT` menjamin integritas referensial penuh; penggabungan hanya dilakukan saat ekspor `JOIN` ke `data/lokasi.json`.

2. **Mengapa interpolasi IDW ($p=2$) di `olah_data.py` menggunakan koreksi metrik $\cos(\varphi)$, bukan jarak Euclidean derajat $(\Delta\text{lon}, \Delta\text{lat})$ langsung?**
   > Pada lintang Cekungan Bandung ($\varphi \approx -6.88^\circ\text{ LS}$), panjang $1^\circ$ lintang adalah $\approx 110.574\text{ km}$, sedangkan $1^\circ$ bujur adalah $\approx 111.320 \cdot \cos(\varphi) \approx 110.517\text{ km}$. Meskipun di dekat ekuator selisihnya kecil, pembobotan IDW kuadrat terbalik $w_i = d_i^{-2}$ secara prinsip fisis harus dihitung dalam ruang jarak metrik ($\text{km}^2$) yang isotropik—terutama agar metode tetap akurat bila direplikasi ke wilayah lintang menengah dan konsisten dengan perhitungan jarak Haversine pada modul WebGIS.

3. **Bagaimana konvensi arah angin pada Windrose (`img/analitik/windrose_*.png`) dan mengapa penting dijelaskan eksplisit?**
   > Seluruh Windrose menggunakan **konvensi meteorologi**, yaitu **arah ASAL angin bertiup** dengan $0^\circ$ = **Utara (`U`) di bagian atas** dan sudut bertambah **searah jarum jam** (`set_theta_zero_location('N')`, `set_theta_direction(-1)`). Ini krusial agar pengguna tidak tertukar dengan konvensi vektor oseanografi/matematis (*arah tujuan aliran*), sehingga pola angin katabatik gunung dari sektor Utara/Timur Laut (`U`/`TL`) pada malam–dini hari dan angin lembah dari Selatan (`S`) pada siang hari di Cekungan Bandung terbaca benar secara fisis.

4. **Mengapa pada grafik diurnal 24 jam (`#chartKombinasi`), suhu udara memakai garis (`line`) sedangkan curah hujan memakai batang (`bar`)?**
   > Suhu udara ($^\circ\text{C}$) merupakan besaran skalar **kontinu** terhadap waktu sehingga tepat direpresentasikan sebagai kurva garis kontinu (`ySuhu`, sumbu kiri). Sebaliknya, curah hujan ($\text{mm/jam}$) merupakan akumulasi/intensitas **diskrit** per interval jam yang bernilai non-negatif (`beginAtZero: true`, sumbu kanan `yHujan`). Memakai garis spline untuk hujan berisiko menimbulkan artefak kurva negatif (*overshoot*) saat transisi dari `0 mm/jam` ke jam hujan, sedangkan memakai batang untuk suhu mengaburkan laju pemanasan/pendinginan diurnal.

5. **Bagaimana cara memastikan 10 titik stasiun benar-benar berada di dalam poligon kecamatannya pada `zona.geojson`?**
   > Dalam `python_pipeline/olah_data.py`, ke-8 poligon dibentuk dari partisi Voronoi (kliping setengah-bidang Sutherland–Hodgman) terhadap batas organik Cekungan Bandung yang disinkronkan kembali ke kolom `tb_zona.geom_polygon` di `meteoday.db`. Pipeline kemudian menjalankan uji wajib **Ray-Casting Point-in-Polygon** (`_point_in_polygon`) untuk memeriksa 10/10 koordinat `tb_lokasi` jatuh tepat di dalam poligon `id_zona`-nya, disertai `AssertionError` otomatis jika ada satu pun titik yang meleset.

6. **Mengapa interpolasi IDW, ekstraksi raster LST, Windrose, dan Boxplot dikerjakan offline di Python (`python_pipeline/`), bukan dihitung live di browser?**
   > Pemisahan ini mengikuti arsitektur *pre-computed analytical pipeline*: komputasi grid spasial $240 \times 240 = 57.600$ piksel, kliping poligon Voronoi, analisis klimatologi 1.680 observasi, serta ekspor PNG 180 DPI berjalan sekali di Python (`pandas`/`numpy`/`matplotlib`) agar browser hanya memuat aset ringan (`raster_idw.png`, `raster_lst.png`, JSON terkompresi) dalam hitungan milidetik—bahkan tanpa server backend aktif (*zero-backend static hosting*), sekaligus menjaga kompatibilitas dengan alur citra satelit Google Earth Engine (`gee_lst_bandung.js`).
