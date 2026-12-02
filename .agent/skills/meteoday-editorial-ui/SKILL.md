---
name: meteoday-editorial-ui
description: >-
  Panduan sistem desain Swiss Atmospheric Instrument (palet Sky Blue, Cloud White,
  & Scarlet Red; referensi MeteoSwiss dan Yr.no) untuk membangun dan meninjau HTML5
  semantik serta CSS3 eksternal (css/style.css) pada portal METEODAY. Gunakan skill
  ini setiap kali menulis markup index.html, mengatur token warna, tipografi IBM Plex,
  tata letak map-first split workstation, komponen tabel/form, atau mengaudit tampilan
  bebas AI-slop.
---

# METEODAY Editorial UI — Sky Blue, Cloud White, & Scarlet Red

Skill ini mengunci bahasa visual portal **METEODAY** agar tampil layaknya instrumen meteorologi nasional yang tegas, terang, dan berkarakter (**Sky Blue**, **Cloud White**, dan **Scarlet Red**), mengacu pada kejelasan operasional *MeteoSwiss* dan *Yr.no* tanpa satu pun jejak desain generik AI. Seluruh implementasi wajib murni HTML5 semantik + CSS3 eksternal (`css/style.css`) sesuai `.agent/rules/01-me3105-guardrails.md` dan ID DOM di `.agent/rules/02-contracts.md`.

---

## 1. Token Warna Terkunci (`:root` di `css/style.css`)

Dilarang menyimpang dari token warna berikut. Seluruh warna status dan aksen sinkron 100% dengan `02-contracts.md` dan skill `meteo-scientific-viz`.

```css
:root {
  /* Sky Blue — Fondasi & Atmosfer Utama */
  --bg-canvas: #E2F1FC;          /* Latar kanvas luar halaman (sky blue cerah-sejuk) */
  --bg-surface: #FBFDFF;         /* Permukaan utama panel data (cloud white presisi) */
  --bg-card: #FFFFFF;            /* Permukaan murni plot, tabel & kontrol */
  --bg-subtle: #EDF6FD;          /* Header tabel, bar sekunder, tint hover ringan */
  --bg-hover-row: #EDF6FD;       /* Sorotan hover & baris aktif tabel */
  --border-hairline: #B9D7EE;    /* Garis struktural 1px bernuansa langit */
  --border-strong: #6A9AC0;      /* Pemisah aksen & pembatas kontrol */

  /* Topbar & Aksen Sky Blue */
  --topbar-bg: #0B6EC4;          /* Sky Blue dalam untuk topbar nasional */
  --topbar-bg-end: #1580D8;      /* Ujung gradasi atmosfer sangat halus topbar */
  --accent-primary: #0B6EC4;     /* Aksen interaktif, kurva suhu, rute */
  --accent-hover: #08559A;       /* Hover kontrol primer */
  --accent-tint: #EDF6FD;        /* Latar tint lembut kontrol */
  --accent-tint-strong: #DCEFFA; /* Tint aktif ringan */

  /* Tinta Tipografi (Bukan abu-abu Tailwind generik) */
  --text-primary: #0D2235;       /* Tinta biru-laut gelap: judul, nilai, teks utama */
  --text-secondary: #3C556E;     /* Label parameter, keterangan, sumbu */
  --text-muted: #5A748E;         /* Metadata & catatan kaki halus */

  /* Scarlet Red — Aksen Fokal Tegas & Peringatan Cuaca */
  --scarlet: #DC2626;            /* Scarlet utama: tab aktif, slider thumb, peringatan */
  --scarlet-bright: #E02424;     /* Aksen tajam titik mark & hover ringan */
  --scarlet-dark: #B91C1C;       /* Border & hover tombol Scarlet */

  /* Status Kelayakan (Buletin Teknis Tajam — NOL Soft Pastel AI Badges) */
  --status-ideal: #15803D;       /* Ideal (skor 75–100): border 1.5px + garis kiri 3px di atas putih */
  --status-waspada: #C27803;     /* Waspada (skor 45–74): border 1.5px #C27803 + aksen #D97706 di atas putih */
  --status-waspada-accent: #D97706;
  --status-bahaya: #DC2626;      /* Tidak Disarankan (< 45): solid Scarlet #DC2626 teks #FFFFFF */
  --status-bahaya-dark: #B91C1C;

  /* Tipografi & Geometri */
  --font-heading: 'Instrument Serif', Georgia, 'Times New Roman', serif;
  --font-sans: 'General Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, 'SFMono-Regular', Consolas, monospace;
  --radius-sm: 4px;
  --radius-md: 6px;
}
```

---

## 2. Gaya Indikator Status Buletin Teknis (Anti-Pastel)

Dilarang keras menggunakan pil pastel pudar (`#DCFCE7`, `#F0FDF4`, `#FEF3C7`, `#FFFBEB`, `#FEE2E2`, `#FEF2F2`). Gunakan gaya indikator teknis tajam:

- **`Tidak Disarankan (< 45)`**: latar solid **Scarlet Red (`#DC2626`)**, border `1.5px solid #B91C1C`, teks **Cloud White (`#FFFFFF`)** bold.
- **`Waspada (45–74)`**: latar putih bersih `#FFFFFF`, border `1.5px solid #C27803`, garis aksen kiri `3.5px solid #D97706`, teks gelap `#0D2235`.
- **`Ideal (75–100)`**: latar putih bersih `#FFFFFF`, border `1.5px solid #15803D`, garis aksen kiri `3.5px solid #15803D`, teks gelap `#0D2235`.
- **Marker Peta Leaflet**: lingkaran tegas Hijau (`#15803D`), Kuning-Ochre (`#C27803`), dan Scarlet Red (`#DC2626`) dengan ring putih tebal `2px`.

