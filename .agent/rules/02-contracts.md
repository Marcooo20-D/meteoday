---
trigger: always_on
---

# METEODAY Single Source of Truth — Contracts (`02-contracts.md`)

Dokumen ini mengunci secara eksak seluruh entitas spasial, skema basis data 3NF, struktur 7 berkas JSON/GeoJSON, ID elemen DOM HTML, serta antarmuka publik JavaScript (`window.MeteoLogic`, `window.MeteoMap`, `window.MeteoCharts`, `window.MeteoApp`) untuk portal **METEODAY**. Semua modul (Python, GEE, SQL, HTML, CSS, JS, Backend) **WAJIB** merujuk dokumen ini tanpa penyimpangan nama field, tipe data, maupun signature.

---

## 1. Master Entitas Spasial, Enum & Basis Data 3NF

### 1.1. Tepat 8 Zona Kecamatan (`Z01`–`Z08`, WGS 84 / `EPSG:4326`)

| `id_zona` | `nama_kecamatan` | `kab_kota` | Titik Lokasi Tercakup |
|---|---|---|---|
| `Z01` | `Coblong` | Kota Bandung | `LOC01`, `LOC07` |
| `Z02` | `Bandung Wetan` | Kota Bandung | `LOC02` |
| `Z03` | `Regol` | Kota Bandung | `LOC03` |
| `Z04` | `Cimenyan` | Kabupaten Bandung | `LOC04`, `LOC09` |
| `Z05` | `Lembang` | Kabupaten Bandung Barat | `LOC05` |
| `Z06` | `Buahbatu` | Kota Bandung | `LOC06` |
| `Z07` | `Jatinangor` | Kabupaten Sumedang | `LOC08` |
| `Z08` | `Gedebage` | Kota Bandung | `LOC10` |

### 1.2. Tepat 10 Titik Strategis Cekungan Bandung (`LOC01`–`LOC10`)

| `id_lokasi` | `id_zona` | `nama_kecamatan` | `nama_lokasi` | `lat_dd` | `lon_dd` | `elevasi_m` | `kategori` |
|---|---|---|---|---:|---:|---:|---|
| `LOC01` | `Z01` | `Coblong` | `ITB Ganesha` | `-6.889487` | `107.609931` | `768` | `Kampus` |
| `LOC02` | `Z02` | `Bandung Wetan` | `Lapangan Gasibu` | `-6.900320` | `107.618740` | `735` | `Olahraga` |
| `LOC03` | `Z03` | `Regol` | `Alun-Alun Bandung` | `-6.921850` | `107.607080` | `705` | `Pusat Kota` |
| `LOC04` | `Z04` | `Cimenyan` | `Dago Atas / Tahura` | `-6.856500` | `107.632600` | `1050` | `Wisata Alam` |
| `LOC05` | `Z05` | `Lembang` | `Lembang` | `-6.811500` | `107.617500` | `1312` | `Dataran Tinggi` |
| `LOC06` | `Z06` | `Buahbatu` | `Buah Batu` | `-6.948800` | `107.638200` | `682` | `Permukiman` |
| `LOC07` | `Z01` | `Coblong` | `Ciumbuleuit` | `-6.874200` | `107.604800` | `860` | `Perbukitan` |
| `LOC08` | `Z07` | `Jatinangor` | `ITB Jatinangor` | `-6.931767` | `107.768816` | `775` | `Kampus` |
| `LOC09` | `Z04` | `Cimenyan` | `Punclut` | `-6.842800` | `107.622400` | `1120` | `Wisata Alam` |
| `LOC10` | `Z08` | `Gedebage` | `Gedebage` | `-6.943500` | `107.702000` | `668` | `Dataran Rendah` |

- **Bounding Box Raster Cekungan Bandung (WGS 84)**: `south = -6.985`, `west = 107.560`, `north = -6.780`, `east = 107.810` (format Leaflet `bounds`: `[[-6.985, 107.560], [-6.780, 107.810]]`, grid `240 × 240`).
- **Aset Plot Analitik per Stasiun**: `img/analitik/windrose_<id_lokasi>.png` dan `img/analitik/boxplot_<id_lokasi>.png` (contoh: `img/analitik/windrose_LOC01.png`, `img/analitik/boxplot_LOC01.png`).

