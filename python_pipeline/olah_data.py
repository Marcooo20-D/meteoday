#!/usr/bin/env python3
"""METEODAY — Pipeline Pengolahan Spasial GIS, Raster IDW/LST & Plot Analitik (Fase 2).

Membaca basis data SQLite 3NF (data/meteoday.db) dan menjalankan:
  1. Quality Control (missing values, rentang fisis, koordinat WGS 84).
  2. Pembentukan 8 poligon kecamatan Cekungan Bandung (Z01-Z08) halus & non-overlapping
     berbasis kliping Voronoi (Sutherland-Hodgman) pada batas organik Cekungan Bandung,
     sinkronisasi kembali ke tb_zona.geom_polygon di meteoday.db, serta uji wajib
     ray-casting Point-in-Polygon untuk 10/10 titik tb_lokasi.
  3. Ekspor 7 berkas data JSON/GeoJSON sesuai kontrak .agent/rules/02-contracts.md:
     zona.geojson, lokasi.json, cuaca.json, aturan.json, laporan_awal.json,
     heatmap_mingguan.json, dan raster_meta.json.
  4. Generasi Dual Raster Overlay (240x240, lat [-6.985, -6.780], lon [107.560, 107.810]):
     - img/raster_idw.png : Interpolasi IDW (p=2, jarak metrik cos(phi)) hujan 16:00 WIB.
     - img/raster_lst.png : Estimasi Suhu Permukaan Lahan (LST) siang + koreksi elevasi/UHI.
  5. Generasi 20 plot analitik publikasi (180 DPI) sesuai meteo-scientific-viz/SKILL.md:
     - img/analitik/windrose_<id_lokasi>.png (10 file, 8 arah, 4 kelas kecepatan)
     - img/analitik/boxplot_<id_lokasi>.png  (10 file, 8 blok 3 jam diurnal 7 hari)

ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026) — Kelompok 8.
Dosen Pengampu: Mamad Tamamadin, S.Si., M.Si., Ph.D. & Rachmy Fitriani, S.Si., M.Si.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import pathlib
import sqlite3
import sys
from typing import Any

import matplotlib
matplotlib.use("Agg")  # Headless backend aman lintas OS
import matplotlib.colors as mcolors
import matplotlib.path as mpath
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd


# ============================================================================
# KONSTANTA SPASIAL & STANDAR VISUALISASI (Terkunci dengan 02-contracts.md)
# ============================================================================
SOUTH_LAT = -6.985
NORTH_LAT = -6.780
WEST_LON = 107.560
EAST_LON = 107.810
RASTER_BOUNDS = [[SOUTH_LAT, WEST_LON], [NORTH_LAT, EAST_LON]]
GRID_N = 240
REF_LAT_DEG = (SOUTH_LAT + NORTH_LAT) / 2.0  # -6.8825 deg
COS_PHI = math.cos(math.radians(REF_LAT_DEG))
KM_PER_DEG_LAT = 110.574
KM_PER_DEG_LON = 111.320 * COS_PHI
WIB_TZ = dt.timezone(dt.timedelta(hours=7))

# Standar Matplotlib (Sky Blue, Cloud White, & Scarlet Red / meteo-scientific-viz)
plt.rcParams.update(
    {
        "font.family": "sans-serif",
        "font.sans-serif": ["IBM Plex Sans", "Segoe UI", "Arial", "DejaVu Sans"],
        "text.color": "#0D2235",
        "axes.labelcolor": "#3C556E",
        "xtick.color": "#3C556E",
        "ytick.color": "#3C556E",
        "axes.edgecolor": "#B9D7EE",
        "axes.facecolor": "#FBFDFF",
        "figure.facecolor": "#FBFDFF",
        "savefig.dpi": 180,
    }
)

# Batas organik multi-vertex Cekungan Bandung (WGS 84 [lon, lat], CCW, tertutup)
# Mengikuti lengkung geografis: utara Lembang/Cimenyan, timur Jatinangor, selatan
# Gedebage/Buahbatu, dan tepi barat Coblong/Regol (di dalam bbox raster).
BASIN_OUTER_RING: list[tuple[float, float]] = [
    (107.574, -6.805),
    (107.590, -6.792),
    (107.614, -6.787),
    (107.638, -6.791),
    (107.662, -6.804),
    (107.680, -6.824),
    (107.694, -6.846),
    (107.716, -6.866),
    (107.744, -6.883),
    (107.774, -6.893),
    (107.795, -6.908),
    (107.802, -6.931),
    (107.795, -6.953),
    (107.774, -6.968),
    (107.744, -6.973),
    (107.712, -6.977),
    (107.676, -6.978),
    (107.640, -6.975),
    (107.612, -6.966),
    (107.592, -6.949),
    (107.584, -6.924),
    (107.582, -6.896),
    (107.576, -6.864),
    (107.571, -6.833),
]


# ============================================================================
# 1. QUALITY CONTROL & PEMBACAAN BASIS DATA 3NF
# ============================================================================
def load_and_qc_database(
    db_path: pathlib.Path,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Membaca 5 tabel SQLite 3NF dan melakukan Quality Control ketat."""
    if not db_path.exists():
        raise FileNotFoundError(f"Basis data tidak ditemukan: {db_path}. Jalankan ingest_data.py dahulu.")

    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        fk_errors = conn.execute("PRAGMA foreign_key_check;").fetchall()
        assert len(fk_errors) == 0, f"PRAGMA foreign_key_check gagal: {fk_errors}"

        df_zona = pd.read_sql_query("SELECT * FROM tb_zona ORDER BY id_zona", conn)
        df_lokasi = pd.read_sql_query("SELECT * FROM tb_lokasi ORDER BY id_lokasi", conn)
        df_cuaca = pd.read_sql_query(
            "SELECT * FROM tb_cuaca ORDER BY id_lokasi, tanggal, jam", conn
        )
        df_aturan = pd.read_sql_query("SELECT * FROM tb_aturan_aktivitas", conn)
        df_laporan = pd.read_sql_query(
            "SELECT * FROM tb_laporan_warga ORDER BY waktu_lapor DESC, id_laporan DESC", conn
        )
    finally:
        conn.close()

    # QC 1: Jumlah entitas master & kelengkapan observasi
    assert len(df_zona) == 8, f"Expected 8 zona, ditemukan {len(df_zona)}"
    assert len(df_lokasi) == 10, f"Expected 10 lokasi, ditemukan {len(df_lokasi)}"
    assert len(df_aturan) == 5, f"Expected 5 aturan aktivitas, ditemukan {len(df_aturan)}"
    assert len(df_cuaca) == 1680, f"Expected 1680 baris cuaca, ditemukan {len(df_cuaca)}"

    # QC 2: Missing values (wajib 0 NaN pada seluruh kolom wajib)
    required_cuaca_cols = [
        "id_lokasi", "tanggal", "jam", "waktu_wib",
        "suhu_c", "rh_pct", "hujan_mm", "kec_angin_ms", "arah_angin_deg", "indeks_uv",
    ]
    null_count = int(df_cuaca[required_cuaca_cols].isna().sum().sum())
    assert null_count == 0, f"QC GAGAL: ditemukan {null_count} nilai kosong pada tb_cuaca"
    assert int(df_lokasi.isna().sum().sum()) == 0, "QC GAGAL: nilai kosong pada tb_lokasi"

    # QC 3: Validasi rentang fisis meteorologi & koordinat WGS 84
    assert df_cuaca["suhu_c"].between(5.0, 45.0).all(), "QC GAGAL: suhu_c di luar [5, 45] °C"
    assert df_cuaca["rh_pct"].between(10.0, 100.0).all(), "QC GAGAL: rh_pct di luar [10, 100] %"
    assert (df_cuaca["hujan_mm"] >= 0.0).all(), "QC GAGAL: hujan_mm negatif"
    assert (df_cuaca["kec_angin_ms"] >= 0.0).all(), "QC GAGAL: kec_angin_ms negatif"
    assert df_cuaca["arah_angin_deg"].between(0, 359).all(), "QC GAGAL: arah_angin_deg di luar [0, 359]"
    assert (df_cuaca["indeks_uv"] >= 0.0).all(), "QC GAGAL: indeks_uv negatif"
    assert df_lokasi["lat_dd"].between(-7.2, -6.6).all(), "QC GAGAL: lat_dd di luar Cekungan Bandung"
    assert df_lokasi["lon_dd"].between(107.4, 107.9).all(), "QC GAGAL: lon_dd di luar Cekungan Bandung"

    print(
        f"[QC PASS] 0 missing values | 1.680 observasi valid secara fisis | "
        f"10 koordinat WGS 84 valid | 8 zona & 5 aturan terverifikasi."
    )
    return df_zona, df_lokasi, df_cuaca, df_aturan, df_laporan