---

## 3. Tipografi, Penamaan Natural & Presisi Numerik

1. **Pasangan Font yang Disiplin**:
   - Seluruh judul utama & seksi (`h1`, `h2`, `h3`, `.brand-wordmark`, `.station-title`, `.section-heading`, `.subsection-title`, `.chart-block__title`, `.plot-frame__title`, `.footer-heading`) memakai `var(--font-heading)` (`Instrument Serif` dari Google Fonts, bobot `400`).
   - Seluruh teks utama, UI, subjudul, tab, label kontrol, header tabel, dan rekomendasi operasional memakai `var(--font-sans)` (`General Sans` dari Fontshare, bobot `400`, `500`, `600`, `700`) dalam **Title Case / Sentence Case** berbahasa Indonesia yang natural.
   - `var(--font-mono)` (`JetBrains Mono`) + `font-variant-numeric: tabular-nums` digunakan **HANYA untuk angka & data teknis** (jam WIB, skor `0–100`, suhu, hujan, RH, angin, koordinat DD/DMS, elevasi, jarak `km`, kode lokasi, NIM, angka heatmap & legenda). **DILARANG** memakai monospace uppercase untuk label judul dekoratif!
2. **Bebas Eyebrow Mekanis**:
   - Dilarang menulis pola uppercase bertitik pemisah seperti `"MODE ANALIS · KLIMATOLOGI 7 HARI (168 JAM)"` atau `"PARTISIPASI PUBLIK · CROWDSOURCING LOKAL"`. Gunakan judul langsung lugas dalam Title Case + subketerangan kalimat ringkas natural.

---

## 4. Arsitektur Tata Letak: Map-First Split Workstation di Atas Kanvas Sky Blue

1. **Top Command Bar (`#topbar`)**:
   - Sticky di atas, tinggi kompak (`52px` desktop, `46px` pada layar 720p), latar solid Sky Blue `#0B6EC4` (gradasi halus ke `#1580D8`), aksen garis atas `3px solid #DC2626`, tipografi Cloud White `#FFFFFF` kontras tinggi.
   - Kiri: Mark SVG minimalis beraksen titik Scarlet Red + wordmark `METEODAY` + subjudul natural `Pantauan Cuaca Cekungan Bandung` + `#dataSourceBadge`.
   - Tengah: Scrubber Waktu Diurnal (`#btnPrevHour`, `#timeSlider` ber-thumb Scarlet `#DC2626`, `#btnNextHour`, `#timeLabel`).
   - Kanan: Segmented Control (`#btnModeHarian` | `#btnModeAnalis`).
2. **Activity & Spatial Action Bar (`#controlStrip`)**:
   - Permukaan Cloud White `#FBFDFF` dengan border bawah `1px solid #B9D7EE`.
   - 5 tab aktivitas (`#tabOlahraga`–`#tabLapangan`): tab aktif ditandai garis bawah tegas `3px solid #DC2626`.
   - Filter `#chkHanyaIdeal` (`Hanya Ideal ≥ 75`) + `#idealCountBadge`, serta `#btnUkurJarak` dan `#btnResetPeta`.
3. **Workstation Utama Map-First (`#workstation`, Desktop `>= 1041px`)**:
   - Permukaan Cloud White `#FBFDFF` berbingkai `1px solid #B9D7EE` (`border-radius: 6px`) duduk bersih di atas kanvas Sky Blue `#E2F1FC` (margin bingkai `10px 12px` di desktop).
   - **Panel Kiri (`#spatialPanel`)**:
     - `#synopticStrip`: Strip Ringkasan Sinoptik Cekungan satu baris kompak langsung di atas peta (`#synopticTempRange`, `#synopticMaxRain`, `#synopticIdealCount`).
     - Kanvas peta `#map` + `#coordTelemetryBar` (`#coordDD`, `#coordDMS`) + `#routePanel` + `#rasterControlPanel` (Mode Analis).
   - **Panel Kanan (`#inspectorPanel`)**:
     - Proporsi vertikal terkalibrasi (`#chartKombinasi` `182px` di `1440×900` / `162px` di `1280×720`; `#chartRadar` & `#chartDonat` `202px` / `184px`) sehingga `#donatSummary` tampil 100% utuh tanpa terpotong di `1440×900` maupun `1280×720`.
4. **Seksi Bawah Terbingkai Rapi di Atas Kanvas Sky Blue**:
   - `#panelAnalis` (Mode Analis), `#bagianTabel`, `#bagianKomunitas` (facade thumbnail asli YouTube + tombol play Scarlet Red `#DC2626`), dan `#siteFooter`.

---

## 5. HARD BANLIST — Anti-Slop (ZERO TOLERANCE)

1. **NOL Emoji** di seluruh UI, tombol, badge, tooltip, tabel, maupun legenda.
2. **NOL Soft Pastel AI Badges** dan **NOL Pastel Icon Circles**.
3. **NOL Uppercase Monospace Eyebrow · Sub-Eyebrow** dan **NOL Poster Video SVG Buatan AI**.
4. **NOL Card-in-Card Nesting** dan **NOL Drop Shadow Tebal / Glassmorphism** (gunakan border tegas `1px solid #B9D7EE` + kontras Cloud White di atas Sky Blue `#E2F1FC`).
5. **NOL Gradient Neon / Ungu Cyberpunk / Dark-Mode Mengilap**.
6. **NOL Filler Copywriting AI** dan **NOL Framework CSS**.