### 1.3. Enum Terkunci

- **`id_aktivitas` (5 aktivitas harian, Tabel 2 Laporan)**:
  1. `olahraga` → `"Olahraga Luar Ruang (Jogging / Sepeda)"` (label radar: `"Olahraga"`)
  2. `motor` → `"Komuter Sepeda Motor"` (label radar: `"Motor"`)
  3. `jemur` → `"Menjemur Pakaian"` (label radar: `"Jemur"`)
  4. `wisata` → `"Wisata dan Nongkrong Outdoor"` (label radar: `"Wisata"`)
  5. `lapangan` → `"Kerja Lapangan / Survei"` (label radar: `"Lapangan"`)
- **`status` skor kelayakan (rentang `0`–`100` integer)**:
  - `ideal`: `75 <= skor <= 100` → `label_status: "Ideal"`, `warna: "#15803D"`
  - `waspada`: `45 <= skor <= 74` → `label_status: "Waspada"`, `warna: "#C27803"`
  - `tidak_disarankan`: `0 <= skor <= 44` → `label_status: "Tidak Disarankan"`, `warna: "#DC2626"`
- **`kondisi` laporan warga (`CHECK` constraint SQLite & `<select>` HTML)**:
  - `'Cerah'`, `'Berawan'`, `'Gerimis'`, `'Hujan Lebat'`, `'Angin Kencang'`, `'Genangan'`.

### 1.4. Skema Basis Data Relasional 3NF (`data/schema.sql`, SQLite `PRAGMA foreign_keys = ON`)

5 tabel wajib sesuai Gambar 1 Laporan tanpa duplikasi transitif (`nama_kecamatan` hanya di `tb_zona`, di-JOIN saat ekspor JSON):
1. `tb_zona` (`id_zona` TEXT PK, `nama_kecamatan` TEXT NOT NULL UNIQUE, `luas_km2` REAL NOT NULL CHECK(`luas_km2 > 0`), `geom_polygon` TEXT NOT NULL) — 8 baris (`Z01`–`Z08`).
2. `tb_lokasi` (`id_lokasi` TEXT PK, `id_zona` TEXT NOT NULL FK → `tb_zona(id_zona)` ON UPDATE CASCADE ON DELETE RESTRICT, `nama_lokasi` TEXT NOT NULL, `kategori` TEXT NOT NULL, `lat_dd` REAL CHECK(`-7.2.. -6.6`), `lon_dd` REAL CHECK(`107.4..107.9`), `elevasi_m` INTEGER CHECK(`elevasi_m > 0`)) — 10 baris (`LOC01`–`LOC10`).
3. `tb_cuaca` (`id_obs` INTEGER PK AUTOINCREMENT, `id_lokasi` TEXT NOT NULL FK → `tb_lokasi(id_lokasi)`, `tanggal` TEXT NOT NULL, `jam` INTEGER CHECK(`0..23`), `waktu_wib` TEXT NOT NULL, `suhu_c` REAL CHECK(`5..45`), `rh_pct` REAL CHECK(`10..100`), `hujan_mm` REAL CHECK(`>= 0`), `kec_angin_ms` REAL CHECK(`>= 0`), `arah_angin_deg` INTEGER CHECK(`0..359`), `indeks_uv` REAL CHECK(`>= 0`), `UNIQUE(id_lokasi, tanggal, jam)`) + indeks `idx_cuaca_lokasi_tgl_jam` — 1.680 baris (10 lokasi × 7 hari × 24 jam).
4. `tb_aturan_aktivitas` (`id_aktivitas` TEXT PK, `nama_aktivitas` TEXT NOT NULL, `hujan_ideal_max` REAL, `hujan_waspada_max` REAL, `suhu_ideal_min` REAL, `suhu_ideal_max` REAL, `suhu_waspada_min` REAL, `suhu_waspada_max` REAL, `rh_ideal_max` REAL, `rh_waspada_max` REAL, `angin_ideal_min` REAL, `angin_ideal_max` REAL, `angin_waspada_max` REAL, `catatan_bahaya` TEXT) — 5 baris.
5. `tb_laporan_warga` (`id_laporan` INTEGER PK AUTOINCREMENT, `id_lokasi` TEXT NOT NULL FK → `tb_lokasi(id_lokasi)`, `nama_pelapor` TEXT NOT NULL, `kondisi` TEXT NOT NULL CHECK(`IN ('Cerah','Berawan','Gerimis','Hujan Lebat','Angin Kencang','Genangan')`), `catatan` TEXT, `waktu_lapor` TEXT NOT NULL) — 5 baris seed awal.

