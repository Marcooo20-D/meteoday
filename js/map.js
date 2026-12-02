/**
 * METEODAY — Modul WebGIS Leaflet.js v1.9.4 (window.MeteoMap)
 * ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026) — Kelompok 8
 *
 * Fitur Kartografi & Spasial (Materi Minggu 03, 04, 13):
 *   - 3 Basemap via L.control.layers: CartoDB Positron (default), OSM Standard, Google Satellite
 *   - Anatomi Peta: Skala metrik, Panah Utara SVG minimalis, Legenda Kartografi Collapsible
 *   - 4 Overlay Layer utama + Laporan Warga:
 *       1) layerMarker  : 10 lencana skor L.divIcon (tanpa pin default Leaflet)
 *       2) layerZona    : Choropleth 8 kecamatan GeoJSON (fillOpacity 0.22 / hover 0.38)
 *       3) layerRaster  : Dual Raster IDW & LST via L.imageOverlay (bounds raster_meta.json)
 *       4) layerBuffer  : Buffer hujan radius 2 km (>= 5 mm/jam) & alat ukur rute 2-klik
 *       5) layerLaporan : Pin berlian laporan warga #0284C7 dengan popup 100% bebas innerHTML
 *
 * Keamanan DOM: 0 penggunaan innerHTML; seluruh elemen dibangun dengan createElement/textContent.
 * Kontrak antarmuka publik: .agent/rules/02-contracts.md
 */
