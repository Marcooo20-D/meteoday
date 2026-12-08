-- ============================================================================
-- METEODAY — Skema Basis Data Relasional 3NF (SQLite)
-- ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026)
-- Dosen Pengampu : Mamad Tamamadin, S.Si., M.Si., Ph.D. & Rachmy Fitriani, S.Si., M.Si.
-- Kelompok 8     : Atiqah Azalia Nibroos (12824054), Gias Sabik Putra Ellegi (12824055),
--                  Yohanida Azahra Rahmadewi (12824056), Desi Natalia Sagala (12824057),
--                  Ghazazka Razki Gunawan (12824058), Muhammad Asyrofi (12824059),
--                  Abiel Diva Ayu Nurani (12824064)
-- ============================================================================
-- Kaidah Normalisasi (1NF -> 2NF -> 3NF):
--   * 1NF : Setiap kolom bersifat atomik (koordinat terpisah lat_dd/lon_dd,
--           waktu terpecah tanggal/jam/waktu_wib, 1 observasi per baris).
--   * 2NF : Tidak ada ketergantungan parsial terhadap kunci primer.
--   * 3NF : Tidak ada ketergantungan transitif (atribut kecamatan seperti
--           nama_kecamatan & luas_km2 hanya tersimpan pada tb_zona, bukan
--           diduplikasi pada tb_lokasi maupun tb_cuaca).
-- Sistem Referensi Koordinat: WGS 84 (EPSG:4326)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- Bersihkan tabel secara aman (urutan terbalik dari ketergantungan FK)
DROP TABLE IF EXISTS tb_laporan_warga;
DROP TABLE IF EXISTS tb_cuaca;
DROP TABLE IF EXISTS tb_aturan_aktivitas;
DROP TABLE IF EXISTS tb_lokasi;
DROP TABLE IF EXISTS tb_zona;

-- ============================================================================
-- 1. TABEL ZONA KECAMATAN (tb_zona) — 8 Zona Cekungan Bandung (Z01-Z08)
-- ============================================================================
CREATE TABLE tb_zona (
    id_zona        TEXT PRIMARY KEY,
    nama_kecamatan TEXT NOT NULL UNIQUE,
    luas_km2       REAL NOT NULL CHECK (luas_km2 > 0),
    geom_polygon   TEXT NOT NULL
);

-- ============================================================================
-- 2. TABEL TITIK LOKASI AKTIVITAS (tb_lokasi) — 10 Titik Strategis (LOC01-LOC10)
-- ============================================================================
CREATE TABLE tb_lokasi (
    id_lokasi   TEXT PRIMARY KEY,
    id_zona     TEXT NOT NULL
                REFERENCES tb_zona(id_zona)
                ON UPDATE CASCADE
                ON DELETE RESTRICT,
    nama_lokasi TEXT NOT NULL,
    kategori    TEXT NOT NULL,
    lat_dd      REAL NOT NULL CHECK (lat_dd BETWEEN -7.2 AND -6.6),
    lon_dd      REAL NOT NULL CHECK (lon_dd BETWEEN 107.4 AND 107.9),
    elevasi_m   INTEGER NOT NULL CHECK (elevasi_m > 0)
);

-- ============================================================================
-- 3. TABEL OBSERVASI CUACA PER JAM (tb_cuaca) — 10 Lokasi x 7 Hari x 24 Jam
-- ============================================================================
CREATE TABLE tb_cuaca (
    id_obs         INTEGER PRIMARY KEY AUTOINCREMENT,
    id_lokasi      TEXT NOT NULL
                   REFERENCES tb_lokasi(id_lokasi)
                   ON UPDATE CASCADE
                   ON DELETE RESTRICT,
    tanggal        TEXT NOT NULL,
    jam            INTEGER NOT NULL CHECK (jam BETWEEN 0 AND 23),
    waktu_wib      TEXT NOT NULL,
    suhu_c         REAL NOT NULL CHECK (suhu_c BETWEEN 5 AND 45),
    rh_pct         REAL NOT NULL CHECK (rh_pct BETWEEN 10 AND 100),
    hujan_mm       REAL NOT NULL CHECK (hujan_mm >= 0),
    kec_angin_ms   REAL NOT NULL CHECK (kec_angin_ms >= 0),
    arah_angin_deg INTEGER NOT NULL CHECK (arah_angin_deg BETWEEN 0 AND 359),
    indeks_uv      REAL NOT NULL CHECK (indeks_uv >= 0),
    UNIQUE (id_lokasi, tanggal, jam)
);

CREATE INDEX idx_cuaca_lokasi_tgl_jam
    ON tb_cuaca (id_lokasi, tanggal, jam);