---

## 2. Skema JSON & GeoJSON Eksak (`data/`)

### 2.1. `data/lokasi.json` (Array tepat 10 objek)

```json
[
  {
    "id_lokasi": "LOC01",
    "id_zona": "Z01",
    "nama_kecamatan": "Coblong",
    "nama_lokasi": "ITB Ganesha",
    "kategori": "Kampus",
    "lat_dd": -6.889487,
    "lon_dd": 107.609931,
    "elevasi_m": 768,
    "img_windrose": "img/analitik/windrose_LOC01.png",
    "img_boxplot": "img/analitik/boxplot_LOC01.png"
  }
]
```

### 2.2. `data/cuaca.json` (Object: `meta` + 240 `observasi` Hari Aktif = 10 lokasi × 24 jam)

```json
{
  "meta": {
    "sumber_data": "calibrated",
    "tanggal_aktif": "2026-04-15",
    "zona_waktu": "Asia/Jakarta (WIB, UTC+7)",
    "crs": "EPSG:4326",
    "jumlah_lokasi": 10,
    "jumlah_jam": 24,
    "jumlah_baris_db": 1680,
    "diperbarui_wib": "2026-04-15T06:00:00+07:00"
  },
  "observasi": [
    {
      "id_obs": 1,
      "id_lokasi": "LOC01",
      "tanggal": "2026-04-15",
      "jam": 0,
      "waktu_wib": "2026-04-15T00:00:00+07:00",
      "suhu_c": 20.4,
      "rh_pct": 84.0,
      "hujan_mm": 0.0,
      "kec_angin_ms": 1.8,
      "arah_angin_deg": 45,
      "indeks_uv": 0.0
    }
  ]
}
```

- Aturan tipe: `jam` integer `0`..`23`; `suhu_c` float `5`..`45` (°C); `rh_pct` float `10`..`100` (%); `hujan_mm` float `>= 0` (mm/jam); `kec_angin_ms` float `>= 0` (m/s); `arah_angin_deg` integer `0`..`359` (arah ASAL angin meteorologi, `0°` = Utara); `indeks_uv` float `>= 0`. Tidak boleh ada `null`/`NaN`.

### 2.3. `data/aturan.json` (Ambang batas Tabel 2 Laporan — selaras 1:1 `tb_aturan_aktivitas`)

```json
{
  "kategori_skor": {
    "ideal_min": 75,
    "waspada_min": 45
  },
  "aktivitas": [
    {
      "id_aktivitas": "olahraga",
      "nama_aktivitas": "Olahraga Luar Ruang (Jogging / Sepeda)",
      "hujan_ideal_max": 0.0,
      "hujan_waspada_max": 2.0,
      "suhu_ideal_min": 18.0,
      "suhu_ideal_max": 27.0,
      "suhu_waspada_min": 15.0,
      "suhu_waspada_max": 31.0,
      "rh_ideal_max": 85.0,
      "rh_waspada_max": 92.0,
      "angin_ideal_min": null,
      "angin_ideal_max": null,
      "angin_waspada_max": null,
      "catatan_bahaya": "Penalti tambahan apabila kelembapan relatif sangat tinggi (> 85%)."
    }
  ]
}
```

- Field ambang yang tidak relevan pada aktivitas tertentu diisi `null` (mis. `suhu_ideal_min: null` pada `motor`, `jemur`, `lapangan`).

### 2.4. `data/zona.geojson` (RFC 7946 `FeatureCollection`, 8 Polygon `Z01`–`Z08`)

