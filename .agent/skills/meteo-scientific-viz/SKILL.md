---
name: meteo-scientific-viz
description: >-
  Standar visualisasi ilmiah meteorologi untuk menjaga kesatuan estetika, konvensi
  fisis, palette warna (Sky Blue, Cloud White, Scarlet Red), dan satuan SI antara skrip
  Matplotlib/Python (Windrose, Boxplot, Raster IDW dan LST), grafik Chart.js v4 (Combo
  Line+Bar 24 Jam, Radar 5 Aktivitas, Doughnut Proporsi Jam), heatmap CSS, dan layer
  peta Leaflet.js di portal METEODAY. Gunakan skill ini saat menulis atau meninjau
  python_pipeline/olah_data.py, python_pipeline/gee_lst_bandung.js, js/charts.js, atau
  pewarnaan layer di js/map.js.
---

# METEODAY Scientific Visualization Standard

Skill ini memastikan seluruh **8 jenis visualisasi METEODAY** (Tabel 1 Laporan) berbicara dalam satu bahasa warna **Sky Blue, Cloud White, & Scarlet Red** sekaligus mematuhi kaidah kartografi dan meteorologi baku.

---

## 1. Kesatuan Palette Lintas Matplotlib, Chart.js & Leaflet

Gunakan kode hex identik di Python (`olah_data.py`), JavaScript (`charts.js`, `map.js`), dan CSS (`style.css`):

| Peran Visual | Kode Hex | Penggunaan Wajib |
|---|---|---|
| Latar kanvas plot / figur | `#FBFDFF` | Latar PNG Windrose & Boxplot (`facecolor='#FBFDFF'`), permukaan plot Chart.js |
| Teks judul & nilai | `#0D2235` | Tinta biru-laut gelap untuk judul, label kompas, nilai sorotan |
| Teks sumbu & tick | `#3C556E` | Label sumbu X/Y, tick angka, keterangan legenda |
| Grid & spine tipis | `#D6E8F6` / `#E3EFF9` / `#B9D7EE` | Garis grid halus (`#D6E8F6` Matplotlib, `#E3EFF9` Chart.js) & spine (`#B9D7EE`) |
| Suhu udara (kontinu) | `#0B6EC4` | Kurva utama Combo 24 Jam, outline kotak Boxplot, poligon Radar |
| Isi area halus | `#DCEFFA` | Isi kotak Boxplot, fill area Radar (`rgba(11, 110, 196, 0.15)`) |
| Curah hujan (diskrit) | `rgba(56, 189, 248, 0.45)` / `#0284C7` | Batang curah hujan Combo 24 Jam (batang jam aktif `#0284C7` solid) |
| Sorotan Scarlet Red | `#DC2626` | Garis median Boxplot, penanda vertikal jam aktif (`rgba(220,38,38,0.45)`), titik jam aktif (border `#DC2626` isi `#FFFFFF`), buffer hujan 2 km |
| Status Ideal (75–100) | `#15803D` | Marker peta, segmen Doughnut Ideal, choropleth risiko rendah |
| Status Waspada (45–74) | `#C27803` / `#D97706` | Marker peta (`#C27803`), segmen Doughnut Waspada (`#D97706`), choropleth risiko sedang |
| Status Tidak Disarankan (<45) | `#DC2626` | Marker peta, segmen Doughnut Tidak Disarankan, choropleth risiko tinggi, buffer hujan 2 km |

### Skala Warna Spasial (Raster, Choropleth & Heatmap)

- **Curah Hujan IDW Raster (Ramp Hujan Ilmiah)**:
  Biru muda (`#93C5FD`) → Cobalt (`#2563EB`) → Ungu tua (`#5B21B6`) → Merah tua (`#991B1B`), transparan penuh (`alpha = 0`) pada nilai `< 0.3 mm/jam`.
- **Estimasi LST Siang (Model Elevasi–UHI · Ref. GEE MOD11A2 — Perceptual Thermal)**:
  Colormap `RdYlBu_r` (`#313695` → `#74ADD1` → `#FFFFBF` → `#F46D43` → `#A50026`), alpha seragam `0.85`. Wajib diberi label transparan **`Estimasi LST Siang (Model Elevasi–UHI · Ref. GEE MOD11A2)`**, bukan dilabeli sebagai citra mentah `MOD11A2`.