-- ============================================================================
-- 4. TABEL ATURAN AMBANG BATAS AKTIVITAS (tb_aturan_aktivitas) — Tabel 2 Laporan
-- ============================================================================
CREATE TABLE tb_aturan_aktivitas (
    id_aktivitas      TEXT PRIMARY KEY,
    nama_aktivitas    TEXT NOT NULL,
    hujan_ideal_max   REAL,
    hujan_waspada_max REAL,
    suhu_ideal_min    REAL,
    suhu_ideal_max    REAL,
    suhu_waspada_min  REAL,
    suhu_waspada_max  REAL,
    rh_ideal_max      REAL,
    rh_waspada_max    REAL,
    angin_ideal_min   REAL,
    angin_ideal_max   REAL,
    angin_waspada_max REAL,
    catatan_bahaya    TEXT
);

-- ============================================================================
-- 5. TABEL LAPORAN CUACA WARGA (tb_laporan_warga)
-- ============================================================================
CREATE TABLE tb_laporan_warga (
    id_laporan   INTEGER PRIMARY KEY AUTOINCREMENT,
    id_lokasi    TEXT NOT NULL
                 REFERENCES tb_lokasi(id_lokasi)
                 ON UPDATE CASCADE
                 ON DELETE RESTRICT,
    nama_pelapor TEXT NOT NULL,
    kondisi      TEXT NOT NULL CHECK (
                     kondisi IN (
                         'Cerah',
                         'Berawan',
                         'Gerimis',
                         'Hujan Lebat',
                         'Angin Kencang',
                         'Genangan'
                     )
                 ),
    catatan      TEXT,
    waktu_lapor  TEXT NOT NULL
);

-- ============================================================================
-- DATA MASTER 1: 8 ZONA KECAMATAN (Poligon GeoJSON RFC 7946 [lon, lat], WGS 84)
-- ============================================================================
INSERT INTO tb_zona (id_zona, nama_kecamatan, luas_km2, geom_polygon) VALUES
('Z01', 'Coblong', 7.43,
 '{"type":"Polygon","coordinates":[[[107.5975,-6.8640],[107.6130,-6.8630],[107.6245,-6.8745],[107.6230,-6.8940],[107.6140,-6.8975],[107.6010,-6.8960],[107.5965,-6.8810],[107.5975,-6.8640]]]}'),
('Z02', 'Bandung Wetan', 3.39,
 '{"type":"Polygon","coordinates":[[[107.6085,-6.8965],[107.6230,-6.8940],[107.6305,-6.9020],[107.6280,-6.9135],[107.6120,-6.9145],[107.6075,-6.9050],[107.6085,-6.8965]]]}'),
('Z03', 'Regol', 4.30,
 '{"type":"Polygon","coordinates":[[[107.5990,-6.9165],[107.6165,-6.9160],[107.6225,-6.9265],[107.6190,-6.9405],[107.6030,-6.9415],[107.5975,-6.9285],[107.5990,-6.9165]]]}'),
('Z04', 'Cimenyan', 53.08,
 '{"type":"Polygon","coordinates":[[[107.6140,-6.8340],[107.6520,-6.8310],[107.6760,-6.8510],[107.6720,-6.8820],[107.6420,-6.8840],[107.6245,-6.8745],[107.6130,-6.8630],[107.6140,-6.8340]]]}'),
('Z05', 'Lembang', 95.56,
 '{"type":"Polygon","coordinates":[[[107.5760,-6.7960],[107.6260,-6.7920],[107.6640,-6.8030],[107.6600,-6.8310],[107.6140,-6.8340],[107.5810,-6.8300],[107.5760,-6.7960]]]}'),
('Z06', 'Buahbatu', 7.93,
 '{"type":"Polygon","coordinates":[[[107.6260,-6.9360],[107.6560,-6.9355],[107.6635,-6.9510],[107.6570,-6.9650],[107.6290,-6.9645],[107.6245,-6.9490],[107.6260,-6.9360]]]}'),
('Z07', 'Jatinangor', 26.20,
 '{"type":"Polygon","coordinates":[[[107.7480,-6.9080],[107.7850,-6.9060],[107.7960,-6.9280],[107.7910,-6.9530],[107.7560,-6.9550],[107.7450,-6.9320],[107.7480,-6.9080]]]}'),
('Z08', 'Gedebage', 9.58,
 '{"type":"Polygon","coordinates":[[[107.6820,-6.9275],[107.7190,-6.9265],[107.7280,-6.9445],[107.7220,-6.9625],[107.6850,-6.9635],[107.6800,-6.9440],[107.6820,-6.9275]]]}');