```json
{
  "type": "FeatureCollection",
  "name": "zona_cekungan_bandung",
  "features": [
    {
      "type": "Feature",
      "properties": {
        "id_zona": "Z01",
        "nama_kecamatan": "Coblong",
        "luas_km2": 7.43,
        "hujan_rata_16_mm": 5.1,
        "suhu_rata_16_c": 27.15,
        "tingkat_risiko": "Sedang"
      },
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[107.5975, -6.8640], [107.6130, -6.8630], [107.6245, -6.8745], [107.5975, -6.8640]]]
      }
    }
  ]
}
```

- Enum `tingkat_risiko`: `"Rendah"`, `"Sedang"`, `"Tinggi"`.

### 2.5. `data/raster_meta.json` (Metadata `idw` & `lst` untuk `L.imageOverlay`)

```json
{
  "crs": "EPSG:4326",
  "grid_size": [240, 240],
  "layers": {
    "idw": {
      "id": "idw",
      "label": "Interpolasi Curah Hujan IDW (16:00 WIB)",
      "url": "img/raster_idw.png",
      "bounds": [[-6.985, 107.560], [-6.780, 107.810]],
      "min": 0.0,
      "max": 15.0,
      "unit": "mm/jam",
      "metode": "IDW (p=2, cos(phi), grid 240x240)",
      "sumber": "Pipeline Python olah_data.py",
      "waktu_referensi_wib": "2026-04-15T16:00:00+07:00",
      "opacity_default": 0.72,
      "legendStops": [{ "value": 0.3, "color": "#93C5FD", "label": "0.3" }]
    },
    "lst": {
      "id": "lst",
      "label": "Estimasi LST Siang (Model Elevasi–UHI · Ref. GEE MOD11A2)",
      "url": "img/raster_lst.png",
      "bounds": [[-6.985, 107.560], [-6.780, 107.810]],
      "min": 21.0,
      "max": 35.0,
      "unit": "°C",
      "metode": "Model Estimasi Elevasi & Urban Heat Island dari Suhu Siang 13:00 WIB (Ref. GEE MOD11A2)",
      "sumber": "olah_data.py · Referensi skrip GEE gee_lst_bandung.js",
      "waktu_referensi_wib": "2026-04-15T13:00:00+07:00",
      "opacity_default": 0.65,
      "legendStops": [{ "value": 21.0, "color": "#313695", "label": "21°C" }]
    }
  }
}
```

### 2.6. `data/heatmap_mingguan.json` (Matriks Pola Hujan 7 Hari × 24 Jam)

```json
{
  "meta": {
    "parameter": "curah_hujan_rerata_mm",
    "satuan": "mm/jam",
    "hari_labels": ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"],
    "jam_labels": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    "nilai_min": 0.0,
    "nilai_max": 19.6
  },
  "rata_cekungan": [[0.0]],
  "per_lokasi": { "LOC01": [[0.0]] }
}
```

- Dimensi wajib: `rata_cekungan` adalah matriks `7 × 24` float (`>= 0`); `per_lokasi` memuat tepat 10 key (`LOC01`–`LOC10`), masing-masing matriks `7 × 24` float.

### 2.7. `data/laporan_awal.json`, `localStorage` & Backend Opsional

```json
[
  {
    "id_laporan": 1,
    "id_lokasi": "LOC01",
    "nama_pelapor": "Raka Pratama",
    "kondisi": "Cerah",
    "catatan": "Langit berawan tipis di sekitar Gerbang Utama ITB Ganesha.",
    "waktu_lapor": "2026-04-15T07:20:00+07:00",
    "sumber": "seed"
  }
]
```

- Key `localStorage`: `"meteoday_laporan_v3"` (menyimpan JSON Array objek `LaporanWarga` dengan `sumber: "warga"`).
- Endpoint opsional `backend/server.py` (Flask + SQLite lokal):
  - `GET /` & `GET /<path:path>` → aset statis folder `meteoday/`
  - `GET /api/health` → `{ "status": "ok", "db": "meteoday.db" }`
  - `GET /api/cuaca` (query opsional `?jam=8&id_lokasi=LOC01`) → JOIN `tb_lokasi` + `tb_cuaca` Hari Aktif, skema identik `cuaca.json`
  - `GET /api/laporan` → JSON Array objek `LaporanWarga` (`sumber: "server"`)
  - `POST /api/laporan` → body `{ id_lokasi, nama_pelapor, kondisi, catatan }` (`catatan` `5..180` karakter; `waktu_lapor` dicatat otomatis memakai waktu aktual WIB `UTC+7` saat pelaporan) → HTTP `201` mengembalikan objek `LaporanWarga` tersimpan.