- **LARANGAN COLORMAP**: **DILARANG** memakai `jet`, `rainbow`, atau `hsv`.

---

## 2. Konvensi Fisis & Satuan SI Meteorologi Wajib

1. **Konvensi Angin Meteorologi (Windrose & Tooltip Angin)**:
   - **`0°` / `360°` = Utara (`U`) WAJIB di bagian atas** plot polar (`set_theta_zero_location('N')`, `set_theta_direction(-1)`).
   - Definisi arah angin adalah **arah ASAL angin bertiup**, dicantumkan eksplisit pada keterangan plot.
2. **Representasi Geometri Variabel Kontinu vs Diskrit**:
   - **Suhu udara (`suhu_c`)** kontinu → **WAJIB garis (`line`)** pada sumbu Y kiri (`°C`).
   - **Curah hujan (`hujan_mm`)** diskrit → **WAJIB batang (`bar`)** pada sumbu Y kanan (`mm/jam`, `beginAtZero: true`).
3. **Satuan SI / Meteorologi Eksplisit**: `°C`, `mm/jam`, `%`, `m/s`, `°` + kompas (`U`, `TL`, `T`, `TG`, `S`, `BD`, `B`, `BL`), `mdpl`, `km`.

---

## 3. Standar Plot Matplotlib (`python_pipeline/olah_data.py`, 180 DPI)

- `facecolor='#FBFDFF'` untuk figur dan sumbu, tinta `#0D2235`, label/tick `#3C556E`, spine `#B9D7EE`, grid tipis `#D6E8F6`.
- **Boxplot Suhu Diurnal (`img/analitik/boxplot_<id_lokasi>.png`)**: hapus `top` & `right` spines, 8 blok 3 jam (`00–03` s.d. `21–24 WIB`), isi kotak `#DCEFFA`, outline `#0B6EC4`, garis median **Scarlet Red `#DC2626`** (`linewidth=2.2`).
- **Windrose Polar (`img/analitik/windrose_<id_lokasi>.png`)**: 8 sektor (`U`, `TL`, `T`, `TG`, `S`, `BD`, `B`, `BL`), 4 kelas kecepatan (`0–2`, `2–5`, `5–8`, `>8 m/s`) dengan palet Sky Blue + tinta gelap harmonis: `#94B8D4`, `#38BDF8`, `#0B6EC4`, `#0D2235`.
- **Raster IDW & LST (`img/raster_idw.png`, `img/raster_lst.png`)**: 100% bebas margin/sumbu/teks, grid `240 × 240`, Utara-di-atas cocok dengan `bounds` di `data/raster_meta.json`.

---

## 4. Standar Grafik Chart.js v4 (`js/charts.js`) & Heatmap DOM

- **Combo 24 Jam (`#chartKombinasi`)**: garis suhu `#0B6EC4`, batang hujan `rgba(56, 189, 248, 0.45)` (jam aktif `#0284C7`), garis vertikal jam aktif Scarlet tipis `rgba(220, 38, 38, 0.45)`, titik jam aktif isi `#FFFFFF` border `#DC2626` `2.5px`, grid `#E3EFF9`.
- **Radar 5 Aktivitas (`#chartRadar`)**: outline `#0B6EC4`, fill `rgba(11, 110, 196, 0.15)`, warna titik per sumbu `#15803D` / `#C27803` / `#DC2626`.
- **Donat Proporsi 24 Jam (`#chartDonat`)**: `cutout: '70%'`, segmen `#15803D`, `#D97706`, `#DC2626`, angka jam Ideal di tengah (`JetBrains Mono`).
- **Heatmap 7 × 24 (`#heatmapGrid`)**: 5 kelas selaras ramp IDW (`#EDF6FD`, `#93C5FD`, `#2563EB`, `#5B21B6`, `#991B1B`), sorotan kolom jam aktif `#DC2626`.
