#!/usr/bin/env python3
"""METEODAY — Pipeline Ingesti Data Meteorologi Cekungan Bandung (Fase 1).

Mengeksekusi data/schema.sql ke SQLite (data/meteoday.db) dan mengisi 1.680 baris
observasi cuaca per jam (10 lokasi x 7 hari x 24 jam) dalam dua mode:
  1. --source=openmeteo  : Ambil data riil 7 hari terakhir dari API Open-Meteo
                           (otomatis fallback ke calibrated bila offline/gagal).
  2. --source=calibrated : Generator fisis deterministik (seed=2026) berbasis
                           klimatologi diurnal & orografi Cekungan Bandung
                           (environmental lapse rate 0,65 C/100 m, angin
                           lembah-gunung, dan skenario kontras konveksi sore).

Turut mengekspor backup SQL ke data/seed_cuaca.sql serta metadata sumber data
ke data/ingest_meta.json untuk konsumsi tahap olah_data.py (Fase 2).

ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026) — Kelompok 8.
Dosen Pengampu: Mamad Tamamadin, S.Si., M.Si., Ph.D. & Rachmy Fitriani, S.Si., M.Si.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import pathlib
import random
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


# Konstanta Fisis & Referensi Cekungan Bandung
LAPSE_RATE_C_PER_M = 0.0065  # Gamma = 0,65 C / 100 m
ELEV_REF_M = 668             # Elevasi referensi dataran rendah (LOC10 Gedebage)
WIB_TZ = dt.timezone(dt.timedelta(hours=7))
NUM_DAYS = 7
HOURS_PER_DAY = 24
OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_HOURLY_VARS = (
    "temperature_2m,relative_humidity_2m,precipitation,"
    "wind_speed_10m,wind_direction_10m,uv_index"
)


def get_calibrated_start_date() -> dt.date:
    """Mengembalikan tanggal awal H-6 (WIB) agar rentang 7 hari selalu berakhir hari ini."""
    today_wib = dt.datetime.now(WIB_TZ).date()
    return today_wib - dt.timedelta(days=NUM_DAYS - 1)


# Profil orografi konveksi per stasiun Cekungan Bandung
# Faktor konveksi: Bandung Utara (lereng Tangkuban Parahu / Cimenyan) paling aktif
STATION_CONV_FACTOR: dict[str, float] = {
    "LOC05": 1.35,  # Lembang (1312 m)
    "LOC09": 1.22,  # Punclut (1120 m)
    "LOC04": 1.12,  # Dago Atas / Tahura (1050 m)
    "LOC07": 0.95,  # Ciumbuleuit (860 m)
    "LOC01": 0.62,  # ITB Ganesha (768 m)
    "LOC02": 0.50,  # Lapangan Gasibu (735 m)
    "LOC08": 0.48,  # ITB Jatinangor (775 m)
    "LOC03": 0.30,  # Alun-Alun Bandung (705 m)
    "LOC06": 0.24,  # Buah Batu (682 m)
    "LOC10": 0.20,  # Gedebage (668 m)
}

# Target kontras spasial Hari Aktif (Hari ke-7) jam 16:00 WIB:
# (curah hujan target mm/jam, kecepatan angin target m/s, arah angin deg)
ACTIVE_DAY_16_PROFILE: dict[str, tuple[float, float, int]] = {
    "LOC05": (14.2, 10.8, 18),   # Lembang: hujan lebat + angin kencang (Buffer 2 km)
    "LOC09": (11.8, 9.6, 26),    # Punclut: hujan lebat + angin kencang (Buffer 2 km)
    "LOC04": (9.4, 8.7, 34),     # Dago Atas / Tahura: hujan sedang-lebat + angin kencang
    "LOC07": (6.8, 7.4, 14),     # Ciumbuleuit: hujan sedang-lebat + angin kencang
    "LOC01": (3.4, 5.2, 42),     # ITB Ganesha: hujan ringan
    "LOC02": (2.2, 4.4, 54),     # Lapangan Gasibu: hujan ringan
    "LOC08": (1.6, 4.6, 128),    # ITB Jatinangor: gerimis / hujan ringan
    "LOC03": (0.3, 3.1, 176),    # Alun-Alun Bandung: gerimis tipis (<0.4 mm)
    "LOC06": (0.0, 2.6, 192),    # Buah Batu: berawan kering
    "LOC10": (0.0, 2.4, 168),    # Gedebage: berawan kering
}


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def load_locations(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """Membaca daftar tepat 10 titik lokasi dari tb_lokasi (Single Source of Truth)."""
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT id_lokasi, id_zona, nama_lokasi, kategori, lat_dd, lon_dd, elevasi_m
        FROM tb_lokasi
        ORDER BY id_lokasi ASC
        """
    ).fetchall()
    return [dict(r) for r in rows]