---

## 3. Kontrak ID Elemen DOM Eksak (`index.html`)

Seluruh 70 ID di bawah ini unik dan terkunci 1:1 dengan `index.html`, `css/style.css`, `js/map.js`, `js/charts.js`, dan `js/app.js`:

| Kelompok | ID DOM Eksak | Elemen & Peran |
|---|---|---|
| **Topbar** | `#topbar`, `#dataSourceBadge` | `<header class="topbar">` sticky Sky Blue, badge sumber data |
| | `#btnPrevHour`, `#timeSlider`, `#btnNextHour`, `#timeLabel` | `-1j`, `<input type="range" min="0" max="23" value="16">`, `+1j`, `<output>` |
| | `#btnModeHarian`, `#btnModeAnalis`, `#btnPanduan` | Segmented sakelar mode (`data-mode="harian|analis"`) + tombol pembuka Panduan Pengguna |
| **Panduan User** | `#panelPanduan`, `#btnTutupPanduan` | Panel ringkas Panduan Pengguna Portal (`hidden` default) + tombol tutup |
| **Control Strip** | `#controlStrip`, `#activityTabs` | `<nav class="control-strip">`, pembungkus 5 tab aktivitas |
| | `#tabOlahraga`, `#tabMotor`, `#tabJemur`, `#tabWisata`, `#tabLapangan` | 5 tombol tab `data-activity` |
| | `#chkHanyaIdeal`, `#idealCountBadge` | `<input type="checkbox">` `Hanya Ideal ≥ 75` + counter |
| | `#btnUkurJarak`, `#btnResetPeta` | tombol toggle ukur rute & reset tampilan peta |
| **Workstation & Peta** | `#workstation`, `#spatialPanel`, `#map` | `<main class="workstation">`, kolom kiri, kanvas Leaflet |
| | `#synopticStrip`, `#synopticTempRange`, `#synopticMaxRain`, `#synopticIdealCount` | Strip Ringkasan Sinoptik Cekungan di atas peta (suhu min–maks, hujan maks, stasiun ideal) |
| | `#coordTelemetryBar`, `#coordSourceLabel`, `#coordDD`, `#coordDMS` | strip telemetri koordinat DD (6 desimal) & DMS |
| **Strip Rute** | `#routePanel`, `#routeEndpoints`, `#btnHapusRute` | strip rute (`hidden` default), label asal→tujuan, tombol hapus |
| | `#routeDistanceVal`, `#routeRiskBadge`, `#routeRiskMessage` | jarak geodetis `km`, badge & pesan risiko hujan rute (tanpa estimasi menit tempuh) |
| **Strip Raster** | `#rasterControlPanel`, `#btnRasterIdw`, `#btnRasterLst`, `#btnRasterOff` | strip khusus Mode Analis (`hidden` di Mode Harian) + pemilih layer |
| | `#opacitySlider`, `#opacityValue`, `#rasterLegend` | slider `0–100`, `<output>` `%`, ramp warna numerik `legendStops` |
| **Inspector Stasiun** | `#inspectorPanel`, `#detailCard` | `<aside>` kanan scrollable + header stasiun aktif |
| | `#stationZoneElev`, `#stationName`, `#stationScore`, `#stationCategoryBadge` | zona/elevasi, `<h2>` lokasi, skor `48px`, badge kategori |
| | `#paramSuhu`, `#paramHujan`, `#paramRH`, `#paramAngin` | strip 4 metrik hairline (`°C`, `mm/j`, `%`, `m/s · arah`) |
| | `#operationalRec`, `#penaltyFactors`, `#bestHourMeta` | rekomendasi operasional, faktor penalti, `Jam Terbaik Hari Ini` |
| **3 Canvas Grafik** | `#chartKombinasi`, `#chartRadar`, `#chartDonat`, `#donatSummary` | 3 `<canvas>` ber-wrapper tinggi terkunci + ringkasan donat |
| **Mode Analis Band** | `#panelAnalis`, `#analisStationTitle` | `<section id="panelAnalis" hidden>` + nama stasiun aktif |
| | `#imgWindrose`, `#captionWindrose`, `#imgBoxplot`, `#captionBoxplot` | `<img>` + `<figcaption>` Windrose & Boxplot 180 DPI |
| | `#selectHeatmapScope`, `#heatmapGrid`, `#heatmapLegend` | cakupan heatmap, matriks 7×24 full-width, legenda `mm/jam` |
| **Tabel 10 Lokasi** | `#bagianTabel`, `#selectSortTabel`, `#tabelPerbandingan`, `#tbodyPerbandingan` | seksi ledger, pengurut, `<table>`, `<tbody>` 10 lokasi |
| **Warga & Edukasi** | `#bagianKomunitas`, `#formLaporan`, `#formStatus`, `#reportStorageNotice`, `#listLaporan`, `#btnToggleSemuaLaporan` | grid 2 kolom, `<form>`, status validasi inline, keterangan mode penyimpanan laporan, log laporan warga, tombol tampilkan semua/ringkas |
| | `#inputLokasiLaporan`, `#inputNamaPelapor`, `#inputKondisiLaporan`, `#inputCatatanLaporan`, `#btnKirimLaporan` | `<select>` lokasi, `<input>` (2–60), `<select>` kondisi, `<textarea>` (5–180), submit |
| | `#videoEdukasiFrame` | `<iframe>` 16:9 responsif video edukasi cuaca ekstrem BMKG |
| **Footer** | `#siteFooter` | `<footer class="site-footer">` 3 kolom kolofon akademik |