-- ============================================================================
-- DATA MASTER 2: 10 TITIK LOKASI STRATEGIS CEKUNGAN BANDUNG (LOC01-LOC10)
-- ============================================================================
INSERT INTO tb_lokasi (id_lokasi, id_zona, nama_lokasi, kategori, lat_dd, lon_dd, elevasi_m) VALUES
('LOC01', 'Z01', 'ITB Ganesha',        'Kampus',         -6.889487, 107.609931,  768),
('LOC02', 'Z02', 'Lapangan Gasibu',    'Olahraga',       -6.900320, 107.618740,  735),
('LOC03', 'Z03', 'Alun-Alun Bandung',  'Pusat Kota',     -6.921850, 107.607080,  705),
('LOC04', 'Z04', 'Dago Atas / Tahura', 'Wisata Alam',    -6.856500, 107.632600, 1050),
('LOC05', 'Z05', 'Lembang',            'Dataran Tinggi', -6.811500, 107.617500, 1312),
('LOC06', 'Z06', 'Buah Batu',          'Permukiman',     -6.948800, 107.638200,  682),
('LOC07', 'Z01', 'Ciumbuleuit',        'Perbukitan',     -6.874200, 107.604800,  860),
('LOC08', 'Z07', 'ITB Jatinangor',     'Kampus',         -6.931767, 107.768816,  775),
('LOC09', 'Z04', 'Punclut',            'Wisata Alam',    -6.842800, 107.622400, 1120),
('LOC10', 'Z08', 'Gedebage',           'Dataran Rendah', -6.943500, 107.702000,  668);

-- ============================================================================
-- DATA MASTER 3: 5 ATURAN KELAYAKAN AKTIVITAS HARIAN (Tabel 2 Laporan ME3105)
-- ============================================================================
INSERT INTO tb_aturan_aktivitas (
    id_aktivitas, nama_aktivitas,
    hujan_ideal_max, hujan_waspada_max,
    suhu_ideal_min, suhu_ideal_max, suhu_waspada_min, suhu_waspada_max,
    rh_ideal_max, rh_waspada_max,
    angin_ideal_min, angin_ideal_max, angin_waspada_max,
    catatan_bahaya
) VALUES
(
    'olahraga', 'Olahraga Luar Ruang (Jogging / Sepeda)',
    0.0, 2.0,
    18.0, 27.0, 15.0, 31.0,
    85.0, 92.0,
    NULL, NULL, NULL,
    'Hujan > 2 mm/jam atau suhu > 31 °C. Penalti tambahan apabila kelembapan relatif sangat tinggi (> 85%).'
),
(
    'motor', 'Komuter Sepeda Motor',
    1.0, 5.0,
    NULL, NULL, NULL, NULL,
    NULL, NULL,
    0.0, 6.0, 10.0,
    'Hujan > 5 mm/jam atau angin > 10 m/s. Wajib mengenakan jas hujan dan waspadai angin kencang serta jalan licin.'
),
(
    'jemur', 'Menjemur Pakaian',
    0.0, 0.5,
    NULL, NULL, NULL, NULL,
    70.0, 82.0,
    2.0, 5.0, 8.0,
    'Hujan > 0,5 mm/jam atau kelembapan > 82%. Prioritas utama pada rendahnya kelembapan dan tiadanya hujan.'
),
(
    'wisata', 'Wisata dan Nongkrong Outdoor',
    0.0, 2.0,
    20.0, 28.0, 17.0, 30.0,
    NULL, NULL,
    0.0, 6.0, 9.0,
    'Hujan > 2 mm/jam atau angin > 9 m/s. Relevan untuk kawasan Lembang, Dago Atas, Punclut, dan pusat kota.'
),
(
    'lapangan', 'Kerja Lapangan / Survei',
    1.0, 5.0,
    NULL, NULL, NULL, NULL,
    NULL, NULL,
    0.0, 8.0, 12.0,
    'Hujan > 5 mm/jam atau angin > 12 m/s. Disertai kewaspadaan tinggi terhadap potensi sambaran petir dan gangguan instrumen.'
);

-- ============================================================================
-- DATA AWAL 4: 5 LAPORAN CUACA WARGA / MAHASISWA CEKUNGAN BANDUNG
-- ============================================================================
INSERT INTO tb_laporan_warga (id_lokasi, nama_pelapor, kondisi, catatan, waktu_lapor) VALUES
('LOC01', 'Nabila R.',       'Gerimis',       'Gerbang depan ITB sama sekitaran Labtek udah mulai gerimis merata, aspal agak licin.', '2026-04-15T15:40:00+07:00'),
('LOC05', 'Siti Nurhaliza',  'Hujan Lebat',   'Sekitar Alun-Alun Lembang hujan deras banget, berkabut tipis, jarak pandang pendek.', '2026-04-15T15:52:00+07:00'),
('LOC04', 'Raka P.',         'Angin Kencang', 'Jalur Dago Atas arah Tahura hujan deras sama angin kencang, ada ranting patah di pinggir jalan.', '2026-04-15T15:55:00+07:00'),
('LOC02', 'Arif Rahman',     'Berawan',       'Sisi utara Gasibu awannya udah gelap banget, angin mulai dingin, kayaknya bentar lagi turun hujan.', '2026-04-15T15:30:00+07:00'),
('LOC10', 'Dedi K.',         'Genangan',      'Di sini belum hujan tapi mulai ada genangan tipis pinggir Jl. Soekarno-Hatta, kayaknya limpasan dari utara.', '2026-04-15T15:45:00+07:00');