def init_database(db_path: pathlib.Path, schema_path: pathlib.Path) -> sqlite3.Connection:
    """Membangun ulang SQLite DB dari schema.sql sambil mempertahankan laporan warga (id_laporan > 5)."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    preserved_user_reports: list[tuple[Any, ...]] = []
    if db_path.exists():
        try:
            with sqlite3.connect(str(db_path)) as old_conn:
                rows = old_conn.execute(
                    """
                    SELECT id_laporan, id_lokasi, nama_pelapor, kondisi, catatan, waktu_lapor
                    FROM tb_laporan_warga
                    WHERE id_laporan > 5
                    ORDER BY id_laporan ASC
                    """
                ).fetchall()
                preserved_user_reports = [tuple(r) for r in rows]
        except sqlite3.Error:
            preserved_user_reports = []
        try:
            db_path.unlink()
        except PermissionError:
            # Pada Windows, berkas SQLite yang sedang dibuka viewer tetap dapat dibangun ulang in-place
            pass

    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys = ON;")
    schema_sql = schema_path.read_text(encoding="utf-8")
    conn.executescript(schema_sql)
    conn.execute("PRAGMA foreign_keys = ON;")
    if preserved_user_reports:
        conn.executemany(
            """
            INSERT INTO tb_laporan_warga (
                id_laporan, id_lokasi, nama_pelapor, kondisi, catatan, waktu_lapor
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            preserved_user_reports,
        )
    conn.commit()
    return conn


def build_openmeteo_url(locations: list[dict[str, Any]]) -> str:
    """Membentuk URL batch Open-Meteo untuk seluruh 10 koordinat & elevasi stasiun Cekungan Bandung."""
    lats = ",".join(f"{loc['lat_dd']:.6f}" for loc in locations)
    lons = ",".join(f"{loc['lon_dd']:.6f}" for loc in locations)
    elevs = ",".join(str(int(loc["elevasi_m"])) for loc in locations)
    params = urllib.parse.urlencode(
        {
            "latitude": lats,
            "longitude": lons,
            "elevation": elevs,
            "hourly": OPEN_METEO_HOURLY_VARS,
            "wind_speed_unit": "ms",
            "timezone": "Asia/Jakarta",
            "past_days": NUM_DAYS - 1,
            "forecast_days": 1,
        }
    )
    return f"{OPEN_METEO_ENDPOINT}?{params}"


def _clean_series(values: list[Any], default_val: float) -> list[float]:
    """Mengisi nilai kosong (None) secara aman dengan forward/backward fill."""
    cleaned: list[float] = []
    last_valid: float | None = None
    for v in values:
        if v is not None and not (isinstance(v, float) and math.isnan(v)):
            last_valid = float(v)
            cleaned.append(last_valid)
        else:
            cleaned.append(last_valid if last_valid is not None else default_val)
    if cleaned and all(v is None for v in values):
        return [default_val] * len(values)
    return cleaned