---

## 4. Antarmuka Publik JavaScript (Global Namespaces)

Urutan muat wajib di `index.html` (tanpa bundler):
1. Leaflet.js v1.9.4 CDN → 2. Chart.js v4 CDN → 3. `js/logic.js` → 4. `js/map.js` → 5. `js/charts.js` → 6. `js/app.js`.

### 4.1. `window.MeteoLogic` (`js/logic.js`) — Fungsi Murni (Tanpa Akses DOM)

Mendukung Browser (`window.MeteoLogic`) & Node.js (`module.exports`).
- `STATUS_COLORS`: `{ ideal: '#15803D', waspada: '#C27803', tidak_disarankan: '#DC2626' }`
- `ACTIVITIES`: `['olahraga', 'motor', 'jemur', 'wisata', 'lapangan']`
- `setAturan(daftarAturan)` & `getAturan()` → muat/ambil ambang batas dari `aturan.json` (fallback Tabel 2 Laporan).
- `hitungSkorAktivitas(dataCuaca, kodeAktivitas, aturanOpsional)`
  - Input: `dataCuaca` (`{ suhu_c, rh_pct, hujan_mm, kec_angin_ms, arah_angin_deg }`), `kodeAktivitas` (enum 5 aktivitas).
  - Return: `{ id_aktivitas, skor, kategori: 'Ideal'|'Waspada'|'Tidak Disarankan', status: 'ideal'|'waspada'|'tidak_disarankan', label_status, warna, bg, border, rekomendasi, faktorPenalti: string[], alasan: string[] }`.
- `hitungSemuaAktivitas(dataCuaca, aturanOpsional)`
  - Return: `Record<'olahraga'|'motor'|'jemur'|'wisata'|'lapangan', HasilSkor>`.
- `hitungProporsiJam24(arrayCuaca24Jam, kodeAktivitas, aturanOpsional)`
  - Return: `{ ideal, waspada, tidakDisarankan, tidak_disarankan, persenIdeal, persenWaspada, persenTidakDisarankan, jamTerbaik, total }`.
- `filterLokasiAman(daftarLokasi, mapCuacaJamAktif, kodeAktivitas, batasSkor = 75)`
  - Wajib menggunakan `Array.filter()`. Return: `Array<{ lokasi, obs, hasil }>`.
