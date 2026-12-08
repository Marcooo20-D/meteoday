"""METEODAY — Backend Lokal Opsional Flask + SQLite 3NF.

Menyajikan aset statis meteoday/ dan endpoint: /api/health, /api/cuaca, /api/laporan.
ME3105 Sistem Informasi Meteorologi, FITB ITB (2026) — Kelompok 8.
Dosen Pengampu: Mamad Tamamadin, S.Si., M.Si., Ph.D. & Rachmy Fitriani, S.Si., M.Si.
"""

from __future__ import annotations

import datetime as dt
import pathlib
import sqlite3
from flask import Flask, jsonify, request, send_from_directory

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "meteoday.db"
SCHEMA_PATH = BASE_DIR / "data" / "schema.sql"
WIB_TZ = dt.timezone(dt.timedelta(hours=7))
VALID_KONDISI = ("Cerah", "Berawan", "Gerimis", "Hujan Lebat", "Angin Kencang", "Genangan")

app = Flask(__name__, static_folder=None)


@app.after_request
def attach_backend_header(response):
    response.headers["X-Meteoday-Backend"] = "flask-sqlite"
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, HEAD, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Expose-Headers"] = "X-Meteoday-Backend"
    return response


def get_db() -> sqlite3.Connection:
    if not DB_PATH.exists() and SCHEMA_PATH.exists():
        with sqlite3.connect(str(DB_PATH)) as init_conn:
            init_conn.execute("PRAGMA foreign_keys = ON;")
            init_conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@app.route("/")
def serve_index():
    return send_from_directory(str(BASE_DIR), "index.html")


@app.route("/<path:req_path>")
def serve_static(req_path: str):
    return send_from_directory(str(BASE_DIR), req_path)


@app.get("/api/health")
def api_health():
    with get_db() as conn:
        conn.execute("SELECT 1 FROM tb_lokasi LIMIT 1;").fetchone()
    return jsonify({"status": "ok", "db": "meteoday.db"})


@app.get("/api/cuaca")
def api_cuaca():
    with get_db() as conn:
        meta_row = conn.execute("SELECT MAX(tanggal) AS tgl, COUNT(*) AS total FROM tb_cuaca;").fetchone()
        now_wib = dt.datetime.now(WIB_TZ)
        tgl = meta_row["tgl"] if meta_row and meta_row["tgl"] else now_wib.date().isoformat()
        sql = (
            "SELECT c.id_obs, c.id_lokasi, c.tanggal, c.jam, c.waktu_wib, "
            "c.suhu_c, c.rh_pct, c.hujan_mm, c.kec_angin_ms, c.arah_angin_deg, c.indeks_uv "
            "FROM tb_cuaca c JOIN tb_lokasi l ON c.id_lokasi = l.id_lokasi WHERE c.tanggal = ?"
        )
        params: list[object] = [tgl]
        if request.args.get("jam") is not None:
            sql += " AND c.jam = ?"
            params.append(int(request.args["jam"]))
        if request.args.get("id_lokasi"):
            sql += " AND c.id_lokasi = ?"
            params.append(request.args["id_lokasi"].strip())
        rows = [dict(r) for r in conn.execute(sql + " ORDER BY c.id_lokasi ASC, c.jam ASC;", params).fetchall()]
    return jsonify({
        "meta": {
            "sumber_data": "SQLite Live", "tanggal_aktif": tgl, "jam_referensi_wib": now_wib.hour,
            "zona_waktu": "Asia/Jakarta (WIB, UTC+7)",
            "crs": "EPSG:4326", "jumlah_lokasi": 10, "jumlah_jam": 24,
            "jumlah_baris_db": int(meta_row["total"]) if meta_row else 0,
            "diperbarui_wib": now_wib.isoformat(timespec="seconds"),
        },
        "observasi": rows,
    })


@app.route("/api/laporan", methods=["GET", "POST", "OPTIONS"])
def api_laporan():
    if request.method == "OPTIONS":
        return ("", 204)
    with get_db() as conn:
        if request.method == "GET":
            rows = conn.execute(
                "SELECT id_laporan, id_lokasi, nama_pelapor, kondisi, catatan, waktu_lapor "
                "FROM tb_laporan_warga "
                "ORDER BY CASE WHEN id_laporan > 5 THEN 1 ELSE 0 END DESC, waktu_lapor DESC, id_laporan DESC;"
            ).fetchall()
            return jsonify([dict(r, sumber="seed" if int(r["id_laporan"]) <= 5 else "server") for r in rows])

        body = request.get_json(silent=True) or {}
        id_lokasi = str(body.get("id_lokasi", "")).strip()
        nama = " ".join(str(body.get("nama_pelapor", "")).split())
        kondisi = str(body.get("kondisi", "")).strip()
        catatan = " ".join(str(body.get("catatan", "")).split())

        if not conn.execute("SELECT 1 FROM tb_lokasi WHERE id_lokasi = ?;", (id_lokasi,)).fetchone():
            return jsonify({"error": "Lokasi pengamatan tidak valid."}), 400
        if not (2 <= len(nama) <= 60) or kondisi not in VALID_KONDISI or not (5 <= len(catatan) <= 180):
            return jsonify({"error": "Isian nama (2–60), kondisi, atau catatan (5–180) tidak valid."}), 400

        # Gunakan waktu WIB aktual (real-time) saat pelaporan dikirim, bukan jam slider cuaca
        now_wib = dt.datetime.now(WIB_TZ)
        waktu_wib = now_wib.isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO tb_laporan_warga (id_lokasi, nama_pelapor, kondisi, catatan, waktu_lapor) VALUES (?, ?, ?, ?, ?);",
            (id_lokasi, nama, kondisi, catatan, waktu_wib),
        )
        conn.commit()
        return jsonify({
            "id_laporan": cur.lastrowid, "id_lokasi": id_lokasi, "nama_pelapor": nama,
            "kondisi": kondisi, "catatan": catatan, "waktu_lapor": waktu_wib, "sumber": "server",
        }), 201


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