def fetch_openmeteo_observations(
    locations: list[dict[str, Any]], timeout_sec: int = 20
) -> list[tuple[Any, ...]]:
    """Mengambil data cuaca per jam riil 7 hari terakhir (1.680 baris) dari Open-Meteo."""
    url = build_openmeteo_url(locations)
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "METEODAY-ME3105-ITB/1.0 (+FITB-ITB-2026)"},
    )
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Open-Meteo mengembalikan HTTP {resp.status}")
        payload = json.loads(resp.read().decode("utf-8"))

    # Batch multi-koordinat mengembalikan list; single koordinat mengembalikan dict
    station_payloads = payload if isinstance(payload, list) else [payload]
    if len(station_payloads) != len(locations):
        raise ValueError(
            f"Jumlah stasiun Open-Meteo ({len(station_payloads)}) "
            f"tidak cocok dengan tb_lokasi ({len(locations)})."
        )

    expected_hours = NUM_DAYS * HOURS_PER_DAY
    records: list[tuple[Any, ...]] = []

    for loc, st_data in zip(locations, station_payloads):
        hourly = st_data.get("hourly", {})
        times = hourly.get("time", [])
        if len(times) < expected_hours:
            raise ValueError(
                f"Deret waktu Open-Meteo untuk {loc['id_lokasi']} kurang dari "
                f"{expected_hours} jam ({len(times)} jam)."
            )

        # Ambil tepat 168 jam terakhir (7 hari kalender x 24 jam)
        start_idx = len(times) - expected_hours
        t_slice = times[start_idx:]
        temp_s = _clean_series(hourly.get("temperature_2m", [])[start_idx:], 24.0)
        rh_s = _clean_series(hourly.get("relative_humidity_2m", [])[start_idx:], 75.0)
        rain_s = _clean_series(hourly.get("precipitation", [])[start_idx:], 0.0)
        wspd_s = _clean_series(hourly.get("wind_speed_10m", [])[start_idx:], 2.5)
        wdir_s = _clean_series(hourly.get("wind_direction_10m", [])[start_idx:], 45.0)
        uv_s = _clean_series(hourly.get("uv_index", [])[start_idx:], 0.0)

        for i, iso_str in enumerate(t_slice):
            # Format Open-Meteo: "YYYY-MM-DDTHH:MM" (timezone=Asia/Jakarta)
            tanggal, jam_str = iso_str.split("T")
            jam = int(jam_str.split(":")[0])
            waktu_wib = f"{tanggal}T{jam:02d}:00:00+07:00"

            suhu_c = round(clamp(temp_s[i], 5.0, 45.0), 1)
            rh_pct = round(clamp(rh_s[i], 10.0, 100.0), 1)
            hujan_mm = round(max(0.0, rain_s[i]), 2)
            kec_angin_ms = round(max(0.0, wspd_s[i]), 2)
            arah_angin_deg = int(round(wdir_s[i])) % 360
            indeks_uv = round(max(0.0, uv_s[i]), 1)

            records.append(
                (
                    loc["id_lokasi"],
                    tanggal,
                    jam,
                    waktu_wib,
                    suhu_c,
                    rh_pct,
                    hujan_mm,
                    kec_angin_ms,
                    arah_angin_deg,
                    indeks_uv,
                )
            )

    return records