(function (root) {
  'use strict';

  const DEFAULT_CENTER = [-6.889487, 107.609931]; // ITB Ganesha
  const DEFAULT_ZOOM = 12;
  const DEFAULT_STATION_BOUNDS = [
    [-6.9488, 107.6048],   // SW (LOC06 lat, LOC07 lon)
    [-6.8115, 107.768816], // NE (LOC05 lat, LOC08 lon)
  ];
  const MIN_ZOOM = 10;
  const MAX_ZOOM = 18;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let _map = null;
  let _containerId = 'map';
  let _callbacks = {
    onSelectLokasi: null,
    onMapClickCoord: null,
    onRouteMeasured: null,
    onRouteCleared: null,
  };

  // Layer Groups & Overlays
  let _layerMarker = null;
  let _layerZona = null;
  let _zonaGeoLayer = null;
  let _layerRaster = null;
  let _layerBuffer = null;
  let _bufferCirclesGroup = null;
  let _routeOverlayGroup = null;
  let _layerLaporan = null;
  let _activeRasterOverlay = null;
  let _layerControl = null;

  // State Internal Spasial
  let _rasterMeta = null;
  let _activeRasterKey = 'none';
  let _activeRasterOpacity = 0.72;
  let _lokasiById = {};
  let _daftarLokasi = [];
  let _stationsBounds = null;
  let _mapCuacaAktif = {};
  let _markerById = {};
  let _isMeasuringRoute = false;
  let _routePointA = null;
  let _routePointB = null;
  let _isOverviewFramed = true;
  let _isProgrammaticMove = false;
  let _resizeHandler = null;
  let _resizeObserver = null;

  function computeStationsBounds(daftarLokasi) {
    if (Array.isArray(daftarLokasi) && daftarLokasi.length > 0) {
      const coords = [];
      for (let i = 0; i < daftarLokasi.length; i += 1) {
        const loc = daftarLokasi[i];
        const lat = Number(loc && loc.lat_dd);
        const lon = Number(loc && loc.lon_dd);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          coords.push([lat, lon]);
        }
      }
      if (coords.length > 0) {
        return L.latLngBounds(coords);
      }
    }
    return L.latLngBounds(DEFAULT_STATION_BOUNDS);
  }

  function getFitBoundsOptions() {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return {
        paddingTopLeft: [52, 110],
        paddingBottomRight: [24, 34],
        maxZoom: 12,
      };
    }
    return {
      paddingTopLeft: [198, 28],
      paddingBottomRight: [28, 36],
      maxZoom: 12,
    };
  }

  function isRasterActive() {
    return Boolean(
      _activeRasterKey !== 'none' &&
        _activeRasterOverlay &&
        _map &&
        _map.hasLayer(_layerRaster)
    );
  }

  function syncZonaRasterStyle() {
    if (!_zonaGeoLayer) return;
    _zonaGeoLayer.eachLayer(function (layer) {
      if (typeof _zonaGeoLayer.resetStyle === 'function') {
        _zonaGeoLayer.resetStyle(layer);
      }
    });
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    const keys = Object.keys(attrs || {});
    for (let i = 0; i < keys.length; i += 1) {
      el.setAttribute(keys[i], String(attrs[keys[i]]));
    }
    return el;
  }

  function normalizeMapLookup(source) {
    if (!source) return {};
    if (source instanceof Map) {
      const obj = {};
      source.forEach((v, k) => {
        obj[k] = v;
      });
      return obj;
    }
    if (Array.isArray(source)) {
      const obj = {};
      for (let i = 0; i < source.length; i += 1) {
        if (source[i] && source[i].id_lokasi) {
          obj[source[i].id_lokasi] = source[i];
        }
      }
      return obj;
    }
    return source;
  }

  function formatWaktuSingkat(isoStr, isNew) {
    if (!isoStr) return 'Baru saja';
    const parts = String(isoStr).split('T');
    if (parts.length < 2) return String(isoStr);
    const jamMenit = parts[1].slice(0, 5);
    return isNew ? `Baru saja · ${parts[0]} ${jamMenit} WIB` : `${parts[0]} ${jamMenit} WIB`;
  }

  /**
   * Membangun kontrol Panah Utara SVG minimalis (pojok kanan atas di bawah layer switcher).
   */
  function createNorthArrowControl() {
    const NorthControl = L.Control.extend({
      options: { position: 'topright' },
      onAdd: function () {
        const box = createEl('div', 'map-north-control');
        box.setAttribute('aria-label', 'Arah Utara Peta');
        box.setAttribute('title', 'Utara Geografis (WGS 84)');

        const labelN = createEl('span', null, 'U');
        const svg = createSvgEl('svg', {
          width: '16',
          height: '20',
          viewBox: '0 0 16 20',
          'aria-hidden': 'true',
        });
        svg.appendChild(
          createSvgEl('polygon', {
            points: '8,2 12.5,16 8,12.5',
            fill: '#DC2626',
          })
        );
        svg.appendChild(
          createSvgEl('polygon', {
            points: '8,2 3.5,16 8,12.5',
            fill: '#FFFFFF',
            stroke: '#0D2235',
            'stroke-width': '1.2',
            'stroke-linejoin': 'round',
          })
        );

        box.appendChild(labelN);
        box.appendChild(svg);
        L.DomEvent.disableClickPropagation(box);
        return box;
      },
    });
    return new NorthControl();
  }

  /**
   * Membangun Legenda Kartografi Collapsible:
   * - Desktop (> 768px): pojok kiri bawah, terbuka default ('Legenda Peta')
   * - Mobile (<= 768px): pojok kiri atas (di bawah tombol zoom +/-), terlipat default ('Legenda')
   *   agar tidak menutupi marker Buah Batu di selatan Cekungan Bandung.
   */
  function createCollapsibleLegendControl() {
    const checkCompact = function () {
      return typeof window !== 'undefined' && window.innerWidth <= 768;
    };

    const LegendControl = L.Control.extend({
      options: { position: checkCompact() ? 'topleft' : 'bottomleft' },
      onAdd: function (mapInstance) {
        let isCompactSlot = checkCompact();
        let manualOverride = false;

        const container = createEl(
          'div',
          isCompactSlot ? 'map-overlay-legend is-collapsed' : 'map-overlay-legend'
        );

        const toggleBtn = createEl('button', 'map-legend-toggle');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('aria-expanded', String(!isCompactSlot));

        const titleSpan = createEl('span', null, isCompactSlot ? 'Legenda' : 'Legenda Peta');
        const stateSpan = createEl('span', 'mono-val', isCompactSlot ? '+' : '−');
        toggleBtn.appendChild(titleSpan);
        toggleBtn.appendChild(stateSpan);

        const applyCollapsedState = function (shouldCollapse, compactLabel) {
          container.classList.toggle('is-collapsed', shouldCollapse);
          toggleBtn.setAttribute('aria-expanded', String(!shouldCollapse));
          titleSpan.textContent = compactLabel ? 'Legenda' : 'Legenda Peta';
          stateSpan.textContent = shouldCollapse ? '+' : '−';
        };

        if (typeof window !== 'undefined') {
          window.addEventListener('resize', function () {
            const nowCompact = checkCompact();
            if (nowCompact !== isCompactSlot) {
              isCompactSlot = nowCompact;
              manualOverride = false;
              const targetCorner =
                mapInstance &&
                mapInstance._controlCorners &&
                mapInstance._controlCorners[nowCompact ? 'topleft' : 'bottomleft'];
              if (targetCorner && container.parentNode !== targetCorner) {
                targetCorner.appendChild(container);
              }
              applyCollapsedState(nowCompact, nowCompact);
            } else if (!manualOverride) {
              applyCollapsedState(nowCompact, nowCompact);
            }
          });
        }

        const body = createEl('div', 'map-legend-body');

        // 1. Skor Aktivitas
        body.appendChild(createEl('span', 'map-legend-group-label', 'Skor Aktivitas'));
        const scoreItems = [
          { color: '#15803D', label: 'Ideal (75–100)' },
          { color: '#C27803', label: 'Waspada (45–74)' },
          { color: '#DC2626', label: 'Tidak Disarankan (< 45)' },
        ];
        for (let i = 0; i < scoreItems.length; i += 1) {
          const row = createEl('div', 'map-legend-row');
          const dot = createEl('span', 'map-legend-dot');
          dot.style.backgroundColor = scoreItems[i].color;
          row.appendChild(dot);
          row.appendChild(createEl('span', null, scoreItems[i].label));
          body.appendChild(row);
        }

        // 2. Choropleth Zona
        body.appendChild(createEl('span', 'map-legend-group-label', 'Risiko Hujan Zona'));
        body.appendChild(createEl('span', 'map-legend-note', '(Poligon cakupan zona stasiun)'));
        const zoneItems = [
          { color: 'rgba(220, 38, 38, 0.32)', label: 'Tinggi (≥ 6 mm/jam)' },
          { color: 'rgba(194, 120, 3, 0.32)', label: 'Sedang (1–5.9 mm/jam)' },
          { color: 'rgba(21, 128, 61, 0.26)', label: 'Rendah (< 1 mm/jam)' },
        ];
        for (let j = 0; j < zoneItems.length; j += 1) {
          const row = createEl('div', 'map-legend-row');
          const sw = createEl('span', 'map-legend-swatch');
          sw.style.backgroundColor = zoneItems[j].color;
          row.appendChild(sw);
          row.appendChild(createEl('span', null, zoneItems[j].label));
          body.appendChild(row);
        }

        // 3. Buffer & Laporan Warga
        body.appendChild(createEl('span', 'map-legend-group-label', 'Analisis & Warga'));
        const bufRow = createEl('div', 'map-legend-row');
        bufRow.appendChild(createEl('span', 'map-legend-buffer'));
        bufRow.appendChild(createEl('span', null, 'Buffer Hujan 2 km (≥ 5 mm)'));
        body.appendChild(bufRow);

        const repRow = createEl('div', 'map-legend-row');
        repRow.appendChild(createEl('span', 'map-legend-diamond'));
        repRow.appendChild(createEl('span', null, 'Laporan Cuaca Warga'));
        body.appendChild(repRow);

        toggleBtn.addEventListener('click', function () {
          manualOverride = true;
          const collapsed = !container.classList.contains('is-collapsed');
          applyCollapsedState(collapsed, checkCompact());
        });

        container.appendChild(toggleBtn);
        container.appendChild(body);
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.disableScrollPropagation(container);
        return container;
      },
    });
    return new LegendControl();
  }

  function buildRoutePinIcon(labelChar) {
    const node = createEl('div', 'route-endpoint-pin', labelChar);
    return L.divIcon({
      html: node,
      className: 'route-pin-wrapper',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
  }

  function emitCoordCallback(lat, lng, sourceLabel) {
    if (typeof _callbacks.onMapClickCoord !== 'function' || !root.MeteoLogic) return;
    const dms = root.MeteoLogic.konversiDDkeDMS(lat, lng);
    _callbacks.onMapClickCoord(dms, lat, lng, sourceLabel || 'Klik Peta');
  }

  function handleRoutePointSelection(pointObj) {
    if (!_routeOverlayGroup || !root.MeteoLogic) return;

    // Jika rute sudah lengkap (A & B ada), klik ke-3 memulai pengukuran baru dari titik A
    if (_routePointA && _routePointB) {
      _routeOverlayGroup.clearLayers();
      _routePointA = null;
      _routePointB = null;
    }

    if (!_routePointA) {
      _routePointA = pointObj;
      L.marker([pointObj.lat_dd, pointObj.lon_dd], {
        icon: buildRoutePinIcon('A'),
        zIndexOffset: 900,
      })
        .bindTooltip(`Titik A: ${pointObj.nama_lokasi}`, { direction: 'top', offset: [0, -10] })
        .addTo(_routeOverlayGroup);

      if (typeof _callbacks.onRouteMeasured === 'function') {
        _callbacks.onRouteMeasured({
          stage: 'origin_only',
          pointA: _routePointA,
          pointB: null,
          jarak: null,
          risiko: null,
        });
      }
      return;
    }

    _routePointB = pointObj;
    L.marker([pointObj.lat_dd, pointObj.lon_dd], {
      icon: buildRoutePinIcon('B'),
      zIndexOffset: 900,
    })
      .bindTooltip(`Titik B: ${pointObj.nama_lokasi}`, { direction: 'top', offset: [0, -10] })
      .addTo(_routeOverlayGroup);

    const line = L.polyline(
      [
        [_routePointA.lat_dd, _routePointA.lon_dd],
        [_routePointB.lat_dd, _routePointB.lon_dd],
      ],
      {
        color: '#0B6EC4',
        weight: 3,
        opacity: 0.94,
        dashArray: '7 6',
      }
    ).addTo(_routeOverlayGroup);

    const jarak = root.MeteoLogic.hitungJarakHaversine(
      _routePointA.lat_dd,
      _routePointA.lon_dd,
      _routePointB.lat_dd,
      _routePointB.lon_dd
    );
    const risiko = root.MeteoLogic.evaluasiRisikoRute(
      _routePointA,
      _routePointB,
      _daftarLokasi,
      _mapCuacaAktif
    );

    const routeTooltip = createEl('div', 'map-tooltip-card');
    routeTooltip.appendChild(
      createEl('strong', null, `${_routePointA.nama_lokasi} → ${_routePointB.nama_lokasi}`)
    );
    routeTooltip.appendChild(
      createEl(
        'div',
        'map-tooltip-mono',
        `${jarak.jarakKm.toFixed(2)} km · Motor ~${jarak.menitMotor} mnt · ${risiko.status}`
      )
    );
    line.bindTooltip(routeTooltip, { sticky: true });

    if (_map && jarak.jarakKm > 0.05) {
      _isOverviewFramed = false;
      _map.fitBounds(line.getBounds(), { padding: [46, 46], maxZoom: 14 });
    }

    if (typeof _callbacks.onRouteMeasured === 'function') {
      _callbacks.onRouteMeasured({
        stage: 'complete',
        pointA: _routePointA,
        pointB: _routePointB,
        jarak,
        risiko,
      });
    }
  }

  /**
   * 1. Inisialisasi peta Leaflet v1.9.4, 3 basemap, 4+ overlay layer, dan elemen kartografi.
   */
  function init(containerId, options) {
    if (typeof L === 'undefined') {
      throw new Error('Leaflet.js v1.9.4 belum dimuat sebelum MeteoMap.init().');
    }
    _containerId = containerId || 'map';
    const opts = options || {};
    _callbacks = {
      onSelectLokasi: opts.onSelectLokasi || opts.onSelectLocation || null,
      onMapClickCoord: opts.onMapClickCoord || null,
      onRouteMeasured: opts.onRouteMeasured || null,
      onRouteCleared: opts.onRouteCleared || null,
    };
    if (opts.rasterMeta) {
      _rasterMeta = opts.rasterMeta;
    }

    if (typeof window !== 'undefined' && _resizeHandler) {
      window.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    if (_resizeObserver) {
      _resizeObserver.disconnect();
      _resizeObserver = null;
    }

    if (_map) {
      _map.remove();
      _map = null;
    }

    _map = L.map(_containerId, {
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      zoomControl: true,
    });

    _stationsBounds = computeStationsBounds(opts.lokasi);
    if (opts.center && typeof opts.zoom === 'number') {
      _isOverviewFramed = false;
      _map.setView(opts.center, opts.zoom);
    } else {
      _isOverviewFramed = true;
      _isProgrammaticMove = true;
      _map.fitBounds(_stationsBounds, getFitBoundsOptions());
      _isProgrammaticMove = false;
    }

    _map.on('dragstart', function () {
      _isOverviewFramed = false;
    });
    _map.on('zoomstart', function () {
      if (!_isProgrammaticMove) {
        _isOverviewFramed = false;
      }
    });

    const syncViewportResize = function () {
      if (!_map) return;
      _isProgrammaticMove = true;
      _map.invalidateSize({ pan: false, animate: false });
      _isProgrammaticMove = false;
      if (_isOverviewFramed && !_isMeasuringRoute) {
        resetView(false);
      }
    };

    if (typeof window !== 'undefined') {
      _resizeHandler = syncViewportResize;
      window.addEventListener('resize', _resizeHandler);
    }
    if (typeof ResizeObserver !== 'undefined' && _map.getContainer()) {
      let lastW = _map.getContainer().clientWidth;
      let lastH = _map.getContainer().clientHeight;
      _resizeObserver = new ResizeObserver(function () {
        if (!_map || !_map.getContainer()) return;
        const nextW = _map.getContainer().clientWidth;
        const nextH = _map.getContainer().clientHeight;
        if (nextW <= 0 || nextH <= 0 || (nextW === lastW && nextH === lastH)) return;
        lastW = nextW;
        lastH = nextH;
        syncViewportResize();
      });
      _resizeObserver.observe(_map.getContainer());
    }

    // 3 Basemap Resmi via L.control.layers
    const basemapPositron = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors &middot; Positron Light',
      maxZoom: 19,
      className: 'basemap-positron-light',
    });
    const basemapOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });
    const basemapSatellite = L.tileLayer(
      'https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      {
        attribution: '&copy; Google Satellite',
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        maxZoom: 20,
      }
    );

    basemapPositron.addTo(_map);

    // 4 Overlay Layer Utama + Laporan Warga
    _layerZona = L.layerGroup().addTo(_map);
    _layerRaster = L.layerGroup(); // Nonaktif di Mode Harian, aktif otomatis di Mode Analis
    _layerBuffer = L.layerGroup().addTo(_map);
    _bufferCirclesGroup = L.layerGroup().addTo(_layerBuffer);
    _routeOverlayGroup = L.layerGroup().addTo(_layerBuffer);
    _layerMarker = L.layerGroup().addTo(_map);
    _layerLaporan = L.layerGroup().addTo(_map);

    const baseLayers = {
      'CartoDB Positron': basemapPositron,
      'OpenStreetMap Standard': basemapOsm,
      'Google Satellite': basemapSatellite,
    };

    const overlayLayers = {
      'Titik 10 Stasiun': _layerMarker,
      'Zona Kecamatan (Choropleth)': _layerZona,
      'Raster IDW / LST': _layerRaster,
      'Buffer Hujan 2 km & Rute': _layerBuffer,
      'Laporan Cuaca Warga': _layerLaporan,
    };

    _layerControl = L.control
      .layers(baseLayers, overlayLayers, { position: 'topright', collapsed: true })
      .addTo(_map);

    // Anatomi Kartografi Wajib
    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(_map);
    createNorthArrowControl().addTo(_map);
    createCollapsibleLegendControl().addTo(_map);

    _map.on('overlayadd', function (ev) {
      if (ev && ev.layer === _layerRaster) {
        syncZonaRasterStyle();
      }
    });
    _map.on('overlayremove', function (ev) {
      if (ev && ev.layer === _layerRaster) {
        syncZonaRasterStyle();
      }
    });

    // Interaksi Klik Peta: selalu konversi DD->DMS & dukung 2-klik rute
    _map.on('click', function (ev) {
      const lat = ev.latlng.lat;
      const lng = ev.latlng.lng;
      emitCoordCallback(lat, lng, 'Klik Peta');

      if (_isMeasuringRoute) {
        handleRoutePointSelection({
          id_lokasi: null,
          nama_lokasi: `Titik (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat_dd: lat,
          lon_dd: lng,
        });
      }
    });

    return _map;
  }

  /**
   * Layer 1: Merender 10 marker stasiun L.divIcon berkode warna status & skor tabular-nums.
   */
  function renderMarkers(daftarLokasi, mapCuacaJamAktif, skorByLokasi, options) {
    if (!_layerMarker) return;
    _daftarLokasi = Array.isArray(daftarLokasi) ? daftarLokasi.slice() : [];
    _lokasiById = normalizeMapLookup(_daftarLokasi);
    _stationsBounds = computeStationsBounds(_daftarLokasi);
    _mapCuacaAktif = normalizeMapLookup(mapCuacaJamAktif);

    const opts = options || {};
    const activeId = opts.activeLocationId || null;
    const hanyaAman = Boolean(opts.hanyaAman);
    const batasSkor = typeof opts.batasSkor === 'number' ? opts.batasSkor : 75;

    _layerMarker.clearLayers();
    _markerById = {};

    for (let i = 0; i < _daftarLokasi.length; i += 1) {
      const loc = _daftarLokasi[i];
      const entry = skorByLokasi ? skorByLokasi[loc.id_lokasi] : null;
      const obs = (entry && entry.obs) || _mapCuacaAktif[loc.id_lokasi] || null;
      const hasil = entry && entry.hasil ? entry.hasil : null;

      const skor = hasil ? hasil.skor : 0;
      const warna = hasil ? hasil.warna : '#475569';
      const kategori = hasil ? hasil.kategori : '—';
      const isSelected = loc.id_lokasi === activeId;
      const isDimmed = hanyaAman && skor < batasSkor;

      const badge = createEl('div', 'meteo-pin', String(skor));
      badge.style.backgroundColor = isDimmed ? '#94A3B8' : warna;
      if (isSelected) badge.classList.add('is-selected');
      if (isDimmed) badge.classList.add('is-dimmed');

      const icon = L.divIcon({
        html: badge,
        className: 'meteo-pin-wrapper',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([loc.lat_dd, loc.lon_dd], {
        icon,
        zIndexOffset: isSelected ? 700 : 400,
        title: `${loc.nama_lokasi} (${skor} — ${kategori})`,
      });

      // Tooltip stasiun (100% DOM murni tanpa innerHTML)
      const tip = createEl('div', 'map-tooltip-card');
      tip.appendChild(createEl('strong', null, `${loc.nama_lokasi} (${loc.nama_kecamatan})`));
      tip.appendChild(
        createEl('div', 'map-tooltip-mono', `Skor ${skor}/100 · ${kategori}`)
      );
      if (obs) {
        tip.appendChild(
          createEl(
            'div',
            'map-tooltip-mono',
            `${Number(obs.suhu_c).toFixed(1)} °C · Hujan ${Number(obs.hujan_mm).toFixed(1)} mm/j · Angin ${Number(obs.kec_angin_ms).toFixed(1)} m/s`
          )
        );
      }
      marker.bindTooltip(tip, { direction: 'top', offset: [0, -14] });

      marker.on('click', function (ev) {
        L.DomEvent.stopPropagation(ev);
        emitCoordCallback(loc.lat_dd, loc.lon_dd, loc.nama_lokasi);

        if (_isMeasuringRoute) {
          handleRoutePointSelection({
            id_lokasi: loc.id_lokasi,
            nama_lokasi: loc.nama_lokasi,
            lat_dd: loc.lat_dd,
            lon_dd: loc.lon_dd,
          });
          return;
        }
        if (typeof _callbacks.onSelectLokasi === 'function') {
          _callbacks.onSelectLokasi(loc.id_lokasi);
        }
      });

      marker.addTo(_layerMarker);
      _markerById[loc.id_lokasi] = marker;
    }
  }

  function resolveZoneFillColor(tingkatRisiko, hujanVal) {
    if (tingkatRisiko === 'Tinggi' || hujanVal >= 6.0) return '#DC2626';
    if (tingkatRisiko === 'Sedang' || hujanVal >= 1.0) return '#C27803';
    return '#15803D';
  }

  /**
   * Layer 2: Merender Choropleth GeoJSON 8 kecamatan dengan warna kalem & tooltip detail.
   */
  function renderZonaChoropleth(zonaGeoJson, statsByZona) {
    if (!_layerZona || !zonaGeoJson) return;
    _layerZona.clearLayers();
    _zonaGeoLayer = null;

    const geoLayer = L.geoJSON(zonaGeoJson, {
      style: function (feature) {
        const props = (feature && feature.properties) || {};
        const live = statsByZona && statsByZona[props.id_zona] ? statsByZona[props.id_zona] : null;
        const hujan = live ? Number(live.hujanRata) : Number(props.hujan_rata_16_mm || 0);
        const risiko = live ? live.tingkatRisiko : props.tingkat_risiko || 'Rendah';

        if (isRasterActive()) {
          return {
            color: '#3C556E',
            weight: 1.1,
            opacity: 0.78,
            dashArray: '3 3',
            fillColor: resolveZoneFillColor(risiko, hujan),
            fillOpacity: 0,
          };
        }

        return {
          color: '#3C556E',
          weight: 1.2,
          opacity: 0.78,
          dashArray: null,
          fillColor: resolveZoneFillColor(risiko, hujan),
          fillOpacity: 0.22,
        };
      },
      onEachFeature: function (feature, layer) {
        const props = (feature && feature.properties) || {};
        const live = statsByZona && statsByZona[props.id_zona] ? statsByZona[props.id_zona] : null;
        const hujan = live ? Number(live.hujanRata) : Number(props.hujan_rata_16_mm || 0);
        const suhu = live ? Number(live.suhuRata) : Number(props.suhu_rata_16_c || 0);
        const risiko = live ? live.tingkatRisiko : props.tingkat_risiko || 'Rendah';
        const luas = Number(props.luas_km2 || 0);

        const tip = createEl('div', 'map-tooltip-card');
        tip.appendChild(createEl('strong', null, `Kec. ${props.nama_kecamatan || props.id_zona}`));
        tip.appendChild(createEl('div', 'map-tooltip-mono', `Luas: ${luas.toFixed(2)} km² · Risiko: ${risiko}`));
        tip.appendChild(
          createEl('div', 'map-tooltip-mono', `Hujan rerata: ${hujan.toFixed(1)} mm/jam · Suhu: ${suhu.toFixed(1)} °C`)
        );
        layer.bindTooltip(tip, { sticky: true });

        layer.on('mouseover', function () {
          if (isRasterActive()) {
            layer.setStyle({ fillOpacity: 0, weight: 1.8, opacity: 0.95 });
          } else {
            layer.setStyle({ fillOpacity: 0.38, weight: 1.8 });
          }
        });
        layer.on('mouseout', function () {
          geoLayer.resetStyle(layer);
        });
      },
    });

    _zonaGeoLayer = geoLayer;
    geoLayer.addTo(_layerZona);
    if (typeof geoLayer.bringToBack === 'function') {
      geoLayer.bringToBack();
    }
  }

  /**
   * Layer 3: Dual Raster Overlay (IDW Curah Hujan & LST Suhu Permukaan via L.imageOverlay).
   */
  function setRasterMeta(rasterMeta) {
    _rasterMeta = rasterMeta || null;
  }

  function setRasterLayer(jenis, opacity) {
    if (!_map || !_layerRaster) return;
    _activeRasterKey = jenis || 'none';
    if (typeof opacity === 'number' && Number.isFinite(opacity)) {
      _activeRasterOpacity = Math.max(0, Math.min(1, opacity));
    }

    _layerRaster.clearLayers();
    _activeRasterOverlay = null;

    if (_activeRasterKey === 'none' || !_rasterMeta || !_rasterMeta.layers) {
      if (_map.hasLayer(_layerRaster)) {
        _map.removeLayer(_layerRaster);
      }
      syncZonaRasterStyle();
      return;
    }

    const layerInfo = _rasterMeta.layers[_activeRasterKey];
    if (!layerInfo || !layerInfo.url || !layerInfo.bounds) {
      if (_map.hasLayer(_layerRaster)) {
        _map.removeLayer(_layerRaster);
      }
      syncZonaRasterStyle();
      return;
    }

    const useOpacity =
      typeof opacity === 'number' && Number.isFinite(opacity)
        ? _activeRasterOpacity
        : typeof layerInfo.opacity_default === 'number'
        ? layerInfo.opacity_default
        : 0.72;
    _activeRasterOpacity = useOpacity;

    _activeRasterOverlay = L.imageOverlay(layerInfo.url, layerInfo.bounds, {
      opacity: _activeRasterOpacity,
      interactive: false,
      alt: layerInfo.label || _activeRasterKey,
    });

    _activeRasterOverlay.addTo(_layerRaster);
    if (!_map.hasLayer(_layerRaster)) {
      _layerRaster.addTo(_map);
    }
    syncZonaRasterStyle();
  }

  function setRasterOpacity(opacity) {
    const clamped = Math.max(0, Math.min(1, Number(opacity)));
    if (!Number.isFinite(clamped)) return;
    _activeRasterOpacity = clamped;
    if (_activeRasterOverlay && typeof _activeRasterOverlay.setOpacity === 'function') {
      _activeRasterOverlay.setOpacity(_activeRasterOpacity);
    }
  }

  /**
   * Layer 4A: Menggambar Buffer Hujan radius 2 km untuk setiap titik dengan hujan_mm >= 5.
   */
  function renderBufferHujan(daftarLokasi, mapCuacaJamAktif, thresholdMm) {
    if (!_bufferCirclesGroup) return 0;
    const lokasiArr = Array.isArray(daftarLokasi) ? daftarLokasi : _daftarLokasi;
    const obsMap = normalizeMapLookup(mapCuacaJamAktif);
    _mapCuacaAktif = obsMap;
    const minRain = typeof thresholdMm === 'number' ? thresholdMm : 5.0;

    _bufferCirclesGroup.clearLayers();
    let count = 0;

    for (let i = 0; i < lokasiArr.length; i += 1) {
      const loc = lokasiArr[i];
      const obs = obsMap[loc.id_lokasi];
      if (!obs || Number(obs.hujan_mm) < minRain) continue;

      const circle = L.circle([loc.lat_dd, loc.lon_dd], {
        radius: 2000,
        color: '#DC2626',
        weight: 1.8,
        dashArray: '5 5',
        fillColor: '#DC2626',
        fillOpacity: 0.11,
        interactive: false,
      });
      circle.addTo(_bufferCirclesGroup);
      count += 1;
    }

    return count;
  }

  /**
   * Layer 4B: Mengaktifkan/mematikan Mode Ukur Jarak Rute (crosshair + 2 klik titik A/B).
   */
  function setModeUkurRute(aktif) {
    _isMeasuringRoute = Boolean(aktif);
    if (_map) {
      const container = _map.getContainer();
      if (container) {
        container.classList.toggle('is-measuring-route', _isMeasuringRoute);
      }
      if (_isMeasuringRoute && _layerBuffer && !_map.hasLayer(_layerBuffer)) {
        _layerBuffer.addTo(_map);
      }
    }
    if (!_isMeasuringRoute) {
      clearRute();
    }
    return _isMeasuringRoute;
  }

  function clearRute() {
    _routePointA = null;
    _routePointB = null;
    if (_routeOverlayGroup) {
      _routeOverlayGroup.clearLayers();
    }
    if (typeof _callbacks.onRouteCleared === 'function') {
      _callbacks.onRouteCleared();
    }
  }

  /**
   * Merender marker laporan cuaca warga (#0284C7 berlian, offset deterministik)
   * dengan konten popup 100% aman XSS (createElement + textContent, 0 innerHTML).
   */
  function renderMarkerLaporan(daftarLaporan, mapLokasi) {
    if (!_layerLaporan) return;
    _layerLaporan.clearLayers();

    const locMap = normalizeMapLookup(mapLokasi || _daftarLokasi);
    const allLocs = Object.values(locMap);
    const reports = Array.isArray(daftarLaporan) ? daftarLaporan : [];
    const perStationCounter = {};
    const placedCoords = [];
    const candidateAngles = [155, 25, 205, 335, 115, 245, 70, 290];

    for (let i = 0; i < reports.length; i += 1) {
      const rep = reports[i];
      const loc = locMap[rep.id_lokasi];
      if (!loc) continue;

      const seq = perStationCounter[rep.id_lokasi] || 0;
      perStationCounter[rep.id_lokasi] = seq + 1;

      // Pilih azimut bebas tabrakan (~42 px pada zoom 12) terhadap seluruh marker stasiun & pin lain
      const radiusDeg = 0.0145 + Math.floor(seq / 4) * 0.0045;
      let bestLat = Number(loc.lat_dd) + radiusDeg;
      let bestLon = Number(loc.lon_dd) + radiusDeg;
      let bestMinDist2 = -1;

      for (let a = 0; a < candidateAngles.length; a += 1) {
        const deg = candidateAngles[(a + seq) % candidateAngles.length] + seq * 14;
        const rad = (deg * Math.PI) / 180;
        const candLat = Number(loc.lat_dd) + Math.sin(rad) * radiusDeg;
        const candLon = Number(loc.lon_dd) + Math.cos(rad) * radiusDeg;

        let minDist2 = Infinity;
        for (let s = 0; s < allLocs.length; s += 1) {
          const dLat = candLat - Number(allLocs[s].lat_dd);
          const dLon = candLon - Number(allLocs[s].lon_dd);
          const d2 = dLat * dLat + dLon * dLon;
          if (d2 < minDist2) minDist2 = d2;
        }
        for (let p = 0; p < placedCoords.length; p += 1) {
          const dLat = candLat - placedCoords[p][0];
          const dLon = candLon - placedCoords[p][1];
          const d2 = (dLat * dLat + dLon * dLon) * 1.8;
          if (d2 < minDist2) minDist2 = d2;
        }
        if (minDist2 > bestMinDist2) {
          bestMinDist2 = minDist2;
          bestLat = candLat;
          bestLon = candLon;
        }
      }
      const latOffset = bestLat;
      const lonOffset = bestLon;
      placedCoords.push([latOffset, lonOffset]);

      const diamondEl = createEl('div', 'citizen-diamond-pin');
      const icon = L.divIcon({
        html: diamondEl,
        className: 'citizen-pin-wrapper',
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });

      // Bangun isi popup sepenuhnya lewat DOM API aman XSS (tanpa innerHTML)
      const popupWrap = createEl('div');
      popupWrap.appendChild(
        createEl('p', 'citizen-popup-title', `${rep.kondisi} — ${loc.nama_lokasi}`)
      );
      const isUserReport = rep.sumber === 'warga' || Number(rep.id_laporan) > 5;
      popupWrap.appendChild(
        createEl(
          'p',
          'citizen-popup-meta',
          `Pelapor: ${rep.nama_pelapor} · ${formatWaktuSingkat(rep.waktu_lapor, isUserReport)}`
        )
      );
      popupWrap.appendChild(
        createEl('p', 'citizen-popup-note', rep.catatan || 'Tidak ada catatan tambahan.')
      );

      const marker = L.marker([latOffset, lonOffset], {
        icon,
        zIndexOffset: 280,
        title: `Laporan warga: ${rep.kondisi} di ${loc.nama_lokasi}`,
      });
      marker.bindPopup(popupWrap, { maxWidth: 260 });
      marker.addTo(_layerLaporan);
    }
  }

  /**
   * 4. Utilitas sinkronisasi viewport peta.
   */
  function focusLokasi(idLokasi) {
    if (!_map) return;
    const loc = _lokasiById[idLokasi];
    if (!loc) return;
    _isOverviewFramed = false;
    _map.flyTo([loc.lat_dd, loc.lon_dd], 13, { duration: 0.55 });
  }

  function resetView(animate) {
    if (!_map) return;
    const bounds = _stationsBounds || L.latLngBounds(DEFAULT_STATION_BOUNDS);
    const shouldAnimate = animate !== false;
    const fitOpts = Object.assign(
      { animate: shouldAnimate, duration: 0.55 },
      getFitBoundsOptions()
    );
    _isOverviewFramed = true;
    _isProgrammaticMove = true;
    if (shouldAnimate) {
      _map.once('moveend', function () {
        _isProgrammaticMove = false;
      });
    }
    _map.fitBounds(bounds, fitOpts);
    if (!shouldAnimate) {
      _isProgrammaticMove = false;
    }
  }

  function invalidateSize() {
    if (!_map) return;
    _map.invalidateSize({ animate: false });
  }

  function getMap() {
    return _map;
  }

  root.MeteoMap = {
    init,
    renderMarkers,
    renderZonaChoropleth,
    setRasterMeta,
    setRasterLayer,
    setRasterOpacity,
    renderBufferHujan,
    setModeUkurRute,
    clearRute,
    renderMarkerLaporan,
    focusLokasi,
    resetView,
    invalidateSize,
    getMap,
  };
})(typeof window !== 'undefined' ? window : globalThis);