# ============================================================================
# 2. GEOMETRI VORONOI NON-OVERLAPPING & UJI WAJIB POINT-IN-POLYGON
# ============================================================================
def _clip_polygon_halfplane(
    poly: list[tuple[float, float]],
    ax: float,
    ay: float,
    bx: float,
    by: float,
) -> list[tuple[float, float]]:
    """Kliping poligon dengan setengah-bidang Voronoi yang lebih dekat ke A daripada B.

    Dalam ruang planar terkoreksi metrik (x = lon * cos(phi), y = lat):
    Titik P = (x, y) lebih dekat ke A = (ax, ay) daripada B = (bx, by) iff:
      (B - A) · (P - M) <= 0,  dengan M = (A + B) / 2.
    """
    mx = 0.5 * (ax + bx)
    my = 0.5 * (ay + by)
    nx = bx - ax
    ny = by - ay

    def signed_val(pt: tuple[float, float]) -> float:
        return nx * (pt[0] - mx) + ny * (pt[1] - my)

    if not poly:
        return []

    output: list[tuple[float, float]] = []
    n = len(poly)
    for i in range(n):
        p1 = poly[i]
        p2 = poly[(i + 1) % n]
        v1 = signed_val(p1)
        v2 = signed_val(p2)
        in1 = v1 <= 1e-12
        in2 = v2 <= 1e-12

        if in1 and in2:
            output.append(p2)
        elif in1 and not in2:
            denom = v1 - v2
            if abs(denom) > 1e-15:
                t = v1 / denom
                output.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
        elif not in1 and in2:
            denom = v1 - v2
            if abs(denom) > 1e-15:
                t = v1 / denom
                output.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
            output.append(p2)
    return output


def _dedupe_ring(coords: list[tuple[float, float]], tol: float = 1e-6) -> list[list[float]]:
    """Membersihkan simpul duplikat berdekatan dan menutup ring GeoJSON [lon, lat]."""
    cleaned: list[list[float]] = []
    for lon, lat in coords:
        pt = [round(lon, 6), round(lat, 6)]
        if not cleaned or abs(pt[0] - cleaned[-1][0]) > tol or abs(pt[1] - cleaned[-1][1]) > tol:
            cleaned.append(pt)
    if len(cleaned) >= 2 and abs(cleaned[0][0] - cleaned[-1][0]) <= tol and abs(cleaned[0][1] - cleaned[-1][1]) <= tol:
        cleaned.pop()
    assert len(cleaned) >= 3, "Poligon hasil kliping memiliki kurang dari 3 simpul"
    cleaned.append(cleaned[0])
    return cleaned


def build_voronoi_zone_polygons(
    df_zona: pd.DataFrame, df_lokasi: pd.DataFrame
) -> dict[str, dict[str, Any]]:
    """Membangun 8 poligon zona Cekungan Bandung halus & 100% non-overlapping.

    Setiap zona dihitung sebagai sel Voronoi metrik berbasis sentroid titik lokasinya
    dan dipotong terhadap batas organik multi-vertex Cekungan Bandung (BASIN_OUTER_RING).
    """
    # Hitung titik benih (sentroid lokasi) per zona dalam ruang terkoreksi cos(phi)
    zone_seeds: dict[str, tuple[float, float]] = {}
    for id_zona in df_zona["id_zona"]:
        sub = df_lokasi[df_lokasi["id_zona"] == id_zona]
        mean_lon = float(sub["lon_dd"].mean())
        mean_lat = float(sub["lat_dd"].mean())
        zone_seeds[id_zona] = (mean_lon * COS_PHI, mean_lat)

    outer_metric = [(lon * COS_PHI, lat) for lon, lat in BASIN_OUTER_RING]

    polygons: dict[str, dict[str, Any]] = {}
    zone_ids = list(df_zona["id_zona"])
    for zid in zone_ids:
        poly = list(outer_metric)
        ax, ay = zone_seeds[zid]
        for other_id in zone_ids:
            if other_id == zid:
                continue
            bx, by = zone_seeds[other_id]
            poly = _clip_polygon_halfplane(poly, ax, ay, bx, by)

        # Kembalikan ke WGS 84 (lon_dd, lat_dd)
        wgs84_pts = [(x / COS_PHI, y) for x, y in poly]
        ring = _dedupe_ring(wgs84_pts)
        polygons[zid] = {"type": "Polygon", "coordinates": [ring]}

    return polygons