def generate_calibrated_observations(
    locations: list[dict[str, Any]], seed: int = 2026
) -> list[tuple[Any, ...]]:
    """Generator fisis deterministik 7 hari x 24 jam (= 1.680 baris) Cekungan Bandung.

    Prinsip fisis yang dikalibrasi:
      1. Environmental lapse rate Gamma = 0,65 C / 100 m terhadap elevasi referensi
         668 m (Gedebage), menjaga Lembang (1312 m) konsisten ~4,2 C lebih dingin.
      2. Siklus diurnal suhu asimetris fisis (T_min 05:00-06:00 WIB, T_max 13:00-14:00 WIB,
         pendinginan sore-malam melandai mulus + cold pool proporsional sqrt(hujan) dengan
         peluruhan memori sehingga nol lonjakan balik pada 17:00-20:00 WIB).
      3. Sirkulasi angin gunung-lembah Cekungan Bandung dengan dispersi von Mises alami
         dan variasi sinoptik harian agar seluruh 8 sektor kompas terisi proporsional.
      4. Variasi hujan 7 hari (hari kering/gerimis, konveksi sore puncak 14:00-17:00 WIB,
         hujan malam ringan) dengan kontras demo Hari ke-7 jam 07:00 & 16:00 WIB terjaga.
    """
    rng = random.Random(seed)
    records: list[tuple[Any, ...]] = []

    # Variasi sinoptik harian 7 hari (suhu, amplitudo diurnal, konveksi hujan, puncak hujan, shift angin)
    daily_temp_bias = [-0.8, -0.4, 0.7, 0.2, -0.6, 0.5, 0.0]
    daily_amp_scale = [0.96, 0.92, 1.07, 1.01, 0.94, 1.05, 1.00]
    # 7 hari: 2 hari kering/gerimis ringan (day 2 & 5), 3 hari konvektif sore bergeser, 1 hari hujan malam
    daily_conv_intensity = [0.88, 1.18, 0.22, 0.96, 1.08, 0.34, 1.00]
    daily_rain_peak_hour = [15.5, 16.2, 16.0, 14.2, 16.8, 15.0, 16.0]
    daily_night_rain = [False, True, False, False, True, False, False]
    daily_wind_shift = [0.0, -18.0, 58.0, 12.0, -25.0, -68.0, 0.0]

    def diurnal_temp_factor(hour_val: float) -> float:
        """Kurva diurnal asimetris fisis: min di 05:00 WIB (0.0), max di 13:30 WIB (1.0)."""
        if 5.0 <= hour_val <= 13.5:
            # Pemanasan radiasi surya mulus dari 05:00 menuju puncak 13:00-14:00 WIB
            return 0.5 * (1.0 - math.cos(math.pi * (hour_val - 5.0) / 8.5))
        # Pendinginan sore -> matahari terbenam -> malam hari (melandai eksponensial mulus)
        u = (hour_val - 13.5) % 24.0  # 0.0 .. 15.5 jam
        cos_term = math.cos(0.5 * math.pi * (u / 15.5))
        return (cos_term * cos_term) * math.exp(-0.145 * u)

    # Memori cold pool evaporatif per stasiun (mencegah lonjakan balik suhu jam 17:00-20:00)
    cold_pool_by_loc: dict[str, float] = {loc["id_lokasi"]: 0.0 for loc in locations}
    start_date = get_calibrated_start_date()

    for day_idx in range(NUM_DAYS):
        cur_date = start_date + dt.timedelta(days=day_idx)
        tanggal_str = cur_date.isoformat()
        is_active_day = day_idx == (NUM_DAYS - 1)
        day_bias = daily_temp_bias[day_idx]
        amp_scale = daily_amp_scale[day_idx]
        conv_day = daily_conv_intensity[day_idx]
        peak_hr = daily_rain_peak_hour[day_idx]
        has_night_rain = daily_night_rain[day_idx]
        wind_shift = daily_wind_shift[day_idx]

        # Peluruhan memori cold pool tiap pergantian dini hari
        if day_idx > 0:
            for lid in cold_pool_by_loc:
                cold_pool_by_loc[lid] *= 0.25

        for jam in range(HOURS_PER_DAY):
            waktu_wib = f"{tanggal_str}T{jam:02d}:00:00+07:00"

            # Suhu dasar fisis pada elevasi referensi 668 m (Gedebage):
            # T_min ~21.1 C (05:00 WIB), T_max ~29.9 C (13:00 WIB), 16:00 WIB ~26.9 C (mulus tanpa V-dip)
            f_diurnal = diurnal_temp_factor(float(jam))
            t_base_668 = 21.1 + (8.9 * amp_scale) * f_diurnal + day_bias

            # Faktor amplop konveksi sore (puncak bergeser antar-hari 14:00-17:00 WIB)
            conv_env = math.exp(-0.5 * ((jam - peak_hr) / 1.50) ** 2)

            for loc in locations:
                loc_id = loc["id_lokasi"]
                elev_m = int(loc["elevasi_m"])
                conv_fac = STATION_CONV_FACTOR[loc_id]

                # 1. CURAH HUJAN (mm/jam)
                if is_active_day:
                    if 5 <= jam <= 12:
                        # Pagi hingga menjelang siang kering/cerah di seluruh Cekungan Bandung
                        hujan_mm = 0.0
                    elif jam == 16:
                        hujan_mm = ACTIVE_DAY_16_PROFILE[loc_id][0]
                    elif 13 <= jam <= 20:
                        target_16 = ACTIVE_DAY_16_PROFILE[loc_id][0]
                        if target_16 <= 0.05:
                            # Zona selatan kering pada sore hari (kontras spasial bersih)
                            hujan_mm = 0.0
                        else:
                            # Ramp-up 14-15 WIB & peluruhan 17-19 WIB mulus di sekitar jam 16
                            shape = math.exp(-0.5 * ((jam - 16.0) / 1.35) ** 2)
                            raw_rain = target_16 * shape * rng.uniform(0.92, 1.05)
                            hujan_mm = round(raw_rain, 1) if raw_rain >= 0.3 else 0.0
                    else:
                        # Dini hari / larut malam kering dengan peluang gerimis tipis di Lembang
                        hujan_mm = 0.3 if (jam in (1, 2) and loc_id == "LOC05") else 0.0
                else:
                    # Hari 1-6: variasi sinoptik harian (kering, konveksi sore bergeser, hujan malam ringan)
                    if 12 <= jam <= 20:
                        base_rain = 10.8 * conv_day * conv_fac * conv_env
                        stoch = rng.uniform(0.72, 1.25)
                        cand = base_rain * stoch - 0.95
                        hujan_mm = round(cand, 1) if cand >= 0.3 else 0.0
                    elif has_night_rain and (20 <= jam <= 23 or 0 <= jam <= 2):
                        night_env = math.exp(-0.5 * (((jam if jam >= 20 else jam + 24) - 21.5) / 1.8) ** 2)
                        cand_n = 2.4 * conv_fac * night_env * rng.uniform(0.65, 1.25) - 0.35
                        hujan_mm = round(cand_n, 1) if cand_n >= 0.3 else 0.0
                    else:
                        hujan_mm = 0.0

                hujan_mm = round(max(0.0, hujan_mm), 1)

                # 2. SUHU UDARA (C) — Environmental Lapse Rate 0,65 C / 100 m + Cold Pool Fisis
                # Cold pool evaporatif proporsional sqrt(hujan) dengan peluruhan memori lembut ke malam
                # sehingga stasiun kering melandai mulus dan stasiun hujan tidak pernah melonjak balik di 17:00
                lapse_corr = -LAPSE_RATE_C_PER_M * (elev_m - ELEV_REF_M)
                instant_cp = 0.52 * math.sqrt(hujan_mm) if hujan_mm > 0.0 else 0.0
                prev_cp = cold_pool_by_loc[loc_id]
                cur_cp = max(instant_cp, prev_cp * 0.68)
                if cur_cp < 0.05:
                    cur_cp = 0.0
                cold_pool_by_loc[loc_id] = cur_cp

                micro_noise = rng.uniform(-0.02, 0.02) if is_active_day else rng.uniform(-0.18, 0.18)
                suhu_c = round(clamp(t_base_668 + lapse_corr - cur_cp + micro_noise, 5.0, 45.0), 1)

                # 3. KELEMBAPAN RELATIF (%) — Berbanding terbalik suhu siang, 85-96% saat hujan/dini hari
                # Siang kering (10-15 WIB) turun ke 59-68% agar jendela jemur siang realistis (<70%)
                # Pagi 07:00 WIB sejuk ~79-83% (<85% ideal olahraga), dini hari 01-05 WIB lembap 87-92%
                rh_diurnal = 84.5 - 2.80 * (t_base_668 - 21.1)
                elev_rh_bonus = 0.0024 * (elev_m - ELEV_REF_M)
                if hujan_mm >= 5.0:
                    rh_target = rng.uniform(90.5, 95.8)
                elif hujan_mm >= 1.0:
                    rh_target = max(rh_diurnal + 14.0, rng.uniform(85.5, 91.2))
                elif hujan_mm > 0.0:
                    rh_target = max(rh_diurnal + 8.0, rng.uniform(79.5, 85.0))
                else:
                    rh_target = rh_diurnal + elev_rh_bonus + 2.2 * cur_cp + rng.uniform(-1.3, 1.3)
                    if 1 <= jam <= 5:
                        rh_target = max(rh_target + 3.2, rng.uniform(86.5, 92.0))
                rh_pct = round(clamp(rh_target, 10.0, 99.0), 1)

                # 4. ANGIN (m/s & arah asal deg 0-359) — Gunung-Lembah + Dispersi von Mises 8 Sektor
                if is_active_day and jam == 16:
                    kec_angin_ms = ACTIVE_DAY_16_PROFILE[loc_id][1]
                    arah_angin_deg = ACTIVE_DAY_16_PROFILE[loc_id][2]
                else:
                    # Regim angin Cekungan Bandung + pergeseran sinoptik harian + sebaran von Mises
                    if 20 <= jam or jam <= 6:
                        # Katabatik gunung dari sektor Utara/Timur Laut (dominan)
                        mu_deg = (34.0 if loc_id != "LOC08" else 68.0) + wind_shift * 0.65
                        kappa = 1.95
                        base_spd = 1.55 + 0.0012 * (elev_m - ELEV_REF_M) + rng.uniform(-0.45, 0.85)
                    elif 9 <= jam <= 16:
                        # Anabatik lembah dari Selatan/Tenggara/Barat Daya
                        mu_deg = (182.0 if loc_id != "LOC08" else 148.0) + wind_shift * 0.75
                        kappa = 1.65
                        base_spd = 2.9 + 1.0 * math.sin(math.pi * (jam - 8.0) / 9.0) + rng.uniform(-0.55, 0.90)
                    else:
                        # Jam transisi pagi (07-08) & senja (17-19): angin belok lebih menyebar (8 sektor)
                        mu_deg = (108.0 if jam in (7, 8) else 285.0) + wind_shift
                        kappa = 0.85
                        base_spd = 1.85 + rng.uniform(-0.45, 0.75)

                    # Penguatan angin & outflow konvektif saat hujan sedang-lebat
                    if hujan_mm >= 6.0:
                        base_spd = max(base_spd, 6.2 + 0.30 * hujan_mm + rng.uniform(-0.5, 0.7))
                        mu_deg = 28.0
                        kappa = 3.2
                    elif hujan_mm >= 1.5:
                        base_spd = max(base_spd, 3.8 + 0.35 * hujan_mm + rng.uniform(-0.4, 0.5))
                        mu_deg = 48.0
                        kappa = 2.4

                    if is_active_day and jam == 7:
                        base_spd = rng.uniform(1.4, 2.6)

                    kec_angin_ms = round(clamp(base_spd, 0.3, 14.5), 1)
                    sampled_rad = rng.vonmisesvariate(math.radians(mu_deg % 360.0), kappa)
                    arah_angin_deg = int(round(math.degrees(sampled_rad))) % 360

                # 5. INDEKS UV — Kurva surya ekuatorial (Bandung ~6,9 LS), teredam awan/hujan
                if 6 <= jam <= 17:
                    solar_elev = math.sin(math.pi * (jam - 6.0) / 12.0)
                    clear_uv = 10.6 * (solar_elev ** 1.35) * (1.0 + 0.00008 * (elev_m - ELEV_REF_M))
                    if hujan_mm > 0.0:
                        cloud_atten = 0.50 * math.exp(-0.18 * hujan_mm)
                    elif is_active_day and jam == 16:
                        cloud_atten = 0.58  # Berawan tebal di Bandung Selatan
                    else:
                        cloud_atten = 1.0
                    indeks_uv = round(max(0.0, clear_uv * cloud_atten), 1)
                else:
                    indeks_uv = 0.0

                records.append(
                    (
                        loc_id,
                        tanggal_str,
                        jam,
                        waktu_wib,
                        suhu_c,
                        rh_pct,
                        hujan_mm,
                        kec_angin_ms,
                        arah_angin_deg,
                        indeks_uv,
                    )
                )

    return records