- `konversiDDkeDMS(lat, lon)`
  - Presisi + 60-second carry-over guard. Return: `{ lat, lon, formatted, ddFormatted }`.
- `hitungJarakHaversine(lat1, lon1, lat2, lon2)`
  - Return: `{ jarakKm: number }`.
- `evaluasiRisikoRute(titikA, titikB, daftarLokasi, mapCuacaJamAktif)`
  - Evaluasi jarak geodetis minimum segmen garis koridor rute `A → B` terhadap radius 2 km seluruh stasiun berhujan `>= 5 mm/jam`.
  - Return: `{ status: string, warna: string, pesan: string, titikTerdampak: Array }`.
- `arahAnginKeKompas(deg)`
  - Return: `{ kode: 'U'|'TL'|'T'|'TG'|'S'|'BD'|'B'|'BL', nama: string }`.
- `validasiLaporanWarga(payload, lokasiList)`
  - Return: `{ valid: boolean, errors: string[], sanitized: object|null }`.

### 4.2. `window.MeteoMap` (`js/map.js`) — Pengendali Peta Leaflet.js v1.9.4

- `init(containerId, options)`
  - Input: `containerId` (default `'map'`), `options` (`{ onSelectLokasi: (id_lokasi) => void, onMapClickCoord: (dmsRes, lat, lng, sourceLabel) => void, onRouteMeasured: (res) => void, onRouteCleared: () => void, rasterMeta?: object }`).
  - Setup pusat `[-6.889487, 107.609931]`, `zoom: 12`, `minZoom: 10`, `maxZoom: 18`, 3 basemap (`CartoDB Positron`, `OpenStreetMap Standard`, `Google Satellite`), 4+ overlay layer, skala metrik, panah utara SVG, legenda collapsible. Return: `L.Map`.
- `renderMarkers(daftarLokasi, mapCuacaJamAktif, skorByLokasi, options)`
  - Input: `daftarLokasi`, `mapCuacaJamAktif`, `skorByLokasi` (`Record<id_lokasi, { obs, hasil }>`), `options` (`{ activeLocationId: string, hanyaAman: boolean, batasSkor?: number }`). Return: `void`.
- `renderZonaChoropleth(zonaGeoJson, statsByZona)`
  - Input: `zonaGeoJson`, `statsByZona` (`Record<id_zona, { hujanRata, suhuRata, tingkatRisiko }>` opsional). Return: `void`.
- `setRasterMeta(rasterMeta)` → simpan metadata `raster_meta.json`. Return: `void`.
- `setRasterLayer(jenis, opacity = 0.72)`
  - Input: `jenis` (`'idw'|'lst'|'none'`), `opacity` (`0.0`..`1.0`). Return: `void`.
- `setRasterOpacity(opacity)` → `void`.
- `renderBufferHujan(daftarLokasi, mapCuacaJamAktif, thresholdMm = 5.0)`
  - Menggambar `L.circle` radius `2000` m (`#DC2626`, dashed `5 5`, `fillOpacity: 0.12`). Return: `number`.
- `setModeUkurRute(aktif)` → aktif/nonaktif mode ukur jarak 2 klik (`crosshair`, pin A/B + polyline `#0B6EC4` putus-putus). Return: `boolean`.
- `clearRute()` → hapus pin A/B dan polyline rute, panggil `onRouteCleared`. Return: `void`.
- `renderMarkerLaporan(daftarLaporan, mapLokasi)`
  - Marker berlian `#0284C7` ber-offset deterministik; popup **WAJIB** 100% aman XSS (`createElement` + `textContent`, 0 `innerHTML`). Return: `void`.
- `focusLokasi(id_lokasi)` → `flyTo(..., 13, { duration: 0.55 })`. Return: `void`.
- `resetView()` → `flyTo([-6.889487, 107.609931], 12, { duration: 0.55 })`. Return: `void`.
- `invalidateSize()` → `void`.
- `getMap()` → `L.Map|null`.

### 4.3. `window.MeteoCharts` (`js/charts.js`) — 3 Grafik Chart.js v4 & Panel Analis

