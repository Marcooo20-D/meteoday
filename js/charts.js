(function (root) {
  'use strict';

  const FONT_SANS = "'General Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const FONT_MONO = "'JetBrains Mono', ui-monospace, monospace";

  const COLOR = Object.freeze({
    ink: '#0D2235',
    axis: '#3C556E',
    muted: '#5A748E',
    grid: '#E3EFF9',
    border: '#B9D7EE',
    suhu: '#0B6EC4',
    white: '#FFFFFF',
    surface: '#FBFDFF',
    hujan: 'rgba(56, 189, 248, 0.45)',
    hujanAktif: '#0284C7',
    scarlet: '#DC2626',
    activeLine: 'rgba(220, 38, 38, 0.45)',
    radarFill: 'rgba(11, 110, 196, 0.15)',
    ideal: '#15803D',
    waspada: '#C27803',
    waspadaDonat: '#D97706',
    bahaya: '#DC2626',
  });

  const ACTIVITY_ORDER = Object.freeze(['olahraga', 'motor', 'jemur', 'wisata', 'lapangan']);
  const ACTIVITY_LABELS = Object.freeze(['Olahraga', 'Motor', 'Jemur', 'Wisata', 'Lapangan']);
  const DEFAULT_DAY_LABELS = Object.freeze(['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']);

  const HEATMAP_CLASSES = Object.freeze([
    { id: 'k0', label: '0', color: '#EDF6FD', text: '#3C556E' },
    { id: 'k1', label: '0.1–2', color: '#93C5FD', text: '#0D2235' },
    { id: 'k2', label: '2–5', color: '#2563EB', text: '#FFFFFF' },
    { id: 'k3', label: '5–10', color: '#5B21B6', text: '#FFFFFF' },
    { id: 'k4', label: '>10', color: '#991B1B', text: '#FFFFFF' },
  ]);

  const HOUR_LABELS = Object.freeze(
    Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))
  );

  const _charts = { combo: null, radar: null, donut: null };
  let _comboSeries = new Array(24).fill(null);
  let _comboActiveIndex = 0;
  let _radarMeta = [];
  let _donutState = {
    ideal: 0,
    waspada: 0,
    tidak: 0,
    total: 1,
    valueText: '0j',
    subText: 'IDEAL',
    valueColor: COLOR.ink,
  };
  let _defaultsApplied = false;

  function num(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function byId(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function setText(id, text) {
    const el = byId(id);
    if (el) el.textContent = String(text);
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function statusColorFromSkor(skor) {
    if (skor >= 75) return COLOR.ideal;
    if (skor >= 45) return COLOR.waspada;
    return COLOR.bahaya;
  }

  function statusLabelFromSkor(skor) {
    if (skor >= 75) return 'Ideal';
    if (skor >= 45) return 'Waspada';
    return 'Tidak Disarankan';
  }

  function requireChartJs() {
    if (!root.Chart) {
      throw new Error('Chart.js v4 belum dimuat sebelum MeteoCharts dipakai.');
    }
  }

  function applyGlobalDefaults() {
    if (_defaultsApplied) return;
    requireChartJs();
    const D = root.Chart.defaults;
    D.devicePixelRatio = Math.min(
      3,
      Math.max((typeof root.devicePixelRatio === 'number' && root.devicePixelRatio) || 1, 2)
    );
    D.font.family = FONT_SANS;
    D.font.size = 11;
    D.color = COLOR.axis;
    D.borderColor = COLOR.grid;
    D.responsive = true;
    D.maintainAspectRatio = false;
    D.plugins.legend.display = false;
    D.plugins.tooltip.backgroundColor = COLOR.ink;
    D.plugins.tooltip.titleColor = COLOR.white;
    D.plugins.tooltip.bodyColor = '#E2F1FC';
    D.plugins.tooltip.cornerRadius = 4;
    D.plugins.tooltip.padding = 10;
    D.plugins.tooltip.boxPadding = 4;
    D.plugins.tooltip.titleFont = { family: FONT_SANS, size: 12, weight: '600' };
    D.plugins.tooltip.bodyFont = { family: FONT_MONO, size: 11, weight: '400' };
    _defaultsApplied = true;
  }

  function axisTickStyle() {
    return { color: COLOR.axis, font: { family: FONT_MONO, size: 11, weight: '500' } };
  }

  function axisTitle(text) {
    return {
      display: true,
      text,
      color: COLOR.axis,
      font: { family: FONT_MONO, size: 10.5, weight: '600' },
    };
  }

  function upsertChart(key, canvasId, config, onUpdateExisting) {
    const canvas = byId(canvasId);
    if (!canvas) {
      throw new Error(`Elemen kanvas #${canvasId} tidak ditemukan.`);
    }
    applyGlobalDefaults();

    const existing = _charts[key];
    if (existing && existing.canvas === canvas) {
      if (typeof existing.stop === 'function') {
        existing.stop();
      }
      if (typeof existing.setActiveElements === 'function') {
        existing.setActiveElements([]);
      }
      if (existing.tooltip && typeof existing.tooltip.setActiveElements === 'function') {
        existing.tooltip.setActiveElements([], { x: 0, y: 0 });
      }
      existing.data.labels = config.data.labels;
      const nextSets = config.data.datasets;
      if (existing.data.datasets.length === nextSets.length) {
        for (let i = 0; i < nextSets.length; i += 1) {
          Object.assign(existing.data.datasets[i], nextSets[i]);
        }
      } else {
        existing.data.datasets = nextSets;
      }
      if (typeof onUpdateExisting === 'function') {
        onUpdateExisting(existing);
      }
      existing.update('none');
      return existing;
    }

    if (existing && typeof existing.destroy === 'function') {
      existing.destroy();
    }
    _charts[key] = new root.Chart(canvas, config);
    return _charts[key];
  }

  function normalizeObs24(cuaca24Jam) {
    const out = new Array(24).fill(null);
    const list = Array.isArray(cuaca24Jam) ? cuaca24Jam : [];
    for (let i = 0; i < list.length; i += 1) {
      const o = list[i];
      if (!o) continue;
      const jam = Number.isFinite(Number(o.jam)) ? Number(o.jam) : i;
      if (jam >= 0 && jam <= 23) out[jam] = o;
    }
    return out;
  }

  function buildComboTooltipLines(item) {
    const o = _comboSeries[item.dataIndex];
    if (!o) return ['Tidak ada data observasi'];
    const kompas =
      root.MeteoLogic && typeof root.MeteoLogic.arahAnginKeKompas === 'function'
        ? root.MeteoLogic.arahAnginKeKompas(num(o.arah_angin_deg, 0)).kode
        : `${num(o.arah_angin_deg, 0)}°`;
    return [
      `Suhu   : ${num(o.suhu_c, 0).toFixed(1)} °C`,
      `Hujan  : ${num(o.hujan_mm, 0).toFixed(1)} mm/jam`,
      `RH     : ${num(o.rh_pct, 0).toFixed(0)} %`,
      `Angin  : ${num(o.kec_angin_ms, 0).toFixed(1)} m/s · ${kompas}`,
    ];
  }

  const comboActiveHourPlugin = {
    id: 'meteodayActiveHour',
    beforeDatasetsDraw(chart) {
      if (!Number.isFinite(_comboActiveIndex)) return;
      const xScale = chart.scales && chart.scales.x;
      const area = chart.chartArea;
      if (!xScale || !area) return;
      const xRaw = xScale.getPixelForValue(_comboActiveIndex);
      if (!Number.isFinite(xRaw)) return;
      const x = Math.round(xRaw) + 0.5;
      const ctx = chart.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = COLOR.activeLine;
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  function renderGrafikKombinasi(cuaca24Jam, jamAktif) {
    const series = normalizeObs24(cuaca24Jam);
    _comboSeries = series;
    const aktif = Math.max(0, Math.min(23, Math.round(num(jamAktif, 0))));
    _comboActiveIndex = aktif;

    const suhu = series.map((o) => (o ? num(o.suhu_c, null) : null));
    const hujan = series.map((o) => (o ? Math.max(0, num(o.hujan_mm, 0)) : 0));
    const suhuValid = suhu.filter((v) => v !== null);
    const suhuMin = suhuValid.length ? Math.max(10, Math.floor((Math.min(...suhuValid) - 1.8) / 2) * 2) : 16;
    const suhuMax = suhuValid.length ? Math.ceil((Math.max(...suhuValid) + 2.4) / 2) * 2 : 34;
    const hujanMax = Math.max(8, Math.ceil(Math.max(...hujan) * 1.38));

    const isActive = (i) => i === aktif;

    const datasetSuhu = {
      type: 'line',
      label: 'Suhu Udara (°C)',
      data: suhu,
      yAxisID: 'ySuhu',
      order: 1,
      borderColor: COLOR.suhu,
      borderWidth: 2,
      tension: 0.3,
      spanGaps: true,
      fill: false,
      pointRadius: HOUR_LABELS.map((_, i) => (isActive(i) ? 5 : 0)),
      pointHoverRadius: 4,
      pointBackgroundColor: HOUR_LABELS.map((_, i) => (isActive(i) ? COLOR.white : COLOR.suhu)),
      pointBorderColor: HOUR_LABELS.map((_, i) => (isActive(i) ? COLOR.scarlet : COLOR.suhu)),
      pointBorderWidth: HOUR_LABELS.map((_, i) => (isActive(i) ? 2.5 : 0)),
      pointHoverBackgroundColor: COLOR.white,
      pointHoverBorderColor: COLOR.scarlet,
      pointHoverBorderWidth: 2,
    };

    const datasetHujan = {
      type: 'bar',
      label: 'Curah Hujan (mm/jam)',
      data: hujan,
      yAxisID: 'yHujan',
      order: 2,
      backgroundColor: HOUR_LABELS.map((_, i) => (isActive(i) ? COLOR.hujanAktif : COLOR.hujan)),
      borderWidth: 0,
      borderRadius: 2,
      borderSkipped: false,
      maxBarThickness: 16,
      categoryPercentage: 0.82,
      barPercentage: 0.9,
    };

    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      animations: false,
      transitions: {
        active: { animation: { duration: 0 } },
        resize: { animation: { duration: 0 } },
      },
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6, right: 4, bottom: 2, left: 2 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.datasetIndex === 0,
          callbacks: {
            title: (items) => `Jam ${HOUR_LABELS[items[0].dataIndex]}:00 WIB`,
            label: (item) => buildComboTooltipLines(item),
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: COLOR.grid },
          ticks: Object.assign(axisTickStyle(), {
            autoSkip: false,
            maxRotation: 0,
            padding: 4,
            callback: function (value, index) {
              return index % 3 === 0 ? HOUR_LABELS[index] : '';
            },
          }),
          title: axisTitle('Jam (WIB)'),
        },
        ySuhu: {
          type: 'linear',
          position: 'left',
          min: suhuMin,
          max: suhuMax,
          grid: { color: COLOR.grid, drawTicks: false },
          border: { display: false },
          ticks: Object.assign(axisTickStyle(), { maxTicksLimit: 5, padding: 6 }),
          title: axisTitle('°C'),
        },
        yHujan: {
          type: 'linear',
          position: 'right',
          beginAtZero: true,
          max: hujanMax,
          grid: { drawOnChartArea: false, drawTicks: false },
          border: { display: false },
          ticks: Object.assign(axisTickStyle(), { maxTicksLimit: 5, padding: 6 }),
          title: axisTitle('mm/jam'),
        },
      },
    };

    return upsertChart(
      'combo',
      'chartKombinasi',
      {
        type: 'bar',
        data: { labels: HOUR_LABELS.slice(), datasets: [datasetSuhu, datasetHujan] },
        options,
        plugins: [comboActiveHourPlugin],
      },
      function (existing) {
        const opts = (existing.config && existing.config.options) || existing.options;
        if (opts && opts.scales) {
          if (opts.scales.ySuhu) {
            opts.scales.ySuhu.min = suhuMin;
            opts.scales.ySuhu.max = suhuMax;
          }
          if (opts.scales.yHujan) {
            opts.scales.yHujan.max = hujanMax;
          }
        }
      }
    );
  }

  function resolveRadarEntry(skor5Aktivitas, id, index) {
    let raw = null;
    if (Array.isArray(skor5Aktivitas)) {
      raw = skor5Aktivitas[index];
    } else if (skor5Aktivitas && typeof skor5Aktivitas === 'object') {
      raw = skor5Aktivitas[id];
    }
    const skor = Math.max(0, Math.min(100, num(raw && typeof raw === 'object' ? raw.skor : raw, 0)));
    const warna = raw && typeof raw === 'object' && raw.warna ? raw.warna : statusColorFromSkor(skor);
    const kategori =
      raw && typeof raw === 'object' && raw.kategori ? raw.kategori : statusLabelFromSkor(skor);
    return { skor, warna, kategori };
  }

  function renderGrafikRadar(skor5Aktivitas) {
    const entries = ACTIVITY_ORDER.map((id, i) => resolveRadarEntry(skor5Aktivitas, id, i));
    _radarMeta = entries;

    const dataset = {
      label: 'Skor Kelayakan',
      data: entries.map((e) => e.skor),
      borderColor: COLOR.suhu,
      borderWidth: 1.8,
      backgroundColor: COLOR.radarFill,
      pointBackgroundColor: entries.map((e) => e.warna),
      pointBorderColor: COLOR.white,
      pointBorderWidth: 1.5,
      pointRadius: 4,
      pointHoverRadius: 5.5,
      fill: true,
    };

    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      animations: false,
      transitions: {
        active: { animation: { duration: 0 } },
        resize: { animation: { duration: 0 } },
      },
      layout: { padding: 2 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => ACTIVITY_LABELS[items[0].dataIndex],
            label: (item) => {
              const meta = _radarMeta[item.dataIndex] || { kategori: '' };
              return `Skor ${num(item.raw, 0)} / 100 · ${meta.kategori}`;
            },
          },
        },
      },
      scales: {
        r: {
          min: 0,
          max: 100,
          beginAtZero: true,
          ticks: {
            stepSize: 25,
            backdropColor: 'rgba(255,255,255,0.85)',
            showLabelBackdrop: true,
            backdropPadding: 2,
            color: COLOR.axis,
            font: { family: FONT_MONO, size: 9, weight: '500' },
            callback: function (val) {
              return val === 50 || val === 75 || val === 100 ? val : '';
            },
          },
          grid: { color: COLOR.grid },
          angleLines: { color: COLOR.grid },
          pointLabels: {
            color: COLOR.ink,
            padding: 4,
            font: { family: FONT_SANS, size: 10.5, weight: '600' },
          },
        },
      },
    };

    return upsertChart('radar', 'chartRadar', {
      type: 'radar',
      data: { labels: ACTIVITY_LABELS.slice(), datasets: [dataset] },
      options,
    });
  }

  const donutCenterPlugin = {
    id: 'meteodayDonutCenter',
    afterDatasetsDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      const arcs = meta && Array.isArray(meta.data) ? meta.data : [];
      let arc = null;
      for (let i = 0; i < arcs.length; i += 1) {
        if (arcs[i] && Number.isFinite(arcs[i].x) && Number.isFinite(arcs[i].y) && arcs[i].innerRadius > 0) {
          arc = arcs[i];
          break;
        }
      }
      if (!arc && arcs.length > 0) {
        arc = arcs[0];
      }
      const area = chart.chartArea;
      const cx = arc && Number.isFinite(arc.x) ? arc.x : area ? (area.left + area.right) / 2 : 0;
      const cy = arc && Number.isFinite(arc.y) ? arc.y : area ? (area.top + area.bottom) / 2 : 0;
      const fallbackInner = area ? Math.min(area.width, area.height) * 0.35 : 40;
      const inner = arc && arc.innerRadius > 0 ? arc.innerRadius : fallbackInner;
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || inner <= 0) return;

      const ctx = chart.ctx;
      const valueSize = Math.max(16, Math.min(34, Math.round(inner * 0.6)));

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = _donutState.valueColor || COLOR.ink;
      ctx.font = `700 ${valueSize}px ${FONT_MONO}`;
      ctx.fillText(String(_donutState.valueText), cx, cy - 5);

      ctx.fillStyle = COLOR.axis;
      ctx.font = `600 10px ${FONT_MONO}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '1.2px';
      ctx.fillText(String(_donutState.subText), cx, cy + valueSize * 0.5 + 6);
      ctx.restore();
    },
  };

  function renderGrafikDonat(proporsi24Jam) {
    const p = proporsi24Jam || {};
    const ideal = Math.max(0, Math.round(num(p.ideal, 0)));
    const waspada = Math.max(0, Math.round(num(p.waspada, 0)));
    const tidak = Math.max(
      0,
      Math.round(num(p.tidakDisarankan !== undefined ? p.tidakDisarankan : p.tidak_disarankan, 0))
    );
    const total = Math.max(1, ideal + waspada + tidak);

    _donutState = {
      ideal,
      waspada,
      tidak,
      total,
      valueText: `${ideal}j`,
      subText: 'IDEAL',
      valueColor: ideal > 0 ? COLOR.ideal : COLOR.ink,
    };

    const dataset = {
      data: [ideal, waspada, tidak],
      backgroundColor: [COLOR.ideal, COLOR.waspadaDonat, COLOR.bahaya],
      borderColor: COLOR.white,
      borderWidth: 2,
      hoverBorderColor: COLOR.white,
      hoverOffset: 0,
    };

    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      animations: false,
      transitions: {
        active: { animation: { duration: 0 } },
        resize: { animation: { duration: 0 } },
      },
      cutout: '70%',
      layout: { padding: 4 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => {
              const n = num(item.raw, 0);
              return `${item.label}: ${n} jam (${Math.round((n / _donutState.total) * 100)}%)`;
            },
          },
        },
      },
    };

    const summaryEl = byId('donatSummary');
    if (summaryEl) {
      clearNode(summaryEl);
      summaryEl.appendChild(createEl('span', 'donat-stat', `Ideal ${ideal}j`));
      summaryEl.appendChild(createEl('span', 'donat-sep', '·'));
      summaryEl.appendChild(createEl('span', 'donat-stat', `Waspada ${waspada}j`));
      summaryEl.appendChild(createEl('span', 'donat-sep', '·'));
      summaryEl.appendChild(createEl('span', 'donat-stat', `Tidak Disarankan ${tidak}j`));
    }

    return upsertChart('donut', 'chartDonat', {
      type: 'doughnut',
      data: { labels: ['Ideal', 'Waspada', 'Tidak Disarankan'], datasets: [dataset] },
      options,
      plugins: [donutCenterPlugin],
    });
  }

  function kelasHujan(mm) {
    const v = num(mm, 0);
    if (v < 0.1) return HEATMAP_CLASSES[0];
    if (v <= 2) return HEATMAP_CLASSES[1];
    if (v <= 5) return HEATMAP_CLASSES[2];
    if (v <= 10) return HEATMAP_CLASSES[3];
    return HEATMAP_CLASSES[4];
  }

  function renderHeatmapLegend() {
    const legend = byId('heatmapLegend');
    if (!legend) return;
    clearNode(legend);
    for (let i = 0; i < HEATMAP_CLASSES.length; i += 1) {
      const kelas = HEATMAP_CLASSES[i];
      const item = createEl('span', 'hm-legend-item');
      const swatch = createEl('span', 'hm-legend-swatch');
      swatch.style.backgroundColor = kelas.color;
      item.appendChild(swatch);
      const labelText = i === HEATMAP_CLASSES.length - 1 ? `${kelas.label} mm/jam` : kelas.label;
      item.appendChild(createEl('span', null, labelText));
      legend.appendChild(item);
    }
  }

  function renderHeatmapGrid(matriks, hariLabels, activeJam) {
    const grid = byId('heatmapGrid');
    if (!grid) return;
    clearNode(grid);

    const rows = Array.isArray(matriks) ? matriks : [];
    grid.appendChild(createEl('div', 'hm-corner', 'Hari'));
    for (let h = 0; h < 24; h += 1) {
      const hourEl = createEl('div', 'hm-hour-label', HOUR_LABELS[h]);
      if (h === activeJam) hourEl.classList.add('is-active-hour-head');
      grid.appendChild(hourEl);
    }

    for (let d = 0; d < 7; d += 1) {
      const hari = hariLabels[d] || DEFAULT_DAY_LABELS[d];
      const baris = Array.isArray(rows[d]) ? rows[d] : [];
      grid.appendChild(createEl('div', 'hm-day-label', hari));

      for (let h = 0; h < 24; h += 1) {
        const nilai = Math.max(0, num(baris[h], 0));
        const kelas = kelasHujan(nilai);
        const cell = createEl('div', 'hm-cell');
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('data-kelas', kelas.id);
        cell.setAttribute(
          'title',
          `${hari}, ${HOUR_LABELS[h]}:00 WIB — ${nilai.toFixed(2)} mm/jam (${kelas.label} mm/jam)`
        );
        cell.style.backgroundColor = kelas.color;
        cell.style.color = kelas.text;
        if (h === activeJam) cell.classList.add('is-active-hour');
        cell.appendChild(createEl('span', 'hm-val', nilai < 0.05 ? '0' : nilai.toFixed(1)));
        grid.appendChild(cell);
      }
    }
  }

  function renderPanelAnalis(lokasiObj, heatmapLokasi, options) {
    const opts = options || {};
    const loc = lokasiObj || {};
    const nama = loc.nama_lokasi || 'Stasiun';
    const elev = Number.isFinite(Number(loc.elevasi_m)) ? Number(loc.elevasi_m) : '—';

    setText('analisStationTitle', nama);

    const imgWindrose = byId('imgWindrose');
    if (imgWindrose) {
      if (loc.img_windrose && imgWindrose.getAttribute('src') !== loc.img_windrose) {
        imgWindrose.setAttribute('src', loc.img_windrose);
      }
      imgWindrose.alt = `Windrose arah dan kecepatan angin ${nama} (${elev} mdpl), 7 hari`;
    }
    const imgBoxplot = byId('imgBoxplot');
    if (imgBoxplot) {
      if (loc.img_boxplot && imgBoxplot.getAttribute('src') !== loc.img_boxplot) {
        imgBoxplot.setAttribute('src', loc.img_boxplot);
      }
      imgBoxplot.alt = `Boxplot sebaran suhu diurnal ${nama} (${elev} mdpl), 7 hari`;
    }

    setText(
      'captionWindrose',
      `${nama} (${elev} mdpl) · Frekuensi 8 arah asal & 4 kelas kecepatan angin selama 7 hari.`
    );
    setText(
      'captionBoxplot',
      `${nama} (${elev} mdpl) · Sebaran kuartil & median suhu udara per blok 3 jam selama 7 hari.`
    );

    let matriks = heatmapLokasi;
    if (matriks && !Array.isArray(matriks) && Array.isArray(matriks.matriks)) {
      matriks = matriks.matriks;
    }
    const hariLabels = Array.isArray(opts.hariLabels) ? opts.hariLabels : DEFAULT_DAY_LABELS;
    const activeJam = Number.isFinite(Number(opts.activeJam)) ? Number(opts.activeJam) : -1;

    renderHeatmapLegend();
    renderHeatmapGrid(matriks, hariLabels, activeJam);

    const grid = byId('heatmapGrid');
    const scrollWrap = grid && grid.parentElement;
    if (scrollWrap && activeJam >= 0 && scrollWrap.scrollWidth > scrollWrap.clientWidth + 12) {
      const ratio = activeJam / 23;
      scrollWrap.scrollLeft = Math.max(
        0,
        Math.round(ratio * (scrollWrap.scrollWidth - scrollWrap.clientWidth))
      );
    }
  }

  function destroyAll() {
    const keys = Object.keys(_charts);
    for (let i = 0; i < keys.length; i += 1) {
      const chart = _charts[keys[i]];
      if (chart && typeof chart.destroy === 'function') chart.destroy();
      _charts[keys[i]] = null;
    }
  }

  const api = {
    renderGrafikKombinasi,
    renderGrafikRadar,
    renderGrafikDonat,
    renderPanelAnalis,
    destroyAll,
    HEATMAP_CLASSES,
  };

  root.MeteoCharts = api;
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