def insert_observations(conn: sqlite3.Connection, records: list[tuple[Any, ...]]) -> None:
    """Menyisipkan 1.680 baris observasi cuaca ke tb_cuaca dalam satu transaksi."""
    with conn:
        conn.executemany(
            """
            INSERT INTO tb_cuaca (
                id_lokasi, tanggal, jam, waktu_wib,
                suhu_c, rh_pct, hujan_mm, kec_angin_ms, arah_angin_deg, indeks_uv
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            records,
        )


def export_seed_sql(
    seed_sql_path: pathlib.Path,
    records: list[tuple[Any, ...]],
    source_used: str,
    tanggal_aktif: str,
) -> None:
    """Menyimpan backup SQL lengkap untuk tb_cuaca ke data/seed_cuaca.sql."""
    seed_sql_path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "-- ============================================================================",
        "-- METEODAY — Backup Data Observasi Cuaca (tb_cuaca)",
        f"-- Sumber Data   : {source_used}",
        f"-- Tanggal Aktif : {tanggal_aktif}",
        f"-- Jumlah Baris  : {len(records)}",
        "-- Dihasilkan otomatis oleh python_pipeline/ingest_data.py",
        "-- ============================================================================",
        "PRAGMA foreign_keys = ON;",
        "BEGIN TRANSACTION;",
        "DELETE FROM tb_cuaca;",
    ]
    for r in records:
        id_loc, tgl, jam, wib, suhu, rh, hujan, angin, arah, uv = r
        lines.append(
            "INSERT INTO tb_cuaca "
            "(id_lokasi, tanggal, jam, waktu_wib, suhu_c, rh_pct, hujan_mm, kec_angin_ms, arah_angin_deg, indeks_uv) "
            f"VALUES ('{id_loc}', '{tgl}', {jam}, '{wib}', {suhu}, {rh}, {hujan}, {angin}, {arah}, {uv});"
        )
    lines.append("COMMIT;")
    seed_sql_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def sync_seed_report_timestamps(
    conn: sqlite3.Connection, tanggal_aktif: str, source_used: str
) -> None:
    """Menyelaraskan tanggal & jam 5 laporan awal warga terhadap hari aktif dataset."""
    now_wib = dt.datetime.now(WIB_TZ)
    if source_used == "openmeteo":
        # Urutkan mundur 5-30 menit dari jam WIB saat ini (tetap di dalam tanggal_aktif)
        day_start = dt.datetime.fromisoformat(f"{tanggal_aktif}T00:00:00+07:00")
        anchor = now_wib if now_wib.date().isoformat() == tanggal_aktif else dt.datetime.fromisoformat(
            f"{tanggal_aktif}T{now_wib.strftime('%H:%M')}:00+07:00"
        )
        offsets_by_id = {
            3: 5,   # Raka P. (Dago Atas / Tahura)
            2: 8,   # Siti Nurhaliza (Lembang)
            5: 15,  # Dedi K. (Gedebage)
            1: 20,  # Nabila R. (ITB Ganesha)
            4: 30,  # Arif Rahman (Lapangan Gasibu)
        }
        updates = []
        for rep_id, mins in offsets_by_id.items():
            ts = max(day_start, anchor - dt.timedelta(minutes=mins))
            updates.append((ts.replace(second=0, microsecond=0).isoformat(), rep_id))
    else:
        times_by_id = {
            3: "15:55:00",
            2: "15:52:00",
            5: "15:45:00",
            1: "15:40:00",
            4: "15:30:00",
        }
        updates = [(f"{tanggal_aktif}T{t}+07:00", rep_id) for rep_id, t in times_by_id.items()]

    with conn:
        conn.executemany(
            "UPDATE tb_laporan_warga SET waktu_lapor = ? WHERE id_laporan = ?;",
            updates,
        )


def export_ingest_metadata(
    meta_path: pathlib.Path,
    source_used: str,
    requested_source: str,
    records: list[tuple[Any, ...]],
) -> dict[str, Any]:
    """Mengekspor metadata ingesti (sumber_data, tanggal_aktif, jam_referensi_wib, jumlah_baris)."""
    dates = sorted({r[1] for r in records})
    now_wib = dt.datetime.now(WIB_TZ)
    jam_ref = now_wib.hour if source_used == "openmeteo" else 16
    meta = {
        "sumber_data": source_used,
        "mode_diminta": requested_source,
        "tanggal_awal": dates[0] if dates else None,
        "tanggal_aktif": dates[-1] if dates else None,
        "jam_referensi_wib": jam_ref,
        "jumlah_hari": len(dates),
        "jumlah_lokasi": len({r[0] for r in records}),
        "jumlah_baris": len(records),
        "diperbarui_wib": now_wib.isoformat(timespec="seconds"),
    }
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return meta


def parse_args() -> argparse.Namespace:
    root_dir = pathlib.Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="METEODAY Fase 1 — Ingesti Basis Data Relasional 3NF & Data Cuaca Cekungan Bandung"
    )
    parser.add_argument(
        "--source",
        choices=("calibrated", "openmeteo"),
        default="calibrated",
        help="Sumber data cuaca: 'calibrated' (default, deterministik seed=2026) atau 'openmeteo' (API riil 7 hari dengan fallback otomatis).",
    )
    parser.add_argument(
        "--db",
        type=pathlib.Path,
        default=root_dir / "data" / "meteoday.db",
        help="Path berkas SQLite keluaran (default: meteoday/data/meteoday.db).",
    )
    parser.add_argument(
        "--schema",
        type=pathlib.Path,
        default=root_dir / "data" / "schema.sql",
        help="Path skema DDL/DML 3NF (default: meteoday/data/schema.sql).",
    )
    parser.add_argument(
        "--seed-sql",
        type=pathlib.Path,
        default=root_dir / "data" / "seed_cuaca.sql",
        help="Path backup SQL tb_cuaca (default: meteoday/data/seed_cuaca.sql).",
    )
    parser.add_argument(
        "--meta-out",
        type=pathlib.Path,
        default=root_dir / "data" / "ingest_meta.json",
        help="Path keluaran metadata ingesti JSON (default: meteoday/data/ingest_meta.json).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=2026,
        help="Seed deterministik untuk mode calibrated (default: 2026).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    conn = init_database(args.db, args.schema)
    try:
        locations = load_locations(conn)
        if len(locations) != 10:
            raise RuntimeError(f"Expected 10 lokasi di tb_lokasi, ditemukan {len(locations)}.")

        source_used = args.source
        if args.source == "openmeteo":
            print("[INFO] Mengambil data per jam 7 hari terakhir dari API Open-Meteo (10 lokasi)...")
            try:
                records = fetch_openmeteo_observations(locations)
                source_used = "openmeteo"
                print(f"[OK] Berhasil mengambil {len(records)} baris riil dari Open-Meteo.")
            except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError, OSError) as exc:
                print(
                    f"[WARN] Gagal mengambil Open-Meteo ({exc}). "
                    "Beralih otomatis ke generator fisis --source=calibrated (seed=2026)."
                )
                records = generate_calibrated_observations(locations, seed=args.seed)
                source_used = "calibrated (fallback dari openmeteo)"
        else:
            records = generate_calibrated_observations(locations, seed=args.seed)
            source_used = "calibrated"

        insert_observations(conn, records)

        # Verifikasi integritas relasional langsung setelah insert
        fk_errors = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if fk_errors:
            raise RuntimeError(f"PRAGMA foreign_key_check gagal: {fk_errors}")

        meta = export_ingest_metadata(args.meta_out, source_used, args.source, records)
        if meta["tanggal_aktif"]:
            sync_seed_report_timestamps(conn, meta["tanggal_aktif"], source_used)
        export_seed_sql(args.seed_sql, records, source_used, meta["tanggal_aktif"])

        print("=== RINGKASAN INGESTI METEODAY ===")
        print(f"Database       : {args.db}")
        print(f"Sumber Data    : {meta['sumber_data']}")
        print(f"Rentang Tanggal: {meta['tanggal_awal']} s.d. {meta['tanggal_aktif']} ({meta['jumlah_hari']} hari)")
        print(f"Jumlah Baris   : {meta['jumlah_baris']} observasi ({meta['jumlah_lokasi']} lokasi x 7 hari x 24 jam)")
        print(f"Backup SQL     : {args.seed_sql}")
        print(f"Metadata JSON  : {args.meta_out}")
        print(f"FK Check       : PASS (0 error)")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
