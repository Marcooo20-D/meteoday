/**
 * METEODAY — Orkestrator Utama Aplikasi & State UI (window.MeteoApp)
 * ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026) — Kelompok 8
 *
 * Fitur Utama:
 *   - Auto-Detecting Data Adapter: uji GET /api/health (AbortController timeout 700 ms)
 *       * 200 OK -> mode 'flask' ("SQLite Live"), baca/tulis via /api/cuaca & /api/laporan
 *       * Gagal  -> mode 'static' ("Mode Statis JSON"), Promise.all JSON/GeoJSON + localStorage ('meteoday_laporan_v3')
 *       * file:// -> banner non-intrusif instruksi "python3 -m http.server 8080"
 *   - State Terpusat & Sinkronisasi Penuh: peta Leaflet, 3 grafik Chart.js, tabel 10 lokasi,
 *     panel analis (Windrose/Boxplot/Heatmap 7x24), scrubber waktu + ArrowLeft/ArrowRight,
 *     ukur rute 2-klik, dan form laporan warga anti-XSS (createElement/textContent).
 *
 * Kontrak antarmuka publik: .agent/rules/02-contracts.md
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'meteoday_laporan_v3';
  const WINDOW_NAME_PREFIX = '__METEODAY_REPORTS_V3__:';
  const HEALTH_TIMEOUT_MS = 700;
  const AUTO_REFRESH_MS = 10 * 60 * 1000; // Refresh otomatis berkala tiap 10 menit
  const VISIBILITY_REFRESH_MS = 5 * 60 * 1000;

  let _userPickedHour = false;
  let _userAdjustedOpacity = false;
  let _showAllReports = false;
  let _storageTier = 'local';
  let _lastRefreshEpoch = 0;
  let _autoRefreshTimer = null;
  let _isRefreshing = false;

  const _state = {
    lokasiTerpilih: 'LOC01',
    jamAktif: 16,
    aktivitasAktif: 'olahraga',
    hanyaAman: false,
    modeAnalis: false,
    jenisRaster: 'idw',
    rasterOpacity: 0.72,
    modeUkurJarak: false,
    heatmapScope: 'lokasi_aktif',
    tableSort: 'skor_desc',
    backendMode: 'static',
  };

  const _data = {
    lokasi: [],
    lokasiById: {},
    cuacaMeta: {},
    observasi: [],
    obsByLokasi: {},
    aturan: null,
    zonaGeoJson: null,
    rasterMeta: null,
    heatmap: null,
    laporanSeed: [],
    laporanSemua: [],
  };

  let _coordOverrideFromMap = false;

  // ---------------------------------------------------------------------------
  // Utilitas DOM Aman (0 innerHTML)
  // ---------------------------------------------------------------------------
  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, text) {
    const el = byId(id);
    if (el) el.textContent = String(text);
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function formatJamLabel(jam) {
    const hh = String(jam).padStart(2, '0');
    let periode = 'Malam';
    if (jam <= 4) periode = 'Dini Hari';
    else if (jam <= 10) periode = 'Pagi';
    else if (jam <= 14) periode = 'Siang';
    else if (jam <= 17) periode = 'Sore';
    return `${hh}:00 WIB · ${periode}`;
  }

  function formatTanggalRingkas(isoDate) {
    if (!isoDate) return '';
    const bln = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const parts = String(isoDate).split('-');
    if (parts.length !== 3) return isoDate;
    const mIdx = Number(parts[1]) - 1;
    return `${Number(parts[2])} ${bln[mIdx] || parts[1]} ${parts[0]}`;
  }

  function getCurrentWibParts(dateObj) {
    const src = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
    const wib = new Date(src.getTime() + 7 * 3600 * 1000);
    const yyyy = wib.getUTCFullYear();
    const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(wib.getUTCDate()).padStart(2, '0');
    return {
      tanggal: `${yyyy}-${mm}-${dd}`,
      jam: wib.getUTCHours(),
      menit: wib.getUTCMinutes(),
      detik: wib.getUTCSeconds(),
    };
  }

  function buildRealtimeWibTimestamp(dateObj) {
    const parts = getCurrentWibParts(dateObj);
    const hh = String(parts.jam).padStart(2, '0');
    const mm = String(parts.menit).padStart(2, '0');
    const ss = String(parts.detik).padStart(2, '0');
    return `${parts.tanggal}T${hh}:${mm}:${ss}+07:00`;
  }

  function normalizeReportTimestamp(isoStr) {
    if (!isoStr) return buildRealtimeWibTimestamp(new Date());
    const raw = String(isoStr).trim();
    if (raw.endsWith('Z')) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        return buildRealtimeWibTimestamp(parsed);
      }
    }
    return raw;
  }

  function formatWaktuLaporan(repOrIso) {
    const isObj = repOrIso && typeof repOrIso === 'object';
    const isoStr = isObj ? repOrIso.waktu_lapor : repOrIso;
    if (!isoStr) return '—';
    const normalized = normalizeReportTimestamp(isoStr);
    const parts = String(normalized).split('T');
    if (parts.length < 2) return String(normalized);
    const tglLabel = formatTanggalRingkas(parts[0]) || parts[0];
    const jamMenit = parts[1].slice(0, 5);
    const parsedEpoch = Date.parse(normalized);
    const ageMs = Number.isFinite(parsedEpoch) ? Date.now() - parsedEpoch : Infinity;
    const isJustNow = ageMs >= -60000 && ageMs <= 5 * 60 * 1000;
    return isJustNow
      ? `Baru saja · ${tglLabel} ${jamMenit} WIB`
      : `${tglLabel} ${jamMenit} WIB`;
  }

  // ---------------------------------------------------------------------------
  // Auto-Detect Data Adapter & Penyimpanan Laporan
  // ---------------------------------------------------------------------------
  function showFileProtocolBanner() {
    if (byId('fileProtocolBanner')) return;
    const banner = createEl('div', 'file-protocol-banner');
    banner.id = 'fileProtocolBanner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Petunjuk menjalankan server lokal');

    const textWrap = createEl('div', 'file-protocol-banner__text');
    textWrap.appendChild(
      createEl(
        'span',
        null,
        'Halaman dibuka lewat protokol file://. Untuk menghindari blokir fetch JSON/GeoJSON oleh browser, jalankan server lokal:'
      )
    );
    const cmdCode = createEl('code', null, 'python3 -m http.server 8080');
    textWrap.appendChild(cmdCode);

    const actions = createEl('div', 'file-protocol-banner__actions');
    const copyBtn = createEl('button', 'step-btn', 'Salin Perintah');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function () {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText('python3 -m http.server 8080').then(
          function () {
            copyBtn.textContent = 'Tersalin';
          },
          function () {
            copyBtn.textContent = 'Gunakan terminal';
          }
        );
      }
    });

    const closeBtn = createEl('button', 'step-btn', 'Tutup');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', function () {
      banner.hidden = true;
    });

    actions.appendChild(copyBtn);
    actions.appendChild(closeBtn);
    banner.appendChild(textWrap);
    banner.appendChild(actions);

    const strip = byId('controlStrip');
    if (strip && strip.parentNode) {
      strip.parentNode.insertBefore(banner, strip);
    }
  }

  async function detectBackendHealth() {
    if (root.location && root.location.protocol === 'file:') {
      showFileProtocolBanner();
      return false;
    }
    if (typeof AbortController === 'undefined') return false;

    const controller = new AbortController();
    const timer = setTimeout(function () {
      controller.abort();
    }, HEALTH_TIMEOUT_MS);

    try {
      const probe = await fetch('/', {
        method: 'HEAD',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!probe.ok || probe.headers.get('X-Meteoday-Backend') !== 'flask-sqlite') {
        return false;
      }
      const res = await fetch('/api/health', {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const payload = await res.json();
      return Boolean(payload && payload.status === 'ok');
    } catch (_err) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Gagal memuat ${url} (HTTP ${res.status})`);
    }
    return res.json();
  }

  function probeLocalStorageAvailable() {
    try {
      if (!root.localStorage) return false;
      const probeKey = '__meteoday_storage_probe__';
      root.localStorage.setItem(probeKey, '1');
      const ok = root.localStorage.getItem(probeKey) === '1';
      root.localStorage.removeItem(probeKey);
      return ok;
    } catch (_err) {
      return false;
    }
  }

  function loadLocalReports() {
    // 1. Prioritas utama: localStorage permanen peramban
    try {
      if (root.localStorage) {
        const raw = root.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            _storageTier = 'local';
            return parsed;
          }
        }
      }
    } catch (_err) {
      // Lanjut ke fallback sessionStorage / window.name
    }

    // 2. Fallback sesi tab: sessionStorage (bertahan saat Refresh F5 di mode privat/WebView)
    try {
      if (root.sessionStorage) {
        const rawSession = root.sessionStorage.getItem(STORAGE_KEY);
        if (rawSession) {
          const parsedSession = JSON.parse(rawSession);
          if (Array.isArray(parsedSession)) {
            _storageTier = probeLocalStorageAvailable() ? 'local' : 'session';
            return parsedSession;
          }
        }
      }
    } catch (_err) {
      // Lanjut ke fallback window.name
    }

    // 3. Fallback memori tab lintas-refresh: window.name
    try {
      if (typeof root.name === 'string' && root.name.indexOf(WINDOW_NAME_PREFIX) === 0) {
        const rawWin = root.name.slice(WINDOW_NAME_PREFIX.length);
        const parsedWin = JSON.parse(rawWin);
        if (Array.isArray(parsedWin)) {
          _storageTier = probeLocalStorageAvailable() ? 'local' : 'session';
          return parsedWin;
        }
      }
    } catch (_err) {
      // Abaikan apabila kosong/korup
    }

    _storageTier = probeLocalStorageAvailable() ? 'local' : 'restricted';
    return [];
  }

  function saveLocalReports(list) {
    const serialized = JSON.stringify(Array.isArray(list) ? list : []);
    let savedPermanent = false;

    try {
      if (root.localStorage) {
        root.localStorage.setItem(STORAGE_KEY, serialized);
        savedPermanent = root.localStorage.getItem(STORAGE_KEY) === serialized;
      }
    } catch (_err) {
      savedPermanent = false;
    }

    let savedSession = false;
    try {
      if (root.sessionStorage) {
        root.sessionStorage.setItem(STORAGE_KEY, serialized);
        savedSession = root.sessionStorage.getItem(STORAGE_KEY) === serialized;
      }
    } catch (_err) {
      savedSession = false;
    }

    if (!savedPermanent) {
      try {
        if (typeof root.name === 'string') {
          root.name = WINDOW_NAME_PREFIX + serialized;
          savedSession = true;
        }
      } catch (_err) {
        // Abaikan jika lingkungan tidak mengizinkan
      }
    }

    _storageTier = savedPermanent ? 'local' : savedSession ? 'session' : 'restricted';
    return { savedPermanent, savedSession, tier: _storageTier };
  }

  function clearAllLocalReportsStorage() {
    try {
      if (root.localStorage) root.localStorage.removeItem(STORAGE_KEY);
    } catch (_err) {
      // Abaikan
    }
    try {
      if (root.sessionStorage) root.sessionStorage.removeItem(STORAGE_KEY);
    } catch (_err) {
      // Abaikan
    }
    try {
      if (typeof root.name === 'string' && root.name.indexOf(WINDOW_NAME_PREFIX) === 0) {
        root.name = '';
      }
    } catch (_err) {
      // Abaikan
    }
  }

  function isUserReport(item) {
    return Boolean(item && (item.sumber === 'warga' || Number(item.id_laporan) > 5));
  }

  function mergeAndSortReports(localOrServer, seedList) {
    const merged = [];
    const seen = new Set();
    const all = (Array.isArray(localOrServer) ? localOrServer : []).concat(
      Array.isArray(seedList) ? seedList : []
    );
    for (let i = 0; i < all.length; i += 1) {
      const item = all[i];
      if (!item || !item.id_lokasi) continue;
      const key = `${item.id_laporan || ''}_${item.waktu_lapor || ''}_${item.nama_pelapor || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(
        Object.assign({}, item, {
          waktu_lapor: normalizeReportTimestamp(item.waktu_lapor),
        })
      );
    }
    merged.sort(function (a, b) {
      const aUser = isUserReport(a) ? 1 : 0;
      const bUser = isUserReport(b) ? 1 : 0;
      if (bUser !== aUser) return bUser - aUser;
      const cmpTime = String(b.waktu_lapor || '').localeCompare(String(a.waktu_lapor || ''));
      if (cmpTime !== 0) return cmpTime;
      return Number(b.id_laporan || 0) - Number(a.id_laporan || 0);
    });
    return merged;
  }

  function withCacheBust(url, stamp) {
    if (!url || !stamp) return url;
    const base = String(url).split('?')[0];
    return `${base}?v=${encodeURIComponent(String(stamp))}`;
  }

  function applyRasterCacheBust(rasterMeta, stamp) {
    if (!rasterMeta || !rasterMeta.layers || !stamp) return rasterMeta;
    const cloned = Object.assign({}, rasterMeta, { layers: {} });
    Object.keys(rasterMeta.layers).forEach(function (k) {
      const layer = rasterMeta.layers[k];
      cloned.layers[k] = layer
        ? Object.assign({}, layer, { url: withCacheBust(layer.url, stamp) })
        : layer;
    });
    return cloned;
  }

  function updateDataSourceBadge() {
    const badge = byId('dataSourceBadge');
    const tgl = formatTanggalRingkas(_data.cuacaMeta.tanggal_aktif);
    const src = String(_data.cuacaMeta.sumber_data || '').toLowerCase();
    let modeLabel;
    if (_state.backendMode === 'flask') {
      modeLabel = 'SQLite Live';
    } else if (src === 'openmeteo') {
      modeLabel = 'Open-Meteo';
    } else {
      modeLabel = 'Data Terkalibrasi';
    }
    setText('dataSourceBadge', tgl ? `${modeLabel} · ${tgl}` : modeLabel);
    if (badge) {
      const updated = _data.cuacaMeta.diperbarui_wib || '';
      const updatedShort = updated ? updated.replace('T', ' ').slice(0, 16) + ' WIB' : '—';
      badge.setAttribute(
        'title',
        `Sumber: ${_data.cuacaMeta.sumber_data || modeLabel} · Diperbarui ${updatedShort} · Sinkronisasi otomatis tiap 10 menit`
      );
    }
  }

  function resolveRealtimeJamAktif() {
    const src = String(_data.cuacaMeta.sumber_data || '').toLowerCase();
    if (src.startsWith('calibrated')) {
      return 16;
    }
    const nowWib = getCurrentWibParts();
    if (_data.cuacaMeta.tanggal_aktif === nowWib.tanggal) {
      return nowWib.jam;
    }
    const refJam = Number(_data.cuacaMeta.jam_referensi_wib);
    if (Number.isFinite(refJam) && refJam >= 0 && refJam <= 23) {
      return Math.round(refJam);
    }
    return nowWib.jam;
  }

  function applyLoadedDatasets(lokasi, cuaca, aturan, zona, rasterMeta, heatmap, laporanRes, isFlask) {
    if (Array.isArray(lokasi) && lokasi.length > 0) {
      _data.lokasi = lokasi;
      _data.lokasiById = {};
      for (let i = 0; i < _data.lokasi.length; i += 1) {
        _data.lokasiById[_data.lokasi[i].id_lokasi] = _data.lokasi[i];
      }
    }

    _data.cuacaMeta = (cuaca && cuaca.meta) || {};
    _data.observasi = Array.isArray(cuaca && cuaca.observasi) ? cuaca.observasi : [];
    _data.obsByLokasi = {};
    for (let j = 0; j < _data.observasi.length; j += 1) {
      const o = _data.observasi[j];
      if (!_data.obsByLokasi[o.id_lokasi]) _data.obsByLokasi[o.id_lokasi] = [];
      _data.obsByLokasi[o.id_lokasi].push(o);
    }
    Object.keys(_data.obsByLokasi).forEach(function (lid) {
      _data.obsByLokasi[lid].sort(function (a, b) {
        return Number(a.jam) - Number(b.jam);
      });
    });

    if (aturan) {
      _data.aturan = aturan;
      root.MeteoLogic.setAturan(_data.aturan);
    }
    if (zona) _data.zonaGeoJson = zona;
    if (rasterMeta) {
      _data.rasterMeta = applyRasterCacheBust(rasterMeta, _data.cuacaMeta.diperbarui_wib);
      const idwMeta = _data.rasterMeta.layers && _data.rasterMeta.layers.idw;
      const btnIdw = byId('btnRasterIdw');
      if (btnIdw && idwMeta && idwMeta.waktu_referensi_wib && idwMeta.waktu_referensi_wib.includes('T')) {
        const refHhMm = idwMeta.waktu_referensi_wib.split('T')[1].slice(0, 5);
        btnIdw.textContent = `IDW Curah Hujan (${refHhMm} WIB)`;
      }
      if (!_userAdjustedOpacity && _data.rasterMeta.layers && _data.rasterMeta.layers[_state.jenisRaster]) {
        const defOp = Number(_data.rasterMeta.layers[_state.jenisRaster].opacity_default);
        if (Number.isFinite(defOp)) {
          _state.rasterOpacity = Math.max(0, Math.min(1, defOp));
          const opSlider = byId('opacitySlider');
          if (opSlider) {
            const pct = Math.round(_state.rasterOpacity * 100);
            opSlider.value = String(pct);
            setText('opacityValue', `${pct}%`);
          }
        }
      }
    }
    if (heatmap) _data.heatmap = heatmap;

    if (isFlask) {
      _data.laporanSeed = Array.isArray(laporanRes) ? laporanRes : [];
      _data.laporanSemua = mergeAndSortReports(_data.laporanSeed, []);
    } else {
      _data.laporanSeed = Array.isArray(laporanRes) ? laporanRes : [];
      _data.laporanSemua = mergeAndSortReports(loadLocalReports(), _data.laporanSeed);
    }

    if (!_userPickedHour) {
      _state.jamAktif = resolveRealtimeJamAktif();
    }
    _lastRefreshEpoch = Date.now();
    updateDataSourceBadge();
  }

  async function loadAllData() {
    const isFlask = await detectBackendHealth();
    _state.backendMode = isFlask ? 'flask' : 'static';

    const cuacaUrl = isFlask ? '/api/cuaca' : 'data/cuaca.json';
    const laporanUrl = isFlask ? '/api/laporan' : 'data/laporan_awal.json';

    const [lokasi, cuaca, aturan, zona, rasterMeta, heatmap, laporanRes] = await Promise.all([
      fetchJson('data/lokasi.json'),
      fetchJson(cuacaUrl),
      fetchJson('data/aturan.json'),
      fetchJson('data/zona.geojson'),
      fetchJson('data/raster_meta.json'),
      fetchJson('data/heatmap_mingguan.json'),
      fetchJson(laporanUrl),
    ]);

    applyLoadedDatasets(lokasi, cuaca, aturan, zona, rasterMeta, heatmap, laporanRes, isFlask);
  }

  async function refreshDataSilently() {
    if (_isRefreshing) return;
    if (root.location && root.location.protocol === 'file:') return;
    _isRefreshing = true;
    try {
      const isFlask = _state.backendMode === 'flask';
      const cuacaUrl = isFlask ? '/api/cuaca' : 'data/cuaca.json';
      const laporanUrl = isFlask ? '/api/laporan' : 'data/laporan_awal.json';
      const prevStamp = _data.cuacaMeta.diperbarui_wib || '';

      const [cuaca, zona, rasterMeta, heatmap, laporanRes] = await Promise.all([
        fetchJson(cuacaUrl),
        fetchJson('data/zona.geojson'),
        fetchJson('data/raster_meta.json'),
        fetchJson('data/heatmap_mingguan.json'),
        fetchJson(laporanUrl),
      ]);

      applyLoadedDatasets(null, cuaca, null, zona, rasterMeta, heatmap, laporanRes, isFlask);
      root.MeteoMap.setRasterMeta(_data.rasterMeta);
      if (_state.modeAnalis && prevStamp !== (_data.cuacaMeta.diperbarui_wib || '')) {
        root.MeteoMap.setRasterLayer(_state.jenisRaster, _state.rasterOpacity);
        renderRasterLegend();
      }
      renderReportFeed();
      root.MeteoMap.renderMarkerLaporan(_data.laporanSemua, _data.lokasiById);
      syncAllVisuals();
    } catch (_err) {
      // Pertahankan data terakhir apabila koneksi sementara terputus
    } finally {
      _isRefreshing = false;
    }
  }

  function startAutoRefresh() {
    if (root.location && root.location.protocol === 'file:') return;
    if (_autoRefreshTimer) {
      clearInterval(_autoRefreshTimer);
    }
    _autoRefreshTimer = setInterval(function () {
      if (typeof document === 'undefined' || !document.hidden) {
        refreshDataSilently();
      }
    }, AUTO_REFRESH_MS);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && Date.now() - _lastRefreshEpoch >= VISIBILITY_REFRESH_MS) {
          refreshDataSilently();
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Komputasi Frame Jam Aktif & Render Komponen
  // ---------------------------------------------------------------------------
  function buildHourlySnapshot(jam) {
    const obsMap = {};
    const skorMap = {};
    const rows = [];

    for (let i = 0; i < _data.lokasi.length; i += 1) {
      const loc = _data.lokasi[i];
      const series = _data.obsByLokasi[loc.id_lokasi] || [];
      const obs = series.find((o) => Number(o.jam) === jam) || series[0];
      if (!obs) continue;

      const hasil = root.MeteoLogic.hitungSkorAktivitas(obs, _state.aktivitasAktif);
      obsMap[loc.id_lokasi] = obs;
      skorMap[loc.id_lokasi] = { obs, hasil };
      rows.push({ loc, obs, hasil });
    }
    return { obsMap, skorMap, rows };
  }

  function buildZoneStats(obsMap) {
    const acc = {};
    for (let i = 0; i < _data.lokasi.length; i += 1) {
      const loc = _data.lokasi[i];
      const obs = obsMap[loc.id_lokasi];
      if (!obs) continue;
      if (!acc[loc.id_zona]) {
        acc[loc.id_zona] = { sumRain: 0, sumTemp: 0, n: 0 };
      }
      acc[loc.id_zona].sumRain += Number(obs.hujan_mm || 0);
      acc[loc.id_zona].sumTemp += Number(obs.suhu_c || 0);
      acc[loc.id_zona].n += 1;
    }

    const out = {};
    Object.keys(acc).forEach(function (zid) {
      const s = acc[zid];
      const hujanRata = s.n > 0 ? s.sumRain / s.n : 0;
      const suhuRata = s.n > 0 ? s.sumTemp / s.n : 0;
      let tingkatRisiko = 'Rendah';
      if (hujanRata >= 6.0) tingkatRisiko = 'Tinggi';
      else if (hujanRata >= 1.0) tingkatRisiko = 'Sedang';
      out[zid] = { hujanRata, suhuRata, tingkatRisiko };
    });
    return out;
  }

  function renderTelemetryCoordFromLocation(loc) {
    if (!loc) return;
    const dms = root.MeteoLogic.konversiDDkeDMS(loc.lat_dd, loc.lon_dd);
    setText('coordSourceLabel', loc.nama_lokasi);
    setText('coordDD', dms.ddFormatted);
    setText('coordDMS', dms.formatted);
  }

  function renderSynopticStrip(snapshot, idealMatches) {
    const rows = snapshot && Array.isArray(snapshot.rows) ? snapshot.rows : [];
    if (rows.length === 0) return;

    let minTemp = Infinity;
    let maxTemp = -Infinity;
    let maxRain = -1;
    let maxRainLoc = '';

    for (let i = 0; i < rows.length; i += 1) {
      const { loc, obs } = rows[i];
      const t = Number(obs.suhu_c);
      const r = Number(obs.hujan_mm);
      if (Number.isFinite(t)) {
        if (t < minTemp) minTemp = t;
        if (t > maxTemp) maxTemp = t;
      }
      if (Number.isFinite(r) && r > maxRain) {
        maxRain = r;
        maxRainLoc = loc.nama_lokasi;
      }
    }

    if (Number.isFinite(minTemp) && Number.isFinite(maxTemp)) {
      setText('synopticTempRange', `${minTemp.toFixed(1)}–${maxTemp.toFixed(1)} °C`);
    }

    const rainEl = byId('synopticMaxRain');
    if (rainEl) {
      if (maxRain >= 0.05) {
        rainEl.textContent = `${maxRainLoc} ${maxRain.toFixed(1)} mm/j`;
        rainEl.setAttribute('data-alert', maxRain >= 5.0 ? 'high' : 'normal');
      } else {
        rainEl.textContent = 'Nihil (0.0 mm/j)';
        rainEl.setAttribute('data-alert', 'normal');
      }
    }

    setText('synopticIdealCount', `${idealMatches.length}/${_data.lokasi.length}`);
  }

  function renderStationInspector(snapshot) {
    const loc = _data.lokasiById[_state.lokasiTerpilih] || _data.lokasi[0];
    if (!loc) return;
    const entry = snapshot.skorMap[loc.id_lokasi];
    if (!entry) return;

    const { obs, hasil } = entry;
    const mismatchNotice = document.querySelector('.js-filter-mismatch-notice');
    if (mismatchNotice) {
      mismatchNotice.hidden = !(_state.hanyaAman && hasil.skor < 75);
    }
    const series24 = _data.obsByLokasi[loc.id_lokasi] || [];
    const prop24 = root.MeteoLogic.hitungProporsiJam24(series24, _state.aktivitasAktif);
    const semua5 = root.MeteoLogic.hitungSemuaAktivitas(obs);
    const kompas = root.MeteoLogic.arahAnginKeKompas(obs.arah_angin_deg);

    setText(
      'stationZoneElev',
      `${loc.nama_kecamatan} · ${loc.kategori} · ${loc.elevasi_m} mdpl`
    );
    setText('stationName', loc.nama_lokasi);
    setText('stationScore', String(hasil.skor));

    const badge = byId('stationCategoryBadge');
    if (badge) {
      badge.textContent = hasil.kategori;
      badge.setAttribute('data-status', hasil.status);
    }

    setText('paramSuhu', Number(obs.suhu_c).toFixed(1));
    setText('paramHujan', Number(obs.hujan_mm).toFixed(1));
    setText('paramRH', Number(obs.rh_pct).toFixed(1));
    setText('paramAngin', `${Number(obs.kec_angin_ms).toFixed(1)} · ${kompas.kode}`);

    setText('operationalRec', hasil.rekomendasi);
    setText(
      'bestHourMeta',
      typeof prop24.jamTerbaik === 'string' && prop24.jamTerbaik.length > 0
        ? prop24.jamTerbaik
        : prop24.jamTerbaik !== null && prop24.jamTerbaik !== undefined
        ? `${String(prop24.jamTerbaik).padStart(2, '0')}:00 WIB`
        : '—'
    );
    setText(
      'penaltyFactors',
      hasil.faktorPenalti.length > 0
        ? `Faktor penalti: ${hasil.faktorPenalti.join(' · ')}`
        : 'Faktor penalti: Tidak ada deviasi parameter dari ambang ideal.'
    );

    if (!_coordOverrideFromMap) {
      renderTelemetryCoordFromLocation(loc);
    }

    // Sinkronkan 3 grafik Chart.js (update('none') mulus tanpa kedip)
    root.MeteoCharts.renderGrafikKombinasi(series24, _state.jamAktif);
    root.MeteoCharts.renderGrafikRadar(semua5);
    root.MeteoCharts.renderGrafikDonat(prop24);

    // Sinkronkan Panel Analis (gambar & heatmap 7x24)
    const hmMeta = (_data.heatmap && _data.heatmap.meta) || {};
    const hmMatrix =
      _state.heatmapScope === 'rata_cekungan'
        ? _data.heatmap && _data.heatmap.rata_cekungan
        : _data.heatmap && _data.heatmap.per_lokasi && _data.heatmap.per_lokasi[loc.id_lokasi];
    root.MeteoCharts.renderPanelAnalis(loc, hmMatrix, {
      hariLabels: hmMeta.hari_labels,
      activeJam: _state.jamAktif,
    });
  }

  function renderComparisonTable(snapshot) {
    const tbody = byId('tbodyPerbandingan');
    if (!tbody) return;
    clearNode(tbody);

    const rows = snapshot.rows.slice();
    rows.sort(function (a, b) {
      if (_state.tableSort === 'hujan_desc') {
        return Number(b.obs.hujan_mm) - Number(a.obs.hujan_mm) || b.hasil.skor - a.hasil.skor;
      }
      if (_state.tableSort === 'suhu_asc') {
        return Number(a.obs.suhu_c) - Number(b.obs.suhu_c);
      }
      if (_state.tableSort === 'elevasi_desc') {
        return Number(b.loc.elevasi_m) - Number(a.loc.elevasi_m);
      }
      return b.hasil.skor - a.hasil.skor || Number(a.obs.hujan_mm) - Number(b.obs.hujan_mm);
    });

    for (let i = 0; i < rows.length; i += 1) {
      const { loc, obs, hasil } = rows[i];
      const tr = createEl('tr');
      if (loc.id_lokasi === _state.lokasiTerpilih) tr.classList.add('is-active');
      if (_state.hanyaAman && hasil.skor < 75) tr.classList.add('is-dimmed');
      tr.setAttribute('data-id', loc.id_lokasi);
      tr.setAttribute('tabindex', '0');

      tr.appendChild(createEl('td', 'col-lokasi', loc.nama_lokasi));
      tr.appendChild(createEl('td', 'num-col col-skor', String(hasil.skor)));
      tr.appendChild(createEl('td', 'num-col', Number(obs.hujan_mm).toFixed(1)));
      tr.appendChild(createEl('td', 'num-col', Number(obs.suhu_c).toFixed(1)));
      tr.appendChild(createEl('td', 'num-col', Number(obs.rh_pct).toFixed(1)));
      tr.appendChild(createEl('td', 'num-col', Number(obs.kec_angin_ms).toFixed(1)));
      tr.appendChild(createEl('td', 'num-col', String(loc.elevasi_m)));
      tr.appendChild(createEl('td', 'col-kecamatan', loc.nama_kecamatan));
      tr.appendChild(createEl('td', 'col-kategori', loc.kategori));
      tr.appendChild(createEl('td', 'mono-val col-kode', loc.id_lokasi));

      const statusTd = createEl('td', 'col-status');
      const statusPill = createEl('span', 'status-tag', hasil.kategori);
      statusPill.setAttribute('data-status', hasil.status);
      statusTd.appendChild(statusPill);
      tr.appendChild(statusTd);

      const activateRow = function () {
        selectLocation(loc.id_lokasi, true);
      };
      tr.addEventListener('click', activateRow);
      tr.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activateRow();
        }
      });

      tbody.appendChild(tr);
    }
  }

  function renderRasterLegend() {
    const box = byId('rasterLegend');
    if (!box) return;
    clearNode(box);

    if (_state.jenisRaster === 'none' || !_data.rasterMeta || !_data.rasterMeta.layers) {
      box.appendChild(createEl('span', null, 'Overlay raster nonaktif. Pilih IDW Curah Hujan atau LST untuk memetakan sebaran spasial.'));
      return;
    }

    const meta = _data.rasterMeta.layers[_state.jenisRaster];
    if (!meta) return;

    const stops = Array.isArray(meta.legendStops) ? meta.legendStops : [];
    box.appendChild(createEl('span', null, `${meta.label} (${meta.unit}):`));

    if (stops.length >= 2) {
      const gradBar = createEl('div', 'raster-legend__bar');
      gradBar.style.background = `linear-gradient(90deg, ${stops.map((s) => s.color).join(', ')})`;
      box.appendChild(gradBar);
    }

    const stopsWrap = createEl('div', 'raster-legend__stops');
    for (let i = 0; i < stops.length; i += 1) {
      const stopEl = createEl('span', 'raster-stop');
      const sw = createEl('span', 'raster-stop__swatch');
      sw.style.backgroundColor = stops[i].color;
      stopEl.appendChild(sw);
      stopEl.appendChild(createEl('span', null, stops[i].label || String(stops[i].value)));
      stopsWrap.appendChild(stopEl);
    }
    box.appendChild(stopsWrap);

    if (meta.waktu_referensi_wib && meta.waktu_referensi_wib.includes('T')) {
      const refHour = Number(meta.waktu_referensi_wib.split('T')[1].slice(0, 2));
      if (Number.isFinite(refHour) && refHour !== _state.jamAktif) {
        const refLabel = `${String(refHour).padStart(2, '0')}:00 WIB`;
        box.appendChild(
          createEl(
            'span',
            null,
            `· Snapshot raster pukul ${refLabel} (geser jam ke ${refLabel} untuk menyamakan marker)`
          )
        );
      }
    }
  }

  function updateReportStorageNotice() {
    const noticeEl = byId('reportStorageNotice');
    if (!noticeEl) return;
    if (_state.backendMode === 'flask') {
      noticeEl.setAttribute('data-mode', 'flask');
      noticeEl.textContent =
        'Mode Basis Data Bersama (SQLite Live): Laporan tersimpan di server dengan waktu WIB aktual dan terlihat oleh seluruh pengguna.';
      return;
    }
    if (_storageTier === 'local') {
      noticeEl.setAttribute('data-mode', 'local');
      noticeEl.textContent =
        'Mode Statis Peramban: Laporan dicatat dengan waktu WIB aktual dan tersimpan permanen di peramban perangkat ini. Untuk berbagi laporan lintas perangkat, jalankan server backend/server.py.';
      return;
    }
    noticeEl.setAttribute('data-mode', 'restricted');
    noticeEl.textContent =
      'Mode Sesi Peramban: Penyimpanan localStorage dibatasi oleh peramban ini (mode privat/in-app); laporan tetap bertahan saat di-refresh selama tab ini terbuka.';
  }

  function renderReportFeed() {
    const localReports = loadLocalReports();
    updateReportStorageNotice();

    const clearBtn = document.querySelector('.js-clear-local-reports');
    if (clearBtn) {
      clearBtn.hidden = !(_state.backendMode === 'static' && localReports.length > 0);
    }

    const totalReports = _data.laporanSemua.length;
    const recent = _showAllReports ? _data.laporanSemua.slice() : _data.laporanSemua.slice(0, 5);
    const toggleAllBtn = byId('btnToggleSemuaLaporan');
    if (toggleAllBtn) {
      toggleAllBtn.hidden = totalReports <= 5;
      toggleAllBtn.textContent = _showAllReports
        ? 'Ringkas (5 Terbaru)'
        : `Tampilkan Semua (${totalReports})`;
    }

    const logHeading = document.querySelector('.js-report-log-heading');
    if (logHeading) {
      logHeading.textContent =
        totalReports > recent.length
          ? `Laporan Terbaru (Menampilkan ${recent.length} dari ${totalReports} Observasi)`
          : `Laporan Terbaru (${totalReports} Observasi)`;
    }

    const listEl = byId('listLaporan');
    if (!listEl) return;
    clearNode(listEl);

    if (recent.length === 0) {
      const emptyLi = createEl('li', 'report-log-item');
      emptyLi.appendChild(createEl('p', 'report-log-note', 'Belum ada laporan cuaca warga tercatat.'));
      listEl.appendChild(emptyLi);
      return;
    }

    for (let i = 0; i < recent.length; i += 1) {
      const rep = recent[i];
      const loc = _data.lokasiById[rep.id_lokasi];
      const li = createEl('li', 'report-log-item');

      const meta = createEl('div', 'report-log-meta');
      meta.appendChild(createEl('span', 'report-log-loc', loc ? loc.nama_lokasi : rep.id_lokasi));
      meta.appendChild(createEl('span', 'report-log-cond', rep.kondisi));
      meta.appendChild(createEl('span', null, rep.nama_pelapor));
      meta.appendChild(createEl('span', 'report-log-time', formatWaktuLaporan(rep)));

      li.appendChild(meta);
      li.appendChild(createEl('p', 'report-log-note', rep.catatan || ''));
      listEl.appendChild(li);
    }
  }

  function syncAllVisuals() {
    const slider = byId('timeSlider');
    if (slider) slider.value = String(_state.jamAktif);
    setText('timeLabel', formatJamLabel(_state.jamAktif));

    const snapshot = buildHourlySnapshot(_state.jamAktif);
    const idealMatches = root.MeteoLogic.filterLokasiAman(
      _data.lokasi,
      snapshot.obsMap,
      _state.aktivitasAktif,
      75
    );
    setText('idealCountBadge', `${idealMatches.length}/${_data.lokasi.length}`);
    renderSynopticStrip(snapshot, idealMatches);

    const zoneStats = buildZoneStats(snapshot.obsMap);
    root.MeteoMap.renderZonaChoropleth(_data.zonaGeoJson, zoneStats);
    root.MeteoMap.renderMarkers(_data.lokasi, snapshot.obsMap, snapshot.skorMap, {
      activeLocationId: _state.lokasiTerpilih,
      hanyaAman: _state.hanyaAman,
      batasSkor: 75,
    });
    root.MeteoMap.renderBufferHujan(_data.lokasi, snapshot.obsMap, 5.0);

    if (_state.modeAnalis) {
      renderRasterLegend();
    }
    renderStationInspector(snapshot);
    renderComparisonTable(snapshot);
  }

  // ---------------------------------------------------------------------------
  // Aksi Publik State Controller
  // ---------------------------------------------------------------------------
  function setMode(mode) {
    const isAnalis = mode === 'analis' || mode === true;
    _state.modeAnalis = isAnalis;
    if (document.body) {
      document.body.dataset.mode = isAnalis ? 'analis' : 'harian';
    }

    const btnHarian = byId('btnModeHarian');
    const btnAnalis = byId('btnModeAnalis');
    if (btnHarian) {
      btnHarian.classList.toggle('is-active', !isAnalis);
      btnHarian.setAttribute('aria-pressed', String(!isAnalis));
    }
    if (btnAnalis) {
      btnAnalis.classList.toggle('is-active', isAnalis);
      btnAnalis.setAttribute('aria-pressed', String(isAnalis));
    }

    const rasterPanel = byId('rasterControlPanel');
    const panelAnalis = byId('panelAnalis');
    if (rasterPanel) rasterPanel.hidden = !isAnalis;
    if (panelAnalis) panelAnalis.hidden = !isAnalis;

    if (isAnalis) {
      root.MeteoMap.setRasterLayer(_state.jenisRaster, _state.rasterOpacity);
      renderRasterLegend();
    } else {
      root.MeteoMap.setRasterLayer('none');
    }

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () {
        root.MeteoMap.invalidateSize();
        if (isAnalis) {
          const grid = byId('heatmapGrid');
          const scrollWrap = grid && grid.parentElement;
          if (scrollWrap && scrollWrap.scrollWidth > scrollWrap.clientWidth + 12) {
            scrollWrap.scrollLeft = Math.max(
              0,
              Math.round((_state.jamAktif / 23) * (scrollWrap.scrollWidth - scrollWrap.clientWidth))
            );
          }
        }
      });
    } else {
      root.MeteoMap.invalidateSize();
    }
  }

  function selectLocation(idLokasi, shouldFocusMap) {
    if (!_data.lokasiById[idLokasi]) return;
    _state.lokasiTerpilih = idLokasi;
    _coordOverrideFromMap = false;

    const selLoc = byId('inputLokasiLaporan');
    if (selLoc) selLoc.value = idLokasi;

    syncAllVisuals();
    if (shouldFocusMap) {
      root.MeteoMap.focusLokasi(idLokasi);
    }
  }

  function setJamWib(jam) {
    const next = ((Math.round(Number(jam)) % 24) + 24) % 24;
    if (!Number.isFinite(next)) return;
    _userPickedHour = true;
    _state.jamAktif = next;
    syncAllVisuals();
  }

  function setAktivitas(idAktivitas) {
    if (!root.MeteoLogic.ACTIVITIES.includes(idAktivitas)) return;
    _state.aktivitasAktif = idAktivitas;

    const tabs = document.querySelectorAll('#activityTabs .activity-tab');
    for (let i = 0; i < tabs.length; i += 1) {
      const btn = tabs[i];
      const active = btn.getAttribute('data-activity') === idAktivitas;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    syncAllVisuals();
  }

  async function submitLaporanWarga(formData) {
    const check = root.MeteoLogic.validasiLaporanWarga(formData, _data.lokasi);
    const statusEl = byId('formStatus');

    if (!check.valid) {
      const msg = check.errors[0] || 'Periksa kembali isian formulir.';
      if (statusEl) {
        statusEl.setAttribute('data-state', 'error');
        statusEl.textContent = msg;
      }
      return { ok: false, message: msg };
    }

    let savedReport;
    let storageOutcome = null;
    if (_state.backendMode === 'flask') {
      try {
        const res = await fetch('/api/laporan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(check.sanitized),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error((body && body.error) || `HTTP ${res.status}`);
        }
        savedReport = body;
      } catch (err) {
        const errMsg = `Gagal menyimpan ke server SQLite: ${err.message}`;
        if (statusEl) {
          statusEl.setAttribute('data-state', 'error');
          statusEl.textContent = errMsg;
        }
        return { ok: false, message: errMsg };
      }
    } else {
      savedReport = {
        id_laporan: Date.now(),
        id_lokasi: check.sanitized.id_lokasi,
        nama_pelapor: check.sanitized.nama_pelapor,
        kondisi: check.sanitized.kondisi,
        catatan: check.sanitized.catatan,
        waktu_lapor: buildRealtimeWibTimestamp(new Date()),
        sumber: 'warga',
      };
      const localList = loadLocalReports();
      localList.unshift(savedReport);
      storageOutcome = saveLocalReports(localList);
    }

    _data.laporanSemua = mergeAndSortReports([savedReport], _data.laporanSemua);
    renderReportFeed();
    root.MeteoMap.renderMarkerLaporan(_data.laporanSemua, _data.lokasiById);

    const locName = _data.lokasiById[savedReport.id_lokasi]
      ? _data.lokasiById[savedReport.id_lokasi].nama_lokasi
      : savedReport.id_lokasi;
    let okMsg;
    if (_state.backendMode === 'flask') {
      okMsg = `Laporan untuk ${locName} tersimpan ke SQLite dengan jam WIB aktual dan ditampilkan pada peta.`;
    } else if (storageOutcome && storageOutcome.savedPermanent) {
      okMsg = `Laporan untuk ${locName} tersimpan di peramban ini dengan jam WIB aktual dan ditampilkan pada peta.`;
    } else {
      okMsg = `Laporan untuk ${locName} ditampilkan pada peta (tersimpan untuk sesi tab ini karena peramban membatasi localStorage).`;
    }
    if (statusEl) {
      statusEl.setAttribute('data-state', 'ok');
      statusEl.textContent = okMsg;
    }
    return { ok: true, message: okMsg, laporan: savedReport };
  }

  // ---------------------------------------------------------------------------
  // Binding Kontrol DOM & Shortcut Presentasi
  // ---------------------------------------------------------------------------
  function handleRouteEvent(res) {
    const panel = byId('routePanel');
    if (panel) panel.hidden = false;

    if (!res || res.stage === 'origin_only') {
      setText(
        'routeEndpoints',
        res && res.pointA ? `${res.pointA.nama_lokasi} → pilih titik tujuan` : 'Pilih 2 titik pada peta'
      );
      setText('routeDistanceVal', '— km');
      const badge = byId('routeRiskBadge');
      if (badge) {
        badge.textContent = 'Menunggu Titik B';
        badge.setAttribute('data-status', 'waspada');
      }
      setText(
        'routeRiskMessage',
        'Klik marker atau titik tujuan pada peta untuk menyelesaikan pengukuran jarak Haversine dan evaluasi risiko hujan.'
      );
      return;
    }

    setText('routeEndpoints', `${res.pointA.nama_lokasi} → ${res.pointB.nama_lokasi}`);
    setText('routeDistanceVal', `${res.jarak.jarakKm.toFixed(2)} km`);

    const badge = byId('routeRiskBadge');
    if (badge) {
      badge.textContent = res.risiko.status;
      const slug =
        res.risiko.status === 'Ideal'
          ? 'ideal'
          : res.risiko.status === 'Waspada'
          ? 'waspada'
          : 'tidak_disarankan';
      badge.setAttribute('data-status', slug);
    }
    setText('routeRiskMessage', res.risiko.pesan);
  }

  function resetRouteReadout() {
    setText('routeEndpoints', 'Pilih 2 titik lokasi pada peta');
    setText('routeDistanceVal', '— km');
    const badge = byId('routeRiskBadge');
    if (badge) {
      badge.textContent = 'Siap Ukur';
      badge.setAttribute('data-status', 'ideal');
    }
    setText(
      'routeRiskMessage',
      'Klik marker lokasi asal lalu klik marker lokasi tujuan untuk menghitung jarak sferis Haversine dan mengevaluasi irisan buffer hujan 2 km.'
    );
  }

  function setPanduanOpen(shouldOpen) {
    const panel = byId('panelPanduan');
    const btn = byId('btnPanduan');
    if (!panel || !btn) return;
    const open = Boolean(shouldOpen);
    panel.hidden = !open;
    btn.classList.toggle('is-active', open);
    btn.setAttribute('aria-expanded', String(open));
  }

  function bindControls() {
    const slider = byId('timeSlider');
    if (slider) {
      slider.addEventListener('input', function () {
        setJamWib(Number(slider.value));
      });
    }

    const prevBtn = byId('btnPrevHour');
    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        setJamWib(_state.jamAktif - 1);
      });
    }

    const nextBtn = byId('btnNextHour');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        setJamWib(_state.jamAktif + 1);
      });
    }

    // Shortcut ArrowLeft / ArrowRight untuk presentasi (abaikan saat mengetik di form)
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const active = document.activeElement;
      if (active) {
        const tag = active.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
          return;
        }
      }
      ev.preventDefault();
      setJamWib(_state.jamAktif + (ev.key === 'ArrowRight' ? 1 : -1));
    });

    const tabsWrap = byId('activityTabs');
    if (tabsWrap) {
      tabsWrap.addEventListener('click', function (ev) {
        const btn = ev.target.closest('.activity-tab');
        if (!btn) return;
        const act = btn.getAttribute('data-activity');
        if (act) setAktivitas(act);
      });
    }

    const chkIdeal = byId('chkHanyaIdeal');
    if (chkIdeal) {
      chkIdeal.addEventListener('change', function () {
        _state.hanyaAman = chkIdeal.checked;
        syncAllVisuals();
      });
    }

    const btnHarian = byId('btnModeHarian');
    const btnAnalis = byId('btnModeAnalis');
    if (btnHarian) btnHarian.addEventListener('click', () => setMode('harian'));
    if (btnAnalis) btnAnalis.addEventListener('click', () => setMode('analis'));

    const btnPanduan = byId('btnPanduan');
    const btnTutupPanduan = byId('btnTutupPanduan');
    if (btnPanduan) {
      btnPanduan.addEventListener('click', function () {
        const panel = byId('panelPanduan');
        setPanduanOpen(Boolean(panel && panel.hidden));
      });
    }
    if (btnTutupPanduan) {
      btnTutupPanduan.addEventListener('click', function () {
        setPanduanOpen(false);
        if (btnPanduan) btnPanduan.focus();
      });
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        const panel = byId('panelPanduan');
        if (panel && !panel.hidden) {
          setPanduanOpen(false);
          if (btnPanduan) btnPanduan.focus();
        }
      }
    });

    // Kontrol Raster (Mode Analis)
    const rasterBtns = [byId('btnRasterIdw'), byId('btnRasterLst'), byId('btnRasterOff')];
    for (let i = 0; i < rasterBtns.length; i += 1) {
      const rBtn = rasterBtns[i];
      if (!rBtn) continue;
      rBtn.addEventListener('click', function () {
        const jenis = rBtn.getAttribute('data-raster') || 'none';
        _state.jenisRaster = jenis;
        if (
          !_userAdjustedOpacity &&
          jenis !== 'none' &&
          _data.rasterMeta &&
          _data.rasterMeta.layers &&
          _data.rasterMeta.layers[jenis]
        ) {
          const defOp = Number(_data.rasterMeta.layers[jenis].opacity_default);
          if (Number.isFinite(defOp)) {
            _state.rasterOpacity = Math.max(0, Math.min(1, defOp));
            const sliderEl = byId('opacitySlider');
            if (sliderEl) {
              const pct = Math.round(_state.rasterOpacity * 100);
              sliderEl.value = String(pct);
              setText('opacityValue', `${pct}%`);
            }
          }
        }
        for (let k = 0; k < rasterBtns.length; k += 1) {
          if (rasterBtns[k]) {
            rasterBtns[k].classList.toggle('is-active', rasterBtns[k] === rBtn);
          }
        }
        if (_state.modeAnalis) {
          root.MeteoMap.setRasterLayer(_state.jenisRaster, _state.rasterOpacity);
        }
        renderRasterLegend();
      });
    }

    const opSlider = byId('opacitySlider');
    if (opSlider) {
      opSlider.value = String(Math.round(_state.rasterOpacity * 100));
      setText('opacityValue', `${opSlider.value}%`);
      opSlider.addEventListener('input', function () {
        _userAdjustedOpacity = true;
        const pct = Number(opSlider.value);
        _state.rasterOpacity = Math.max(0, Math.min(1, pct / 100));
        setText('opacityValue', `${pct}%`);
        root.MeteoMap.setRasterOpacity(_state.rasterOpacity);
      });
    }

    // Alat Ukur Rute & Reset Peta
    const btnUkur = byId('btnUkurJarak');
    const routePanel = byId('routePanel');
    if (btnUkur) {
      btnUkur.addEventListener('click', function () {
        _state.modeUkurJarak = !_state.modeUkurJarak;
        btnUkur.classList.toggle('is-active', _state.modeUkurJarak);
        btnUkur.setAttribute('aria-pressed', String(_state.modeUkurJarak));
        if (routePanel) routePanel.hidden = !_state.modeUkurJarak;
        root.MeteoMap.setModeUkurRute(_state.modeUkurJarak);
      });
    }

    const btnHapusRute = byId('btnHapusRute');
    if (btnHapusRute) {
      btnHapusRute.addEventListener('click', function () {
        root.MeteoMap.clearRute();
        resetRouteReadout();
      });
    }

    const btnReset = byId('btnResetPeta');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        if (_state.modeUkurJarak) {
          _state.modeUkurJarak = false;
          if (btnUkur) {
            btnUkur.classList.remove('is-active');
            btnUkur.setAttribute('aria-pressed', 'false');
          }
          if (routePanel) routePanel.hidden = true;
          root.MeteoMap.setModeUkurRute(false);
        }
        _coordOverrideFromMap = false;
        renderTelemetryCoordFromLocation(_data.lokasiById[_state.lokasiTerpilih]);
        root.MeteoMap.resetView();
      });
    }

    // Heatmap scope & Table sort
    const selHmScope = byId('selectHeatmapScope');
    if (selHmScope) {
      selHmScope.addEventListener('change', function () {
        _state.heatmapScope = selHmScope.value === 'rata_cekungan' ? 'rata_cekungan' : 'lokasi_aktif';
        syncAllVisuals();
      });
    }

    const selSort = byId('selectSortTabel');
    if (selSort) {
      selSort.addEventListener('change', function () {
        _state.tableSort = selSort.value || 'skor_desc';
        syncAllVisuals();
      });
    }

    // Form Laporan Warga
    const form = byId('formLaporan');
    if (form) {
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const payload = {
          id_lokasi: (byId('inputLokasiLaporan') && byId('inputLokasiLaporan').value) || '',
          nama_pelapor: (byId('inputNamaPelapor') && byId('inputNamaPelapor').value) || '',
          kondisi: (byId('inputKondisiLaporan') && byId('inputKondisiLaporan').value) || '',
          catatan: (byId('inputCatatanLaporan') && byId('inputCatatanLaporan').value) || '',
        };
        const res = await submitLaporanWarga(payload);
        if (res.ok) {
          const namaInput = byId('inputNamaPelapor');
          const catInput = byId('inputCatatanLaporan');
          if (namaInput) namaInput.value = '';
          if (catInput) catInput.value = '';
        }
      });
    }

    const toggleAllBtn = byId('btnToggleSemuaLaporan');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', function () {
        _showAllReports = !_showAllReports;
        renderReportFeed();
      });
    }

    const clearLocalBtn = document.querySelector('.js-clear-local-reports');
    if (clearLocalBtn) {
      clearLocalBtn.addEventListener('click', function () {
        clearAllLocalReportsStorage();
        _showAllReports = false;
        _data.laporanSemua = _data.laporanSeed.slice();
        renderReportFeed();
        root.MeteoMap.renderMarkerLaporan(_data.laporanSemua, _data.lokasiById);
        const statusEl = byId('formStatus');
        if (statusEl) {
          statusEl.setAttribute('data-state', 'ok');
          statusEl.textContent = 'Laporan lokal pada peramban telah direset ke data awal.';
        }
      });
    }

    const videoThumb = document.querySelector('.js-video-thumb');
    if (videoThumb) {
      videoThumb.addEventListener('error', function () {
        videoThumb.hidden = true;
      });
    }

    const playVideoBtn = document.querySelector('.js-play-video-facade');
    if (playVideoBtn) {
      playVideoBtn.addEventListener('click', function () {
        const frame = byId('videoEdukasiFrame');
        const facade = playVideoBtn.closest('.video-facade');
        if (frame) {
          const targetSrc = frame.getAttribute('data-src');
          if (targetSrc) frame.setAttribute('src', targetSrc);
          frame.hidden = false;
        }
        if (facade) facade.hidden = true;
      });
    }
  }

  async function init() {
    try {
      await loadAllData();
      root.MeteoMap.init('map', {
        rasterMeta: _data.rasterMeta,
        lokasi: _data.lokasi,
        onSelectLokasi: function (idLokasi) {
          selectLocation(idLokasi, false);
        },
        onMapClickCoord: function (dmsRes, _lat, _lng, sourceLabel) {
          _coordOverrideFromMap = sourceLabel === 'Klik Peta';
          setText('coordSourceLabel', sourceLabel || 'Klik Peta');
          setText('coordDD', dmsRes.ddFormatted);
          setText('coordDMS', dmsRes.formatted);
        },
        onRouteMeasured: handleRouteEvent,
        onRouteCleared: resetRouteReadout,
      });

      bindControls();
      renderReportFeed();
      root.MeteoMap.renderMarkerLaporan(_data.laporanSemua, _data.lokasiById);
      setMode(_state.modeAnalis ? 'analis' : 'harian');
      syncAllVisuals();
      startAutoRefresh();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () {
          root.MeteoMap.invalidateSize();
          root.MeteoMap.resetView(false);
        });
      }
    } catch (err) {
      setText('dataSourceBadge', 'GAGAL MEMUAT DATA');
      const statusEl = byId('formStatus');
      if (statusEl) {
        statusEl.setAttribute('data-state', 'error');
        statusEl.textContent = `Gagal inisialisasi portal: ${err.message}`;
      }
    }
  }

  function getState() {
    return Object.assign({}, _state);
  }

  root.MeteoApp = {
    init,
    getState,
    setMode,
    selectLocation,
    setJamWib,
    setAktivitas,
    submitLaporanWarga,
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