def point_in_polygon(lon: float, lat: float, polygon_geojson: dict[str, Any]) -> bool:
    """Algoritma Ray-Casting Point-in-Polygon (WGS 84 [lon, lat])."""
    ring = polygon_geojson["coordinates"][0]
    inside = False
    n = len(ring)
    for i in range(n - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        intersects = ((y1 > lat) != (y2 > lat)) and (
            lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1
        )
        if intersects:
            inside = not inside
    return inside


def sync_polygons_and_verify_pip(
    db_path: pathlib.Path,
    polygons: dict[str, dict[str, Any]],
    df_lokasi: pd.DataFrame,
) -> None:
    """Menyimpan 8 poligon Voronoi ke tb_zona.geom_polygon dan menjalankan uji wajib PIP."""
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        with conn:
            for zid, geom in polygons.items():
                conn.execute(
                    "UPDATE tb_zona SET geom_polygon = ? WHERE id_zona = ?",
                    (json.dumps(geom, separators=(",", ":")), zid),
                )
        # Baca ulang langsung dari SQLite untuk verifikasi integritas end-to-end
        db_geoms = {
            row[0]: json.loads(row[1])
            for row in conn.execute("SELECT id_zona, geom_polygon FROM tb_zona").fetchall()
        }
    finally:
        conn.close()

    passed = 0
    for _, loc in df_lokasi.iterrows():
        zid = str(loc["id_zona"])
        lon = float(loc["lon_dd"])
        lat = float(loc["lat_dd"])
        inside_own = point_in_polygon(lon, lat, db_geoms[zid])
        assert inside_own, (
            f"Point-in-Polygon GAGAL: {loc['id_lokasi']} ({loc['nama_lokasi']}) "
            f"[{lat}, {lon}] di luar poligon {zid}!"
        )
        # Pastikan non-overlapping: titik tidak boleh masuk poligon zona lain
        other_hits = [
            oid for oid, ogeom in db_geoms.items() if oid != zid and point_in_polygon(lon, lat, ogeom)
        ]
        assert not other_hits, (
            f"Poligon overlap terdeteksi: {loc['id_lokasi']} masuk ke zona lain {other_hits}!"
        )
        passed += 1

    print(f"[PIP PASS] {passed}/{len(df_lokasi)} lokasi LULUS uji Point-in-Polygon (0 overlap).")


# ============================================================================
# 3. EKSPOR 6 BERKAS JSON/GEOJSON UTAMA SESUAI 02-contracts.md
# ============================================================================
def classify_zone_risk(hujan_rata_16_mm: float) -> str:
    if hujan_rata_16_mm >= 6.0:
        return "Tinggi"
    if hujan_rata_16_mm >= 1.0:
        return "Sedang"
    return "Rendah"


def export_vector_and_json_datasets(
    data_dir: pathlib.Path,
    df_zona: pd.DataFrame,
    df_lokasi: pd.DataFrame,
    df_cuaca: pd.DataFrame,
    df_aturan: pd.DataFrame,
    df_laporan: pd.DataFrame,
    polygons: dict[str, dict[str, Any]],
) -> tuple[str, int, str, pd.DataFrame, pd.DataFrame]:
    """Mengekspor zona.geojson, lokasi.json, cuaca.json, aturan.json, laporan_awal.json, heatmap_mingguan.json."""
    tanggal_aktif = str(df_cuaca["tanggal"].max())
    df_active = df_cuaca[df_cuaca["tanggal"] == tanggal_aktif].copy()

    # Baca metadata sumber data & jam referensi WIB dari ingest_meta.json bila tersedia
    ingest_meta_path = data_dir / "ingest_meta.json"
    if ingest_meta_path.exists():
        ingest_meta = json.loads(ingest_meta_path.read_text(encoding="utf-8"))
        sumber_data = str(ingest_meta.get("sumber_data", "calibrated"))
        default_ref = dt.datetime.now(WIB_TZ).hour if sumber_data == "openmeteo" else 16
        ref_jam = int(ingest_meta.get("jam_referensi_wib", default_ref)) % 24
    else:
        sumber_data = "calibrated"
        ref_jam = 16

    df_active_ref = df_active[df_active["jam"] == ref_jam].copy()
    if df_active_ref.empty:
        ref_jam = int(df_active["jam"].max())
        df_active_ref = df_active[df_active["jam"] == ref_jam].copy()

    # 3.1 data/zona.geojson (8 poligon + agregat hujan/suhu jam referensi + tingkat_risiko)
    merged_ref = df_active_ref.merge(df_lokasi[["id_lokasi", "id_zona"]], on="id_lokasi", how="inner")
    zone_agg = (
        merged_ref.groupby("id_zona", as_index=False)
        .agg(hujan_rata_16_mm=("hujan_mm", "mean"), suhu_rata_16_c=("suhu_c", "mean"))
        .set_index("id_zona")
    )

    features = []
    for _, z in df_zona.iterrows():
        zid = str(z["id_zona"])
        hujan_avg = round(float(zone_agg.loc[zid, "hujan_rata_16_mm"]), 2)
        suhu_avg = round(float(zone_agg.loc[zid, "suhu_rata_16_c"]), 2)
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "id_zona": zid,
                    "nama_kecamatan": str(z["nama_kecamatan"]),
                    "luas_km2": round(float(z["luas_km2"]), 2),
                    "hujan_rata_16_mm": hujan_avg,
                    "suhu_rata_16_c": suhu_avg,
                    "tingkat_risiko": classify_zone_risk(hujan_avg),
                },
                "geometry": polygons[zid],
            }
        )
    zona_geojson = {
        "type": "FeatureCollection",
        "name": "zona_cekungan_bandung",
        "features": features,
    }
    (data_dir / "zona.geojson").write_text(
        json.dumps(zona_geojson, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 3.2 data/lokasi.json (10 lokasi + JOIN nama_kecamatan + path aset plot analitik)
    zona_name_map = dict(zip(df_zona["id_zona"], df_zona["nama_kecamatan"]))
    lokasi_list = []
    for _, row in df_lokasi.iterrows():
        lid = str(row["id_lokasi"])
        zid = str(row["id_zona"])
        lokasi_list.append(
            {
                "id_lokasi": lid,
                "id_zona": zid,
                "nama_kecamatan": str(zona_name_map[zid]),
                "nama_lokasi": str(row["nama_lokasi"]),
                "kategori": str(row["kategori"]),
                "lat_dd": round(float(row["lat_dd"]), 6),
                "lon_dd": round(float(row["lon_dd"]), 6),
                "elevasi_m": int(row["elevasi_m"]),
                "img_windrose": f"img/analitik/windrose_{lid}.png",
                "img_boxplot": f"img/analitik/boxplot_{lid}.png",
            }
        )
    (data_dir / "lokasi.json").write_text(
        json.dumps(lokasi_list, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 3.3 data/cuaca.json (meta + 240 observasi Hari Aktif: 10 lokasi x 24 jam)
    observasi_list = []
    for _, row in df_active.sort_values(["id_lokasi", "jam"]).iterrows():
        observasi_list.append(
            {
                "id_obs": int(row["id_obs"]),
                "id_lokasi": str(row["id_lokasi"]),
                "tanggal": str(row["tanggal"]),
                "jam": int(row["jam"]),
                "waktu_wib": str(row["waktu_wib"]),
                "suhu_c": round(float(row["suhu_c"]), 1),
                "rh_pct": round(float(row["rh_pct"]), 1),
                "hujan_mm": round(float(row["hujan_mm"]), 2),
                "kec_angin_ms": round(float(row["kec_angin_ms"]), 2),
                "arah_angin_deg": int(row["arah_angin_deg"]),
                "indeks_uv": round(float(row["indeks_uv"]), 1),
            }
        )
    cuaca_json = {
        "meta": {
            "sumber_data": sumber_data,
            "tanggal_aktif": tanggal_aktif,
            "jam_referensi_wib": ref_jam,
            "zona_waktu": "Asia/Jakarta (WIB, UTC+7)",
            "crs": "EPSG:4326",
            "jumlah_lokasi": len(df_lokasi),
            "jumlah_jam": 24,
            "jumlah_baris_db": len(df_cuaca),
            "diperbarui_wib": dt.datetime.now(WIB_TZ).isoformat(timespec="seconds"),
        },
        "observasi": observasi_list,
    }
    (data_dir / "cuaca.json").write_text(
        json.dumps(cuaca_json, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 3.4 data/aturan.json (5 aturan aktivitas selaras 1:1 tb_aturan_aktivitas)
    order_ids = ["olahraga", "motor", "jemur", "wisata", "lapangan"]
    df_aturan_ord = df_aturan.set_index("id_aktivitas").loc[order_ids].reset_index()

    def _opt_float(val: Any) -> float | None:
        return None if pd.isna(val) else round(float(val), 2)

    aktivitas_list = []
    for _, r in df_aturan_ord.iterrows():
        aktivitas_list.append(
            {
                "id_aktivitas": str(r["id_aktivitas"]),
                "nama_aktivitas": str(r["nama_aktivitas"]),
                "hujan_ideal_max": _opt_float(r["hujan_ideal_max"]),
                "hujan_waspada_max": _opt_float(r["hujan_waspada_max"]),
                "suhu_ideal_min": _opt_float(r["suhu_ideal_min"]),
                "suhu_ideal_max": _opt_float(r["suhu_ideal_max"]),
                "suhu_waspada_min": _opt_float(r["suhu_waspada_min"]),
                "suhu_waspada_max": _opt_float(r["suhu_waspada_max"]),
                "rh_ideal_max": _opt_float(r["rh_ideal_max"]),
                "rh_waspada_max": _opt_float(r["rh_waspada_max"]),
                "angin_ideal_min": _opt_float(r["angin_ideal_min"]),
                "angin_ideal_max": _opt_float(r["angin_ideal_max"]),
                "angin_waspada_max": _opt_float(r["angin_waspada_max"]),
                "catatan_bahaya": str(r["catatan_bahaya"]),
            }
        )
    aturan_json = {
        "kategori_skor": {"ideal_min": 75, "waspada_min": 45},
        "aktivitas": aktivitas_list,
    }
    (data_dir / "aturan.json").write_text(
        json.dumps(aturan_json, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 3.5 data/laporan_awal.json (laporan seed & warga dari tb_laporan_warga)
    laporan_list = []
    for _, r in df_laporan.iterrows():
        rep_id = int(r["id_laporan"])
        laporan_list.append(
            {
                "id_laporan": rep_id,
                "id_lokasi": str(r["id_lokasi"]),
                "nama_pelapor": str(r["nama_pelapor"]),
                "kondisi": str(r["kondisi"]),
                "catatan": str(r["catatan"]) if not pd.isna(r["catatan"]) else "",
                "waktu_lapor": str(r["waktu_lapor"]),
                "sumber": "seed" if rep_id <= 5 else "server",
            }
        )
    (data_dir / "laporan_awal.json").write_text(
        json.dumps(laporan_list, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 3.6 data/heatmap_mingguan.json (Matriks 7 hari kronologis H-6..Hari Aktif x 24 jam)
    weekday_names_id = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]
    sorted_dates = sorted(str(d) for d in df_cuaca["tanggal"].unique())
    chrono_labels: list[str] = []
    for iso_d in sorted_dates:
        d_obj = dt.date.fromisoformat(iso_d)
        chrono_labels.append(f"{weekday_names_id[d_obj.weekday()]} {d_obj.day:02d}/{d_obj.month:02d}")

    per_lokasi_hm: dict[str, list[list[float]]] = {}
    all_matrices = []
    for lid in df_lokasi["id_lokasi"]:
        sub = df_cuaca[df_cuaca["id_lokasi"] == lid]
        piv = (
            sub.pivot_table(index="tanggal", columns="jam", values="hujan_mm", aggfunc="mean")
            .reindex(index=sorted_dates, columns=range(24), fill_value=0.0)
            .fillna(0.0)
        )
        mat = [[round(float(v), 2) for v in row] for row in piv.to_numpy()]
        per_lokasi_hm[str(lid)] = mat
        all_matrices.append(piv.to_numpy())

    rata_mat = np.mean(np.stack(all_matrices, axis=0), axis=0)
    rata_cekungan = [[round(float(v), 2) for v in row] for row in rata_mat]
    max_val = max(10.0, round(float(df_cuaca["hujan_mm"].max()), 1))

    heatmap_json = {
        "meta": {
            "parameter": "curah_hujan_rerata_mm",
            "satuan": "mm/jam",
            "hari_labels": chrono_labels,
            "tanggal_urut": sorted_dates,
            "jam_labels": list(range(24)),
            "nilai_min": 0.0,
            "nilai_max": max_val,
        },
        "rata_cekungan": rata_cekungan,
        "per_lokasi": per_lokasi_hm,
    }
    (data_dir / "heatmap_mingguan.json").write_text(
        json.dumps(heatmap_json, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    print(
        "[JSON PASS] Diekspor: zona.geojson, lokasi.json, cuaca.json (240 obs), "
        f"aturan.json, laporan_awal.json, heatmap_mingguan.json (ref {tanggal_aktif} {ref_jam:02d}:00 WIB)."
    )
    return tanggal_aktif, ref_jam, sumber_data, df_active, df_active_ref


# ============================================================================
# 4. DUAL RASTER OVERLAY (IDW CURAH HUJAN + LST SUHU PERMUKAAN, 240x240)
# ============================================================================
def _idw_interpolate_grid(
    station_lons: np.ndarray,
    station_lats: np.ndarray,
    station_vals: np.ndarray,
    grid_lons: np.ndarray,
    grid_lats: np.ndarray,
    power: float = 2.0,
    eps_km2: float = 0.08,
) -> np.ndarray:
    """Interpolasi IDW (p=2) berbasis jarak metrik terkoreksi cos(phi) lintang Bandung."""
    lon_2d, lat_2d = np.meshgrid(grid_lons, grid_lats)  # shape (GRID_N, GRID_N), baris 0 = Utara
    dx = (lon_2d[:, :, None] - station_lons[None, None, :]) * KM_PER_DEG_LON
    dy = (lat_2d[:, :, None] - station_lats[None, None, :]) * KM_PER_DEG_LAT
    dist2 = dx * dx + dy * dy + eps_km2
    weights = dist2 ** (-0.5 * power)
    return np.sum(weights * station_vals[None, None, :], axis=2) / np.sum(weights, axis=2)


def _save_georeferenced_rgba_png(rgba: np.ndarray, out_path: pathlib.Path) -> None:
    """Menyimpan matriks RGBA ke PNG transparan tanpa margin/sumbu/teks untuk L.imageOverlay."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # Render pada kanvas tepat 0..1 tanpa sumbu/margin dengan resolusi 480x480 halus
    fig = plt.figure(figsize=(4.0, 4.0), dpi=120)
    fig.patch.set_alpha(0.0)
    ax = fig.add_axes([0.0, 0.0, 1.0, 1.0])
    ax.imshow(rgba, origin="upper", aspect="auto", interpolation="bilinear")
    ax.set_axis_off()
    fig.savefig(
        str(out_path),
        dpi=120,
        transparent=True,
        bbox_inches="tight",
        pad_inches=0,
    )
    plt.close(fig)


def generate_dual_rasters(
    img_dir: pathlib.Path,
    data_dir: pathlib.Path,
    df_lokasi: pd.DataFrame,
    df_active: pd.DataFrame,
    df_active_ref: pd.DataFrame,
    tanggal_aktif: str,
    ref_jam: int = 16,
) -> None:
    """Membangun img/raster_idw.png, img/raster_lst.png, dan data/raster_meta.json."""
    # Grid 240x240 berorientasi Utara-di-atas (baris 0 = NORTH_LAT, baris 239 = SOUTH_LAT)
    grid_lats = np.linspace(NORTH_LAT, SOUTH_LAT, GRID_N)
    grid_lons = np.linspace(WEST_LON, EAST_LON, GRID_N)
    lon_2d, lat_2d = np.meshgrid(grid_lons, grid_lats)

    # Masker organik Cekungan Bandung (1.0 di dalam BASIN_OUTER_RING, tepi halus 4 piksel di luar)
    basin_path = mpath.Path(BASIN_OUTER_RING)
    pts_flat = np.column_stack((lon_2d.ravel(), lat_2d.ravel()))
    inside_mask = basin_path.contains_points(pts_flat, radius=0.004).reshape((GRID_N, GRID_N)).astype(float)
    # Penghalusan tepi kotak 5x5 sederhana tanpa mengaburkan interior
    padded = np.pad(inside_mask, 2, mode="edge")
    smooth_mask = sum(
        padded[2 + dy : 2 + dy + GRID_N, 2 + dx : 2 + dx + GRID_N]
        for dy in (-2, -1, 0, 1, 2)
        for dx in (-2, -1, 0, 1, 2)
    ) / 25.0
    basin_alpha_weight = np.where(inside_mask > 0.5, 1.0, smooth_mask)

    # Gabungkan koordinat & elevasi dengan observasi jam referensi & 13:00 WIB
    df_ref = df_lokasi.merge(df_active_ref, on="id_lokasi", how="inner")
    df_13 = df_lokasi.merge(df_active[df_active["jam"] == 13], on="id_lokasi", how="inner")

    st_lons = df_ref["lon_dd"].to_numpy(dtype=float)
    st_lats = df_ref["lat_dd"].to_numpy(dtype=float)
    st_elev = df_ref["elevasi_m"].to_numpy(dtype=float)
    st_rain_ref = df_ref["hujan_mm"].to_numpy(dtype=float)

    # --- RASTER 1: IDW CURAH HUJAN (Jam Referensi WIB) ---
    idw_rain = _idw_interpolate_grid(st_lons, st_lats, st_rain_ref, grid_lons, grid_lats, power=2.0)

    # Ramp warna curah hujan ilmiah: biru muda -> cobalt -> ungu tua -> merah tua
    rain_cmap = mcolors.LinearSegmentedColormap.from_list(
        "meteoday_rain_idw",
        [
            (0.00, "#93C5FD"),  # Biru muda (0,3 mm/jam)
            (0.22, "#2563EB"),  # Cobalt (~3,5 mm/jam)
            (0.55, "#5B21B6"),  # Ungu tua (~8,4 mm/jam)
            (1.00, "#991B1B"),  # Merah tua (15,0 mm/jam)
        ],
    )
    idw_vmax = 15.0
    rain_norm = np.clip((idw_rain - 0.3) / (idw_vmax - 0.3), 0.0, 1.0)
    rgba_idw = rain_cmap(rain_norm)

    # Transparan penuh (alpha = 0) pada nilai < 0.3 mm/jam, transisi halus 0.3-1.8 mm/jam ke 0.62-0.88
    feather = np.clip((idw_rain - 0.3) / 1.5, 0.0, 1.0)
    intensity = np.clip((idw_rain - 0.3) / (idw_vmax - 0.3), 0.0, 1.0)
    alpha_idw = np.where(
        idw_rain < 0.3,
        0.0,
        feather * (0.62 + 0.26 * (intensity ** 0.6)),
    )
    rgba_idw[:, :, 3] = alpha_idw * basin_alpha_weight
    _save_georeferenced_rgba_png(rgba_idw, img_dir / "raster_idw.png")

    # --- RASTER 2: ESTIMASI LST SIANG HARI (Cekungan Bandung + UHI & Elevasi) ---
    # 1) Interpolasi medan elevasi (mdpl) dan suhu udara siang jam 13:00 WIB
    df_13_ord = df_13.set_index("id_lokasi").loc[df_ref["id_lokasi"]].reset_index()
    st_temp13 = df_13_ord["suhu_c"].to_numpy(dtype=float)

    elev_grid = _idw_interpolate_grid(st_lons, st_lats, st_elev, grid_lons, grid_lats, power=2.0, eps_km2=0.35)
    temp13_grid = _idw_interpolate_grid(st_lons, st_lats, st_temp13, grid_lons, grid_lats, power=2.0, eps_km2=0.35)

    # 2) Model selisih permukaan-udara (LST - T_air) berbasis elevasi & Urban Heat Island (UHI):
    #    - Pusat kota & dataran rendah (Alun-Alun, Buah Batu, Gedebage, Gasibu): UHI kuat (+3,6 s.d. +4,8 C -> LST 31-35 C)
    #    - Perbukitan bervegetasi utara (Lembang, Punclut, Tahura > 1050 m): kanopi hutan dingin (-2,0 s.d. -4,2 C -> LST 21-25 C)
    # Jarak dari inti urban pusat kota Bandung (-6.922, 107.618) dan koridor dataran rendah timur-selatan (-6.944, 107.685)
    d_core = np.sqrt(((lon_2d - 107.618) * KM_PER_DEG_LON) ** 2 + ((lat_2d - (-6.922)) * KM_PER_DEG_LAT) ** 2)
    d_east = np.sqrt(((lon_2d - 107.688) * KM_PER_DEG_LON) ** 2 + ((lat_2d - (-6.944)) * KM_PER_DEG_LAT) ** 2)
    uhi_bonus = 3.8 * np.exp(-0.5 * (d_core / 5.2) ** 2) + 2.8 * np.exp(-0.5 * (d_east / 5.8) ** 2)

    # Faktor pendinginan vegetasi perbukitan utara (meningkat di atas 850 mdpl)
    elev_factor = np.clip((elev_grid - 700.0) / 620.0, 0.0, 1.0)
    canopy_cooling = -4.2 * (elev_factor ** 1.15)
    # Gradien topografi lereng utara ekstra pada lintang > -6.84
    north_ridge_cool = -1.6 * np.clip((lat_2d - (-6.84)) / 0.06, 0.0, 1.0)

    lst_grid = np.clip(temp13_grid + 1.0 + uhi_bonus + canopy_cooling + north_ridge_cool, 21.0, 35.0)

    lst_vmin, lst_vmax = 21.0, 35.0
    lst_cmap = plt.get_cmap("RdYlBu_r")
    lst_norm = np.clip((lst_grid - lst_vmin) / (lst_vmax - lst_vmin), 0.0, 1.0)
    rgba_lst = lst_cmap(lst_norm)
    rgba_lst[:, :, 3] = 0.85 * basin_alpha_weight  # Alpha seragam 0.85 di dalam batas Cekungan Bandung
    _save_georeferenced_rgba_png(rgba_lst, img_dir / "raster_lst.png")

    # --- EKSPOR data/raster_meta.json ---
    def _cmap_hex(cmap_obj: Any, frac: float) -> str:
        return mcolors.to_hex(cmap_obj(frac)).upper()

    raster_meta = {
        "crs": "EPSG:4326",
        "grid_size": [GRID_N, GRID_N],
        "layers": {
            "idw": {
                "id": "idw",
                "label": f"Interpolasi Curah Hujan IDW ({ref_jam:02d}:00 WIB)",
                "url": "img/raster_idw.png",
                "bounds": RASTER_BOUNDS,
                "min": 0.0,
                "max": idw_vmax,
                "unit": "mm/jam",
                "metode": "Inverse Distance Weighting (p=2, jarak metrik cos(phi), grid 240x240)",
                "sumber": "Pipeline Python olah_data.py (10 titik Cekungan Bandung)",
                "waktu_referensi_wib": f"{tanggal_aktif}T{ref_jam:02d}:00:00+07:00",
                "opacity_default": 0.72,
                "legendStops": [
                    {"value": 0.3, "color": "#93C5FD", "label": "0.3"},
                    {"value": 3.5, "color": "#2563EB", "label": "3.5"},
                    {"value": 8.4, "color": "#5B21B6", "label": "8.4"},
                    {"value": 15.0, "color": "#991B1B", "label": "15.0"},
                ],
            },
            "lst": {
                "id": "lst",
                "label": "Estimasi LST Siang (Model Elevasi–UHI · Ref. GEE MOD11A2)",
                "url": "img/raster_lst.png",
                "bounds": RASTER_BOUNDS,
                "min": lst_vmin,
                "max": lst_vmax,
                "unit": "°C",
                "metode": "Model Estimasi Elevasi & Urban Heat Island dari Suhu Siang 13:00 WIB (skala & ROI mengacu GEE MODIS/061/MOD11A2)",
                "sumber": "Model Python olah_data.py · Referensi skrip GEE gee_lst_bandung.js",
                "waktu_referensi_wib": f"{tanggal_aktif}T13:00:00+07:00",
                "opacity_default": 0.65,
                "legendStops": [
                    {"value": 21.0, "color": _cmap_hex(lst_cmap, 0.00), "label": "21°C"},
                    {"value": 24.5, "color": _cmap_hex(lst_cmap, 0.25), "label": "24.5°C"},
                    {"value": 28.0, "color": _cmap_hex(lst_cmap, 0.50), "label": "28°C"},
                    {"value": 31.5, "color": _cmap_hex(lst_cmap, 0.75), "label": "31.5°C"},
                    {"value": 35.0, "color": _cmap_hex(lst_cmap, 1.00), "label": "35°C"},
                ],
            },
        },
    }
    (data_dir / "raster_meta.json").write_text(
        json.dumps(raster_meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    print(
        f"[RASTER PASS] IDW range [{idw_rain.min():.2f}, {idw_rain.max():.2f}] mm/jam | "
        f"LST range [{lst_grid.min():.1f}, {lst_grid.max():.1f}] °C | "
        f"Diekspor: img/raster_idw.png, img/raster_lst.png, data/raster_meta.json."
    )


# ============================================================================
# 5. 20 PLOT ANALITIK PUBLIKASI (10 WINDROSE + 10 BOXPLOT, 180 DPI)
# ============================================================================
def generate_windrose_plots(
    analitik_dir: pathlib.Path, df_lokasi: pd.DataFrame, df_cuaca: pd.DataFrame
) -> None:
    """Membuat 10 plot Windrose polar (8 arah mata angin, 4 kelas kecepatan, konvensi meteorologi)."""
    analitik_dir.mkdir(parents=True, exist_ok=True)
    dir_labels = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"]
    dir_angles_deg = np.arange(0, 360, 45)
    dir_angles_rad = np.deg2rad(dir_angles_deg)
    bar_width = np.deg2rad(34.0)

    speed_bins = [(0.0, 2.0), (2.0, 5.0), (5.0, 8.0), (8.0, 999.0)]
    speed_labels = ["0–2 m/s", "2–5 m/s", "5–8 m/s", ">8 m/s"]
    speed_colors = ["#94B8D4", "#38BDF8", "#0B6EC4", "#0D2235"]

    for _, loc in df_lokasi.iterrows():
        lid = str(loc["id_lokasi"])
        sub = df_cuaca[df_cuaca["id_lokasi"] == lid]

        dirs = sub["arah_angin_deg"].to_numpy(dtype=float)
        spds = sub["kec_angin_ms"].to_numpy(dtype=float)
        total = max(len(dirs), 1)

        # Pemetaan ke 8 sektor arah (U: [337.5..360) U [0..22.5), TL: [22.5..67.5), dst.)
        sector_idx = (((dirs + 22.5) % 360.0) // 45.0).astype(int)

        freq = np.zeros((len(speed_bins), 8), dtype=float)
        class_totals = np.zeros(len(speed_bins), dtype=float)
        for b_i, (lo, hi) in enumerate(speed_bins):
            for s_i in range(8):
                if b_i < len(speed_bins) - 1:
                    mask = (sector_idx == s_i) & (spds >= lo) & (spds < hi)
                else:
                    mask = (sector_idx == s_i) & (spds >= lo)
                freq[b_i, s_i] = (np.sum(mask) / total) * 100.0
            class_totals[b_i] = float(freq[b_i].sum())

        # Kanvas seragam 6.4 x 4.2 inci (1152 x 756 px pada 180 DPI), selaras 1:1 dengan Boxplot
        fig = plt.figure(figsize=(6.4, 4.2), dpi=180, facecolor="#FBFDFF")
        ax = fig.add_axes([0.04, 0.07, 0.48, 0.75], projection="polar", facecolor="#FBFDFF")
        ax.set_theta_zero_location("N")   # 0° Utara di atas
        ax.set_theta_direction(-1)        # Searah jarum jam (konvensi meteorologi)
        ax.set_thetagrids(dir_angles_deg, dir_labels, fontsize=9.2, fontweight="bold", color="#0D2235")
        ax.tick_params(axis="x", pad=5)

        bottom = np.zeros(8, dtype=float)
        for b_i in range(len(speed_bins)):
            ax.bar(
                dir_angles_rad,
                freq[b_i],
                width=bar_width,
                bottom=bottom,
                color=speed_colors[b_i],
                edgecolor="#FBFDFF",
                linewidth=0.65,
                label=speed_labels[b_i],
                zorder=3,
            )
            bottom += freq[b_i]

        max_r = max(24.0, math.ceil((float(bottom.max()) + 4.0) / 8.0) * 8.0)
        rticks = np.linspace(0, max_r, 5)[1:]
        ax.set_ylim(0, max_r)
        ax.set_yticks(rticks)
        ax.set_yticklabels([f"{t:.0f}%" for t in rticks], fontsize=7.8, color="#3C556E")
        # Letakkan label radial di celah antar-dua-sektor terendah + halo putih di atas layer bar
        gap_heights = [max(float(bottom[s]), float(bottom[(s + 1) % 8])) for s in range(8)]
        best_gap_idx = int(np.argmin(gap_heights))
        rlabel_deg = (best_gap_idx * 45.0 + 22.5) % 360.0
        ax.set_rlabel_position(rlabel_deg)
        for lbl in ax.get_yticklabels():
            lbl.set_zorder(10)
            lbl.set_bbox({"facecolor": "#FBFDFF", "edgecolor": "none", "alpha": 0.94, "pad": 1.1})

        ax.grid(True, color="#D6E8F6", linestyle="--", linewidth=0.8, zorder=1)
        ax.spines["polar"].set_color("#B9D7EE")
        ax.spines["polar"].set_linewidth(0.95)

        dom_idx = int(np.argmax(bottom))
        mean_spd = float(spds.mean())
        max_spd = float(spds.max())

        # Header analitik ringkas (tanpa duplikasi judul kartu HTML)
        fig.text(
            0.04,
            0.935,
            "Konvensi meteorologi: arah asal angin (0° = Utara) · Pengamatan 168 jam",
            fontsize=8.2,
            color="#3C556E",
        )

        # Panel Telemetri & Kelas Kecepatan di kolom kanan kanvas (menghilangkan ruang kosong)
        ax_info = fig.add_axes([0.62, 0.08, 0.34, 0.78])
        ax_info.set_axis_off()

        # Garis pemisah vertikal tipis bernuansa langit
        ax_info.plot([0.0, 0.0], [0.02, 0.96], color="#B9D7EE", linewidth=0.9, transform=ax_info.transAxes, clip_on=False)

        ax_info.text(0.08, 0.92, "Kelas Kecepatan", fontsize=8.4, fontweight="bold", color="#0D2235", transform=ax_info.transAxes)
        for b_i in range(len(speed_bins)):
            y_row = 0.80 - b_i * 0.115
            rect = plt.Rectangle(
                (0.08, y_row - 0.022),
                0.085,
                0.055,
                facecolor=speed_colors[b_i],
                edgecolor="#6A9AC0" if b_i == 0 else "none",
                linewidth=0.6,
                transform=ax_info.transAxes,
            )
            ax_info.add_patch(rect)
            ax_info.text(0.20, y_row, speed_labels[b_i], fontsize=8.3, color="#0D2235", va="center", transform=ax_info.transAxes)
            ax_info.text(0.96, y_row, f"{class_totals[b_i]:4.1f}%", fontsize=8.3, fontweight="bold", color="#3C556E", va="center", ha="right", transform=ax_info.transAxes)

        ax_info.plot([0.08, 0.96], [0.34, 0.34], color="#D6E8F6", linewidth=0.9, transform=ax_info.transAxes)
        ax_info.text(0.08, 0.25, "Statistik Angin 7 Hari", fontsize=8.2, fontweight="bold", color="#0D2235", transform=ax_info.transAxes)
        stats_rows = [
            ("Sektor Dominan", f"{dir_labels[dom_idx]} ({bottom[dom_idx]:.1f}%)"),
            ("Kecepatan Rerata", f"{mean_spd:.1f} m/s"),
            ("Puncak Hembusan", f"{max_spd:.1f} m/s"),
        ]
        for r_i, (k_txt, v_txt) in enumerate(stats_rows):
            y_st = 0.165 - r_i * 0.075
            ax_info.text(0.08, y_st, k_txt, fontsize=7.9, color="#3C556E", va="center", transform=ax_info.transAxes)
            ax_info.text(0.96, y_st, v_txt, fontsize=8.0, fontweight="bold", color="#0D2235", va="center", ha="right", transform=ax_info.transAxes)

        fig.savefig(str(analitik_dir / f"windrose_{lid}.png"), dpi=180, facecolor="#FBFDFF")
        plt.close(fig)


def generate_boxplot_plots(
    analitik_dir: pathlib.Path,
    df_lokasi: pd.DataFrame,
    df_cuaca: pd.DataFrame,
    strict_diurnal: bool = True,
) -> None:
    """Membuat 10 plot Boxplot suhu diurnal 7 hari per blok 3 jam (00-03 s.d. 21-24 WIB)."""
    analitik_dir.mkdir(parents=True, exist_ok=True)
    block_labels = [
        "00–03", "03–06", "06–09", "09–12",
        "12–15", "15–18", "18–21", "21–24",
    ]

    for _, loc in df_lokasi.iterrows():
        lid = str(loc["id_lokasi"])
        sub = df_cuaca[df_cuaca["id_lokasi"] == lid]

        groups = [
            sub[(sub["jam"] >= b * 3) & (sub["jam"] < (b + 1) * 3)]["suhu_c"].to_numpy(dtype=float)
            for b in range(8)
        ]

        # Verifikasi fisika diurnal: median siang (12-15 WIB) > median petang (18-21 WIB)
        med_12_15 = float(np.median(groups[4]))
        med_18_21 = float(np.median(groups[6]))
        if med_12_15 <= med_18_21:
            msg = (
                f"Fisika diurnal teramati datar/terbalik di {lid}: "
                f"median 12-15 ({med_12_15:.2f} C) <= median 18-21 ({med_18_21:.2f} C)"
            )
            if strict_diurnal:
                raise AssertionError(f"FISIKA DIURNAL GAGAL: {msg}")
            print(f"[WARN] {msg} (data riil berawan/hujan).")

        # Kanvas seragam 6.4 x 4.2 inci (1152 x 756 px pada 180 DPI), selaras 1:1 dengan Windrose
        fig = plt.figure(figsize=(6.4, 4.2), dpi=180, facecolor="#FBFDFF")
        ax = fig.add_axes([0.10, 0.14, 0.86, 0.73], facecolor="#FBFDFF")

        bp = ax.boxplot(
            groups,
            tick_labels=block_labels,
            patch_artist=True,
            widths=0.54,
            boxprops={"facecolor": "#DCEFFA", "edgecolor": "#0B6EC4", "linewidth": 1.25},
            medianprops={"color": "#DC2626", "linewidth": 2.2},
            whiskerprops={"color": "#3C556E", "linewidth": 1.05},
            capprops={"color": "#3C556E", "linewidth": 1.05},
            flierprops={
                "marker": "o",
                "markersize": 3.5,
                "markerfacecolor": "#FBFDFF",
                "markeredgecolor": "#3C556E",
                "markeredgewidth": 0.9,
            },
        )
        _ = bp

        # Hapus top & right spines sesuai standar Swiss Atmospheric Instrument
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)
        ax.spines["left"].set_color("#B9D7EE")
        ax.spines["bottom"].set_color("#B9D7EE")
        ax.set_axisbelow(True)
        ax.yaxis.grid(True, color="#D6E8F6", linestyle="--", linewidth=0.8)
        ax.xaxis.grid(False)

        t_min = float(sub["suhu_c"].min())
        t_max = float(sub["suhu_c"].max())
        t_mean = float(sub["suhu_c"].mean())
        ax.set_ylim(math.floor(t_min) - 1.0, math.ceil(t_max) + 1.2)

        ax.set_xlabel("Blok Waktu Diurnal (WIB)", fontsize=8.8, fontweight="medium", color="#3C556E", labelpad=6)
        ax.set_ylabel("Suhu Udara (°C)", fontsize=8.8, fontweight="medium", color="#3C556E", labelpad=6)
        ax.tick_params(axis="both", labelsize=8.4, colors="#3C556E")

        fig.text(
            0.10,
            0.93,
            f"Min {t_min:.1f} °C · Rerata {t_mean:.1f} °C · Maks {t_max:.1f} °C  |  Kotak = IQR (Q1–Q3) · Garis merah = median",
            fontsize=8.2,
            color="#3C556E",
        )

        fig.savefig(str(analitik_dir / f"boxplot_{lid}.png"), dpi=180, facecolor="#FBFDFF")
        plt.close(fig)


# ============================================================================
# ENTRY POINT UTAMA
# ============================================================================
def main() -> int:
    root_dir = pathlib.Path(__file__).resolve().parent.parent
    data_dir = root_dir / "data"
    img_dir = root_dir / "img"
    analitik_dir = img_dir / "analitik"
    db_path = data_dir / "meteoday.db"

    print("=== METEODAY FASE 2: PIPELINE PENGOLAHAN SPASIAL & ANALITIK ===")
    df_zona, df_lokasi, df_cuaca, df_aturan, df_laporan = load_and_qc_database(db_path)

    # 1. Poligon Voronoi halus & uji wajib Point-in-Polygon
    polygons = build_voronoi_zone_polygons(df_zona, df_lokasi)
    sync_polygons_and_verify_pip(db_path, polygons, df_lokasi)

    # 2. Ekspor 6 berkas JSON/GeoJSON
    tanggal_aktif, ref_jam, sumber_data, df_active, df_active_ref = export_vector_and_json_datasets(
        data_dir, df_zona, df_lokasi, df_cuaca, df_aturan, df_laporan, polygons
    )

    # 3. Dual Raster Overlay (IDW jam referensi + LST siang + raster_meta.json)
    generate_dual_rasters(
        img_dir, data_dir, df_lokasi, df_active, df_active_ref, tanggal_aktif, ref_jam
    )

    # 4. 20 Plot Analitik Matplotlib (10 Windrose + 10 Boxplot, 180 DPI)
    generate_windrose_plots(analitik_dir, df_lokasi, df_cuaca)
    generate_boxplot_plots(
        analitik_dir, df_lokasi, df_cuaca, strict_diurnal=(sumber_data != "openmeteo")
    )
    print(f"[PLOT PASS] Dihasilkan 10 Windrose + 10 Boxplot (180 DPI) di {analitik_dir}.")
    print("=== PIPELINE FASE 2 SELESAI 100% ===")
    return 0


if __name__ == "__main__":
    sys.exit(main())