Kanvas: `#chartKombinasi`, `#chartRadar`, `#chartDonat` (+ ringkasan `#donatSummary`). Render pertama membuat instance; panggilan berikutnya memutasi `data` & `options` lalu `chart.update('none')` (tanpa kedip).
- `renderGrafikKombinasi(cuaca24Jam, jamAktif)`
  - Input: Array 24 observasi satu lokasi (`jam`, `suhu_c`, `rh_pct`, `hujan_mm`, `kec_angin_ms`, `arah_angin_deg`), `jamAktif` (`0..23`).
  - Suhu = `line` (`ySuhu`, kiri, `#0B6EC4`), hujan = `bar` (`yHujan`, kanan, `beginAtZero`), garis vertikal jam aktif Scarlet tipis (`rgba(220, 38, 38, 0.45)`). Tooltip: suhu, hujan, RH, angin. Return: `Chart`.
- `renderGrafikRadar(skor5Aktivitas)`
  - Input: `Record<'olahraga'|'motor'|'jemur'|'wisata'|'lapangan', { skor, kategori, warna }>` (keluaran `MeteoLogic.hitungSemuaAktivitas`). Sumbu `Olahraga`, `Motor`, `Jemur`, `Wisata`, `Lapangan`, skala `0–100` step `25`. Return: `Chart`.
- `renderGrafikDonat(proporsi24Jam)`
  - Input: `{ ideal, waspada, tidakDisarankan }` (keluaran `MeteoLogic.hitungProporsiJam24`). `cutout: '70%'`, plugin inline menulis jam Ideal (`14j` + `IDEAL`) di tengah; mengisi `#donatSummary`. Return: `Chart`.
- `renderPanelAnalis(lokasiObj, heatmapLokasi, options)`
  - Input: `lokasiObj` (`lokasi.json`), `heatmapLokasi` (matriks `7 × 24` dari `heatmap_mingguan.json`: `per_lokasi[id]` atau `rata_cekungan`), `options` (`{ hariLabels?: string[], activeJam?: number }`).
  - Memperbarui `#analisStationTitle`, `#imgWindrose`, `#imgBoxplot` (`src`, `alt`), `#captionWindrose`, `#captionBoxplot`, `#heatmapGrid` (DOM murni, header jam `00–23`, 7 baris hari, 5 kelas hujan) dan `#heatmapLegend`. Return: `void`.
- `destroyAll()` → `void`.
- `HEATMAP_CLASSES` → 5 kelas `{ id, label, color, text }`: `0`, `0.1–2`, `2–5`, `5–10`, `>10` mm/jam.

### 4.4. `window.MeteoApp` (`js/app.js`) — Orkestrator State & DOM

- Struktur State Internal (`getState()`):
  `{ lokasiTerpilih: 'LOC01', jamAktif: 16, aktivitasAktif: 'olahraga', hanyaAman: false, modeAnalis: false, jenisRaster: 'idw', rasterOpacity: 0.65, modeUkurJarak: false, heatmapScope: 'lokasi_aktif', tableSort: 'skor_desc', backendMode: 'static' }`.
- `init()` → `Promise<void>` (auto-detect `/api/health` timeout 700 ms → `'flask'` / `'static'`, banner `file:` jika lokal, muat data, `MeteoLogic.setAturan()`, init peta & grafik, render UI, bind event & shortcut `ArrowLeft`/`ArrowRight`).
- `getState()` → salinan state aktif.
- `setMode(mode)` → `'harian' | 'analis'` (toggle `body[data-mode]`, `#rasterControlPanel`, `#panelAnalis`, `MeteoMap.setRasterLayer()`, `MeteoMap.invalidateSize()`).
- `selectLocation(id_lokasi)` → perbarui detail, DD/DMS, 3 grafik, panel analis, sorotan peta & tabel.
- `setJamWib(jam)` → perbarui jam aktif (`0..23`) dan sinkronkan seluruh visualisasi.
- `setAktivitas(id_aktivitas)` → perbarui aktivitas aktif, filter ideal, peta, grafik, dan tabel.
- `submitLaporanWarga(formData)` → `Promise<{ ok: boolean, message: string, laporan?: object }>`.
