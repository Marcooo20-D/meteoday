/**
 * METEODAY — Mesin Logika Aktivitas & Utilitas Geospasial (window.MeteoLogic)
 * ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026) — Kelompok 8
 *
 * Materi:
 *   - Minggu 03: Sistem Koordinat & Konversi Presisi DD ke DMS (carry-over guard 60")
 *   - Minggu 04: Analisis Spasial (Jarak Haversine, Evaluasi Buffer Rute 2 km)
 *   - Minggu 09: Percabangan if-else & Operator Logika (&&, ||), Array.filter()
 *
 * Mendukung Browser (window.MeteoLogic) dan Node.js (module.exports) tanpa akses DOM.
 * Kontrak antarmuka publik: .agent/rules/02-contracts.md
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MeteoLogic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ACTIVITIES = Object.freeze(['olahraga', 'motor', 'jemur', 'wisata', 'lapangan']);

  const STATUS_COLORS = Object.freeze({
    ideal: '#15803D',
    waspada: '#C27803',
    tidak_disarankan: '#DC2626',
  });

  const STATUS_TOKENS = Object.freeze({
    ideal: {
      status: 'ideal',
      kategori: 'Ideal',
      warna: '#15803D',
      bg: '#FFFFFF',
      border: '#15803D',
      minSkor: 75,
      maxSkor: 100,
    },
    waspada: {
      status: 'waspada',
      kategori: 'Waspada',
      warna: '#C27803',
      bg: '#FFFFFF',
      border: '#C27803',
      minSkor: 45,
      maxSkor: 74,
    },
    tidak_disarankan: {
      status: 'tidak_disarankan',
      kategori: 'Tidak Disarankan',
      warna: '#DC2626',
      bg: '#DC2626',
      border: '#B91C1C',
      minSkor: 0,
      maxSkor: 44,
    },
  });

  const VALID_LAPORAN_KONDISI = Object.freeze([
    'Cerah',
    'Berawan',
    'Gerimis',
    'Hujan Lebat',
    'Angin Kencang',
    'Genangan',
  ]);

  // Fallback default identik Tabel 2 Laporan ME3105 & data/aturan.json
  const DEFAULT_ATURAN = Object.freeze({
    kategori_skor: { ideal_min: 75, waspada_min: 45 },
    aktivitas: [
      {
        id_aktivitas: 'olahraga',
        nama_aktivitas: 'Olahraga Luar Ruang (Jogging / Sepeda)',
        hujan_ideal_max: 0.0,
        hujan_waspada_max: 2.0,
        suhu_ideal_min: 18.0,
        suhu_ideal_max: 27.0,
        suhu_waspada_min: 15.0,
        suhu_waspada_max: 31.0,
        rh_ideal_max: 85.0,
        rh_waspada_max: 92.0,
        angin_ideal_min: null,
        angin_ideal_max: null,
        angin_waspada_max: null,
        catatan_bahaya:
          'Hujan > 2 mm/jam atau suhu > 31 °C. Penalti tambahan apabila kelembapan relatif sangat tinggi (> 85%).',
      },
      {
        id_aktivitas: 'motor',
        nama_aktivitas: 'Komuter Sepeda Motor',
        hujan_ideal_max: 1.0,
        hujan_waspada_max: 5.0,
        suhu_ideal_min: null,
        suhu_ideal_max: null,
        suhu_waspada_min: null,
        suhu_waspada_max: null,
        rh_ideal_max: null,
        rh_waspada_max: null,
        angin_ideal_min: 0.0,
        angin_ideal_max: 6.0,
        angin_waspada_max: 10.0,
        catatan_bahaya:
          'Hujan > 5 mm/jam atau angin > 10 m/s. Wajib mengenakan jas hujan dan waspadai angin kencang serta jalan licin.',
      },
      {
        id_aktivitas: 'jemur',
        nama_aktivitas: 'Menjemur Pakaian',
        hujan_ideal_max: 0.0,
        hujan_waspada_max: 0.5,
        suhu_ideal_min: null,
        suhu_ideal_max: null,
        suhu_waspada_min: null,
        suhu_waspada_max: null,
        rh_ideal_max: 70.0,
        rh_waspada_max: 82.0,
        angin_ideal_min: 2.0,
        angin_ideal_max: 5.0,
        angin_waspada_max: 8.0,
        catatan_bahaya:
          'Hujan > 0,5 mm/jam atau kelembapan > 82%. Prioritas utama pada rendahnya kelembapan dan tiadanya hujan.',
      },
      {
        id_aktivitas: 'wisata',
        nama_aktivitas: 'Wisata dan Nongkrong Outdoor',
        hujan_ideal_max: 0.0,
        hujan_waspada_max: 2.0,
        suhu_ideal_min: 20.0,
        suhu_ideal_max: 28.0,
        suhu_waspada_min: 17.0,
        suhu_waspada_max: 30.0,
        rh_ideal_max: null,
        rh_waspada_max: null,
        angin_ideal_min: 0.0,
        angin_ideal_max: 6.0,
        angin_waspada_max: 9.0,
        catatan_bahaya:
          'Hujan > 2 mm/jam atau angin > 9 m/s. Relevan untuk kawasan Lembang, Dago Atas, Punclut, dan pusat kota.',
      },
      {
        id_aktivitas: 'lapangan',
        nama_aktivitas: 'Kerja Lapangan / Survei',
        hujan_ideal_max: 1.0,
        hujan_waspada_max: 5.0,
        suhu_ideal_min: null,
        suhu_ideal_max: null,
        suhu_waspada_min: null,
        suhu_waspada_max: null,
        rh_ideal_max: null,
        rh_waspada_max: null,
        angin_ideal_min: 0.0,
        angin_ideal_max: 8.0,
        angin_waspada_max: 12.0,
        catatan_bahaya:
          'Hujan > 5 mm/jam atau angin > 12 m/s. Disertai kewaspadaan tinggi terhadap potensi sambaran petir dan gangguan instrumen.',
      },
    ],
  });

  let _aturanAktif = cloneAturan(DEFAULT_ATURAN);

  function cloneAturan(src) {
    return {
      kategori_skor: Object.assign({}, src.kategori_skor || DEFAULT_ATURAN.kategori_skor),
      aktivitas: (src.aktivitas || DEFAULT_ATURAN.aktivitas).map((item) => Object.assign({}, item)),
    };
  }

  /**
   * Memuat konfigurasi ambang batas dari data/aturan.json (array aktivitas atau objek penuh).
   */
  function setAturan(daftarAturan) {
    if (!daftarAturan) {
      _aturanAktif = cloneAturan(DEFAULT_ATURAN);
      return getAturan();
    }
    if (Array.isArray(daftarAturan) && daftarAturan.length > 0) {
      _aturanAktif = cloneAturan({
        kategori_skor: DEFAULT_ATURAN.kategori_skor,
        aktivitas: daftarAturan,
      });
    } else if (
      typeof daftarAturan === 'object' &&
      Array.isArray(daftarAturan.aktivitas) &&
      daftarAturan.aktivitas.length > 0
    ) {
      _aturanAktif = cloneAturan(daftarAturan);
    } else {
      _aturanAktif = cloneAturan(DEFAULT_ATURAN);
    }
    return getAturan();
  }

  function getAturan() {
    return cloneAturan(_aturanAktif);
  }

  function resolveRule(kodeAktivitas, aturanOpsional) {
    const source = aturanOpsional && Array.isArray(aturanOpsional.aktivitas)
      ? aturanOpsional
      : Array.isArray(aturanOpsional)
      ? { aktivitas: aturanOpsional }
      : _aturanAktif;
    const found = source.aktivitas.find((a) => a.id_aktivitas === kodeAktivitas);
    if (found) return found;
    return DEFAULT_ATURAN.aktivitas.find((a) => a.id_aktivitas === kodeAktivitas) || null;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function normalizeObs(dataCuaca) {
    const obs = dataCuaca || {};
    const suhu = Number(obs.suhu_c ?? 24);
    const rh = Number(obs.rh_pct ?? 75);
    const hujan = Math.max(0, Number(obs.hujan_mm ?? 0));
    const angin = Math.max(0, Number(obs.kec_angin_ms ?? obs.angin_ms ?? 2));
    const arah = Number(obs.arah_angin_deg ?? 0);
    let jam = null;
    if (obs.jam !== undefined && obs.jam !== null && Number.isFinite(Number(obs.jam))) {
      jam = ((Math.round(Number(obs.jam)) % 24) + 24) % 24;
    } else if (
      obs.jam_wib !== undefined &&
      obs.jam_wib !== null &&
      Number.isFinite(Number(obs.jam_wib))
    ) {
      jam = ((Math.round(Number(obs.jam_wib)) % 24) + 24) % 24;
    } else if (typeof obs.waktu_wib === 'string' && obs.waktu_wib.includes('T')) {
      const hPart = Number(obs.waktu_wib.split('T')[1].slice(0, 2));
      if (Number.isFinite(hPart)) {
        jam = ((Math.round(hPart) % 24) + 24) % 24;
      }
    }
    return { suhu, rh, hujan, angin, arah, jam };
  }

  function bentukHasil(kodeAktivitas, statusSlug, skorMentah, faktorPenalti, rekomendasi) {
    const token = STATUS_TOKENS[statusSlug];
    const skor = Math.round(clamp(skorMentah, token.minSkor, token.maxSkor));
    const alasan = faktorPenalti.slice();
    return {
      id_aktivitas: kodeAktivitas,
      skor,
      kategori: token.kategori,
      status: token.status,
      label_status: token.kategori,
      warna: token.warna,
      bg: token.bg,
      border: token.border,
      rekomendasi,
      faktorPenalti: alasan,
      alasan,
    };
  }

  function evaluateOlahraga(obs, rule) {
    const hIdeal = rule.hujan_ideal_max ?? 0.0;
    const hWasp = rule.hujan_waspada_max ?? 2.0;
    const tMinIdeal = rule.suhu_ideal_min ?? 18.0;
    const tMaxIdeal = rule.suhu_ideal_max ?? 27.0;
    const tMinWasp = rule.suhu_waspada_min ?? 15.0;
    const tMaxWasp = rule.suhu_waspada_max ?? 31.0;
    const rhIdeal = rule.rh_ideal_max ?? 85.0;
    const rhWasp = rule.rh_waspada_max ?? 92.0;

    let skor = 100;
    const penalti = [];

    if (obs.hujan > hWasp || obs.suhu > tMaxWasp || obs.suhu < tMinWasp) {
      const hasHeavyRain = obs.hujan > hWasp;
      const hasHot = obs.suhu > tMaxWasp;
      const hasCold = obs.suhu < tMinWasp;
      skor -= 60;
      if (hasHeavyRain) {
        skor -= Math.min(22, obs.hujan * 2.2);
        penalti.push(`Curah hujan ${obs.hujan.toFixed(1)} mm/jam (> ${hWasp} mm/jam)`);
      }
      if (hasHot) {
        skor -= (obs.suhu - tMaxWasp) * 6;
        penalti.push(`Suhu udara ${obs.suhu.toFixed(1)} °C melebihi batas nyaman (${tMaxWasp} °C)`);
      } else if (hasCold) {
        skor -= (tMinWasp - obs.suhu) * 5;
        penalti.push(`Suhu udara terlalu dingin (${obs.suhu.toFixed(1)} °C < ${tMinWasp} °C)`);
      }
      if (obs.rh > rhIdeal) {
        skor -= 12;
        penalti.push(`Penalti tambahan kelembapan sangat tinggi (${obs.rh.toFixed(0)}% > ${rhIdeal}%)`);
      }

      let rek;
      if (hasHeavyRain && hasHot) {
        rek =
          'Tunda olahraga luar ruang; hujan sedang–lebat disertai suhu tinggi meningkatkan risiko terpeleset dan kelelahan termal.';
      } else if (hasHeavyRain && hasCold) {
        rek =
          'Tunda jogging atau bersepeda; hujan sedang–lebat dan udara dingin membuat lintasan licin serta menurunkan kenyamanan tubuh.';
      } else if (hasHeavyRain) {
        rek =
          'Tunda jogging atau bersepeda di ruang terbuka karena hujan sedang–lebat membuat lintasan licin.';
      } else if (hasHot) {
        rek =
          'Tunda olahraga intens di luar ruang akibat suhu terlalu terik; pindahkan latihan ke fasilitas indoor atau geser ke pagi hari.';
      } else {
        rek =
          'Tunda olahraga luar ruang karena suhu terlalu dingin; lakukan pemanasan menyeluruh atau berlatih di dalam ruang.';
      }
      return bentukHasil('olahraga', 'tidak_disarankan', skor, penalti, rek);
    } else if (
      obs.hujan <= hIdeal &&
      obs.suhu >= tMinIdeal &&
      obs.suhu <= tMaxIdeal &&
      obs.rh <= rhIdeal
    ) {
      if (obs.rh >= 78) {
        skor -= Math.round((obs.rh - 78) * 1.1);
        penalti.push(`Kelembapan mulai meningkat (${obs.rh.toFixed(0)}%)`);
      }
      if (obs.suhu > 25.5) {
        skor -= Math.round((obs.suhu - 25.5) * 4);
      }
      return bentukHasil(
        'olahraga',
        'ideal',
        skor,
        penalti,
        'Kondisi kering dengan suhu sejuk–nyaman untuk jogging, lari, maupun bersepeda.'
      );
    } else {
      const hasRain = obs.hujan > hIdeal && obs.hujan <= hWasp;
      const hasWarm = obs.suhu > tMaxIdeal && obs.suhu <= tMaxWasp;
      const hasCool = obs.suhu >= tMinWasp && obs.suhu < tMinIdeal;
      const hasHumid = obs.rh > rhIdeal;

      skor -= 30;
      if (hasRain) {
        skor -= obs.hujan * 8;
        penalti.push(`Gerimis ringan ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (hasWarm) {
        skor -= (obs.suhu - tMaxIdeal) * 4;
        penalti.push(`Suhu hangat ${obs.suhu.toFixed(1)} °C`);
      } else if (hasCool) {
        skor -= (tMinIdeal - obs.suhu) * 4;
        penalti.push(`Suhu cukup dingin ${obs.suhu.toFixed(1)} °C`);
      }
      if (hasHumid) {
        if (obs.rh > rhWasp) {
          skor -= 16;
          penalti.push(`Kelembapan sangat jenuh (${obs.rh.toFixed(0)}% > ${rhWasp}%)`);
        } else {
          skor -= 10;
          penalti.push(`Kelembapan tinggi (${obs.rh.toFixed(0)}% > ${rhIdeal}%)`);
        }
      }

      let rek;
      if (hasRain && (hasWarm || hasHumid)) {
        rek =
          'Olahraga ringan masih memungkinkan; waspadai gerimis yang membuat lintasan licin, kurangi intensitas, dan jaga hidrasi.';
      } else if (hasRain && hasCool) {
        rek =
          'Olahraga ringan masih memungkinkan; kenakan jaket tipis tahan air menghadapi gerimis serta udara sejuk dan perhatikan pijakan.';
      } else if (hasRain) {
        rek =
          'Gerimis ringan teramati; kurangi kecepatan di permukaan basah dan gunakan jaket tipis tahan air bila tetap berolahraga.';
      } else if (hasWarm && hasHumid) {
        rek =
          'Cuaca kering namun udara hangat dan lembap; perbanyak hidrasi, pilih jalur berteduh, dan kurangi intensitas latihan.';
      } else if (hasWarm) {
        rek =
          'Cuaca kering namun suhu siang cukup hangat; jaga hidrasi, gunakan pelindung surya, dan pilih jalur berteduh.';
      } else if (hasCool && hasHumid) {
        rek =
          'Cuaca kering dengan udara sejuk–dingin dan lembap; perpanjang pemanasan serta kenakan pakaian berlapis ringan.';
      } else if (hasCool) {
        rek =
          'Cuaca kering namun udara terasa cukup dingin; lakukan pemanasan bertahap dan kenakan jaket ringan.';
      } else if (hasHumid) {
        rek =
          'Cuaca kering namun kelembapan udara tinggi; atur tempo napas, jaga hidrasi, dan hindari latihan berintensitas tinggi.';
      } else {
        rek = 'Olahraga ringan masih memungkinkan dengan penyesuaian tempo dan hidrasi.';
      }

      return bentukHasil('olahraga', 'waspada', skor, penalti, rek);
    }
  }

  function evaluateMotor(obs, rule) {
    const hIdeal = rule.hujan_ideal_max ?? 1.0;
    const hWasp = rule.hujan_waspada_max ?? 5.0;
    const wIdeal = rule.angin_ideal_max ?? 6.0;
    const wWasp = rule.angin_waspada_max ?? 10.0;

    let skor = 100;
    const penalti = [];

    if (obs.hujan > hWasp || obs.angin > wWasp) {
      const hasHeavyRain = obs.hujan > hWasp;
      const hasStrongWind = obs.angin > wWasp;
      skor -= 62;
      if (hasHeavyRain) {
        skor -= Math.min(25, (obs.hujan - hWasp) * 2.5);
        penalti.push(`Hujan lebat ${obs.hujan.toFixed(1)} mm/jam (> ${hWasp} mm/jam)`);
      }
      if (hasStrongWind) {
        skor -= (obs.angin - wWasp) * 4;
        penalti.push(`Angin kencang ${obs.angin.toFixed(1)} m/s (> ${wWasp} m/s)`);
      }

      let rek;
      if (hasHeavyRain && hasStrongWind) {
        rek =
          'Hujan lebat disertai angin kencang menurunkan jarak pandang dan kestabilan motor; tunda perjalanan atau kenakan jas hujan setelan.';
      } else if (hasHeavyRain) {
        rek =
          'Hujan lebat membuat jalan licin dan jarak pandang terbatas; kenakan jas hujan setelan pas badan atau tunda perjalanan.';
      } else {
        rek =
          'Embusan angin kencang berisiko menggoyangkan laju sepeda motor; kurangi kecepatan dan waspadai dahan rawan tumbang.';
      }
      return bentukHasil('motor', 'tidak_disarankan', skor, penalti, rek);
    } else if (obs.hujan < hIdeal && obs.angin < wIdeal) {
      skor -= Math.round(obs.hujan * 10 + obs.angin * 2.2);
      if (obs.hujan >= 0.3) {
        penalti.push(`Gerimis sangat tipis ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (obs.angin >= 4.5) {
        penalti.push(`Angin berembus ${obs.angin.toFixed(1)} m/s`);
      }
      return bentukHasil(
        'motor',
        'ideal',
        skor,
        penalti,
        'Jarak pandang baik dan permukaan jalan relatif kering untuk komuter sepeda motor.'
      );
    } else {
      const hasRain = obs.hujan >= hIdeal && obs.hujan <= hWasp;
      const hasWind = obs.angin >= wIdeal && obs.angin <= wWasp;
      skor -= 30;
      if (hasRain) {
        skor -= obs.hujan * 4.5;
        penalti.push(`Hujan ringan–sedang ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (hasWind) {
        skor -= (obs.angin - wIdeal) * 3.5;
        penalti.push(`Angin cukup kuat ${obs.angin.toFixed(1)} m/s`);
      }

      let rek;
      if (hasRain && hasWind) {
        rek =
          'Siapkan jas hujan sebelum berangkat, kurangi kecepatan di jalan basah, dan waspadai embusan angin samping.';
      } else if (hasRain) {
        rek =
          'Permukaan jalan basah akibat hujan ringan–sedang; siapkan jas hujan setelan dan jaga jarak pengereman.';
      } else {
        rek =
          'Cuaca kering namun angin samping cukup kuat; pegang setang dengan stabil dan kurangi kecepatan di jalur terbuka.';
      }
      return bentukHasil('motor', 'waspada', skor, penalti, rek);
    }
  }

  function evaluateJemur(obs, rule) {
    const hIdeal = rule.hujan_ideal_max ?? 0.0;
    const hWasp = rule.hujan_waspada_max ?? 0.5;
    const rhIdeal = rule.rh_ideal_max ?? 70.0;
    const rhWasp = rule.rh_waspada_max ?? 82.0;
    const wMinIdeal = rule.angin_ideal_min ?? 2.0;
    const wMaxIdeal = rule.angin_ideal_max ?? 5.0;
    const wMaxWasp = rule.angin_waspada_max ?? 8.0;

    const hasHour = obs.jam !== null && obs.jam !== undefined;
    const isNight = hasHour && (obs.jam < 6 || obs.jam >= 18);
    const isLowSun = hasHour && (obs.jam === 6 || obs.jam === 17);

    let skor = 100;
    const penalti = [];

    if (obs.hujan > hWasp || obs.rh > rhWasp || obs.angin > wMaxWasp) {
      const hasRain = obs.hujan > hWasp;
      const hasHighRh = obs.rh > rhWasp;
      const hasStrongWind = obs.angin > wMaxWasp;
      skor -= 62;
      if (hasRain) {
        skor -= Math.min(28, (obs.hujan - hWasp) * 4);
        penalti.push(`Curah hujan ${obs.hujan.toFixed(1)} mm/jam (> ${hWasp} mm/jam)`);
      }
      if (hasHighRh) {
        skor -= (obs.rh - rhWasp) * 1.8;
        penalti.push(`Kelembapan udara jenuh (${obs.rh.toFixed(0)}% > ${rhWasp}%)`);
      }
      if (hasStrongWind) {
        skor -= (obs.angin - wMaxWasp) * 4;
        penalti.push(`Angin kencang ${obs.angin.toFixed(1)} m/s (> ${wMaxWasp} m/s)`);
      }
      if (isNight) {
        skor -= 10;
        penalti.push('Malam hari tanpa penyinaran matahari');
      }

      let rek;
      if (hasRain && hasHighRh) {
        rek =
          'Jangan menjemur di area terbuka; curah hujan dan kelembapan jenuh menghambat pengeringan pakaian.';
      } else if (hasRain) {
        rek = 'Hindari menjemur di luar ruang karena hujan akan langsung membasahi pakaian.';
      } else if (hasStrongWind) {
        rek =
          'Hindari menjemur di ruang terbuka; angin kencang berisiko menerbangkan atau menjatuhkan jemuran.';
      } else {
        rek =
          'Jangan menjemur di area terbuka; kelembapan udara jenuh menghambat penguapan air dari pakaian.';
      }
      return bentukHasil('jemur', 'tidak_disarankan', skor, penalti, rek);
    } else if (isNight) {
      // Malam hari tanpa radiasi surya: tidak boleh diklasifikasikan Ideal untuk menjemur luar ruang
      skor -= 44;
      penalti.push('Malam hari tanpa penyinaran matahari');
      if (obs.rh >= rhIdeal) {
        skor -= Math.round((obs.rh - rhIdeal) * 1.1);
        penalti.push(`Kelembapan malam (${obs.rh.toFixed(0)}%)`);
      }
      return bentukHasil(
        'jemur',
        'waspada',
        skor,
        penalti,
        'Tidak ada penyinaran matahari pada malam hari; jemur di bawah atap berventilasi baik atau tunda hingga pagi.'
      );
    } else if (!isLowSun && obs.hujan <= hIdeal && obs.rh < rhIdeal) {
      if (obs.angin < wMinIdeal || obs.angin > wMaxIdeal) {
        skor -= 10;
        penalti.push(
          obs.angin < wMinIdeal
            ? `Angin tenang (${obs.angin.toFixed(1)} m/s < ${wMinIdeal} m/s), pengeringan sedikit lebih lambat`
            : `Angin cukup kencang (${obs.angin.toFixed(1)} m/s > ${wMaxIdeal} m/s), perkuat penjepit jemuran`
        );
      }
      if (obs.rh >= 62) {
        skor -= Math.round((obs.rh - 62) * 1.1);
      }
      return bentukHasil(
        'jemur',
        'ideal',
        skor,
        penalti,
        'Udara relatif kering dengan penyinaran siang baik; kondisi mendukung pengeringan pakaian secara optimal.'
      );
    } else {
      const hasDrizzle = obs.hujan > hIdeal && obs.hujan <= hWasp;
      const hasModRh = obs.rh >= rhIdeal && obs.rh <= rhWasp;
      skor -= 32;
      if (isLowSun) {
        skor -= 8;
        penalti.push('Sudut penyinaran matahari rendah (awal pagi / menjelang petang)');
      }
      if (hasDrizzle) {
        skor -= 14;
        penalti.push(`Gerimis tipis ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (hasModRh) {
        skor -= (obs.rh - rhIdeal) * 1.4;
        penalti.push(`Kelembapan sedang–tinggi (${obs.rh.toFixed(0)}%)`);
      }
      if (obs.angin < wMinIdeal || obs.angin > wMaxIdeal) {
        skor -= 5;
        penalti.push(`Kecepatan angin ${obs.angin.toFixed(1)} m/s di luar rentang ideal 2–5 m/s`);
      }

      let rek;
      if (hasDrizzle && hasModRh) {
        rek =
          'Gunakan jemuran beratap dengan sirkulasi angin baik karena gerimis tipis dan kelembapan sedang–tinggi.';
      } else if (hasDrizzle) {
        rek = 'Terdapat gerimis tipis; pindahkan jemuran ke teras beratap agar pakaian tidak kembali basah.';
      } else if (isLowSun) {
        rek =
          'Sinar matahari masih lemah pada jam transisi; letakkan pakaian di area beratap berangin atau tunggu matahari naik.';
      } else if (hasModRh) {
        rek =
          'Cuaca kering namun kelembapan udara cukup tinggi; beri jarak antar-pakaian di ruang bersirkulasi agar pengeringan tetap berjalan.';
      } else {
        rek = 'Kondisi kering; perkuat penjepit jemuran atau pilih area dengan aliran udara merata.';
      }
      return bentukHasil('jemur', 'waspada', skor, penalti, rek);
    }
  }

  function evaluateWisata(obs, rule) {
    const hIdeal = rule.hujan_ideal_max ?? 0.0;
    const hWasp = rule.hujan_waspada_max ?? 2.0;
    const tMinIdeal = rule.suhu_ideal_min ?? 20.0;
    const tMaxIdeal = rule.suhu_ideal_max ?? 28.0;
    const tMinWasp = rule.suhu_waspada_min ?? 17.0;
    const tMaxWasp = rule.suhu_waspada_max ?? 30.0;
    const wIdeal = rule.angin_ideal_max ?? 6.0;
    const wMax = rule.angin_waspada_max ?? 9.0;

    let skor = 100;
    const penalti = [];

    if (
      obs.hujan > hWasp ||
      obs.angin > wMax ||
      obs.suhu < tMinWasp ||
      obs.suhu > tMaxWasp
    ) {
      const hasHeavyRain = obs.hujan > hWasp;
      const hasStrongWind = obs.angin > wMax;
      const hasExtremeCold = obs.suhu < tMinWasp;
      const hasExtremeHot = obs.suhu > tMaxWasp;
      skor -= 62;
      if (hasHeavyRain) {
        skor -= Math.min(25, obs.hujan * 2.2);
        penalti.push(`Hujan ${obs.hujan.toFixed(1)} mm/jam (> ${hWasp} mm/jam)`);
      }
      if (hasStrongWind) {
        skor -= (obs.angin - wMax) * 5;
        penalti.push(`Angin kencang ${obs.angin.toFixed(1)} m/s (> ${wMax} m/s)`);
      }
      if (hasExtremeCold) {
        skor -= (tMinWasp - obs.suhu) * 4.5;
        penalti.push(`Suhu terlalu dingin ${obs.suhu.toFixed(1)} °C (< ${tMinWasp} °C)`);
      } else if (hasExtremeHot) {
        skor -= (obs.suhu - tMaxWasp) * 5;
        penalti.push(`Suhu terlalu terik ${obs.suhu.toFixed(1)} °C (> ${tMaxWasp} °C)`);
      }

      let rek;
      if (hasHeavyRain && hasStrongWind) {
        rek =
          'Alihkan agenda wisata atau nongkrong ke ruang dalam; hujan dan embusan angin kencang mengganggu kenyamanan area terbuka.';
      } else if (hasHeavyRain) {
        rek = 'Alihkan agenda wisata atau nongkrong ke ruang dalam karena hujan sedang–lebat.';
      } else if (hasStrongWind) {
        rek = 'Embusan angin kencang kurang nyaman di area terbuka; pilih lokasi yang terlindung.';
      } else if (hasExtremeCold) {
        rek =
          'Udara luar ruang terlalu dingin untuk bersantai lama; pilih kafe/ruang tertutup atau kenakan pakaian hangat tebal.';
      } else {
        rek =
          'Suhu siang terlalu terik di ruang terbuka; pilih lokasi indoor berpendingin atau geser kunjungan ke pagi/sore hari.';
      }
      return bentukHasil('wisata', 'tidak_disarankan', skor, penalti, rek);
    } else if (
      obs.hujan <= hIdeal &&
      obs.suhu >= tMinIdeal &&
      obs.suhu <= tMaxIdeal &&
      obs.angin <= wIdeal
    ) {
      if (obs.angin >= 4.5) {
        skor -= Math.round((obs.angin - 4.5) * 3);
        penalti.push(`Angin sepoi–sedang (${obs.angin.toFixed(1)} m/s)`);
      }
      return bentukHasil(
        'wisata',
        'ideal',
        skor,
        penalti,
        'Cuaca kering dengan suhu nyaman untuk wisata alam maupun aktivitas sosial di ruang terbuka.'
      );
    } else {
      const hasRain = obs.hujan > hIdeal && obs.hujan <= hWasp;
      const hasCool = obs.suhu >= tMinWasp && obs.suhu < tMinIdeal;
      const hasWarm = obs.suhu > tMaxIdeal && obs.suhu <= tMaxWasp;
      const hasWind = obs.angin > wIdeal && obs.angin <= wMax;
      skor -= 30;
      if (hasRain) {
        skor -= obs.hujan * 8;
        penalti.push(`Gerimis ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (hasCool) {
        skor -= (tMinIdeal - obs.suhu) * 4.5;
        penalti.push(`Suhu udara sejuk–dingin (${obs.suhu.toFixed(1)} °C < ${tMinIdeal} °C)`);
      } else if (hasWarm) {
        skor -= (obs.suhu - tMaxIdeal) * 4.5;
        penalti.push(`Suhu terasa hangat (${obs.suhu.toFixed(1)} °C > ${tMaxIdeal} °C)`);
      }
      if (hasWind) {
        skor -= (obs.angin - wIdeal) * 4;
        penalti.push(`Angin cukup kuat (${obs.angin.toFixed(1)} m/s > ${wIdeal} m/s)`);
      }

      let rek;
      if (hasRain && hasCool) {
        rek = 'Terdapat gerimis dan udara dingin; pilih lokasi berkanopi serta siapkan jaket dan payung ringkas.';
      } else if (hasRain && hasWarm) {
        rek = 'Terdapat gerimis ringan di tengah udara hangat; pilih area berkanopi dan siapkan payung ringkas.';
      } else if (hasRain) {
        rek = 'Gerimis ringan teramati; pilih ruang terbuka berkanopi atau siapkan payung ringkas.';
      } else if (hasWind) {
        rek = 'Cuaca kering namun angin berembus cukup kuat; pilih meja/area yang terlindung dari terpaan angin.';
      } else if (hasCool) {
        rek = 'Cuaca kering namun udara terasa sejuk–dingin; kenakan jaket hangat saat berada di ruang terbuka.';
      } else if (hasWarm) {
        rek = 'Cuaca kering namun suhu siang cukup hangat; pilih area teduh berkanopi dan siapkan air minum.';
      } else {
        rek = 'Perhatikan kenyamanan termal lokal dan pilih lokasi yang cukup terlindung.';
      }
      return bentukHasil('wisata', 'waspada', skor, penalti, rek);
    }
  }

  function evaluateLapangan(obs, rule) {
    const hIdeal = rule.hujan_ideal_max ?? 1.0;
    const hWasp = rule.hujan_waspada_max ?? 5.0;
    const wIdeal = rule.angin_ideal_max ?? 8.0;
    const wWasp = rule.angin_waspada_max ?? 12.0;

    let skor = 100;
    const penalti = [];

    if (obs.hujan > hWasp || obs.angin > wWasp) {
      const hasHeavyRain = obs.hujan > hWasp;
      const hasStrongWind = obs.angin > wWasp;
      skor -= 62;
      if (hasHeavyRain) {
        skor -= Math.min(24, (obs.hujan - hWasp) * 2.4);
        penalti.push(`Hujan intens ${obs.hujan.toFixed(1)} mm/jam (> ${hWasp} mm/jam)`);
      }
      if (hasStrongWind) {
        skor -= (obs.angin - wWasp) * 4;
        penalti.push(`Angin kencang ${obs.angin.toFixed(1)} m/s (> ${wWasp} m/s)`);
      }

      let rek;
      if (hasHeavyRain && hasStrongWind) {
        rek =
          'Hentikan survei di lahan terbuka; hujan intens dan angin kencang membahayakan personel serta peralatan ukur, waspadai petir.';
      } else if (hasHeavyRain) {
        rek =
          'Hentikan pengukuran lapangan akibat hujan intens; amankan instrumen dan waspadai potensi sambaran petir.';
      } else {
        rek =
          'Hentikan sementara pekerjaan lapangan; angin kencang mengganggu kestabilan tripod dan akurasi instrumen ukur.';
      }
      return bentukHasil('lapangan', 'tidak_disarankan', skor, penalti, rek);
    } else if (obs.hujan < hIdeal && obs.angin < wIdeal) {
      skor -= Math.round(obs.hujan * 10 + obs.angin * 1.8);
      if (obs.hujan >= 0.3) {
        penalti.push(`Gerimis ringan ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (obs.angin >= 6.0) {
        penalti.push(`Angin sedang ${obs.angin.toFixed(1)} m/s`);
      }
      return bentukHasil(
        'lapangan',
        'ideal',
        skor,
        penalti,
        'Kondisi aman dan stabil untuk pengukuran lapangan, survei geodetik, maupun observasi lingkungan.'
      );
    } else {
      const hasRain = obs.hujan >= hIdeal && obs.hujan <= hWasp;
      const hasWind = obs.angin >= wIdeal && obs.angin <= wWasp;
      skor -= 30;
      if (hasRain) {
        skor -= obs.hujan * 4.5;
        penalti.push(`Hujan ringan–sedang ${obs.hujan.toFixed(1)} mm/jam`);
      }
      if (hasWind) {
        skor -= (obs.angin - wIdeal) * 4;
        penalti.push(`Angin kencang ${obs.angin.toFixed(1)} m/s`);
      }

      let rek;
      if (hasRain && hasWind) {
        rek =
          'Gunakan pelindung kedap air pada instrumen, perkuat penyangga tripod dari angin, dan pantau awan konvektif.';
      } else if (hasRain) {
        rek =
          'Gunakan pelindung kedap air pada instrumen, pantau perkembangan awan konvektif, dan siapkan rencana berteduh.';
      } else {
        rek =
          'Cuaca kering namun angin cukup kencang; perkuat tripod instrumen dan hindari pengukuran sensitif di puncak terbuka.';
      }
      return bentukHasil('lapangan', 'waspada', skor, penalti, rek);
    }
  }

  /**
   * 2. Menghitung skor kelayakan 1 aktivitas harian berdasarkan Tabel 2 Laporan ME3105.
   */
  function hitungSkorAktivitas(dataCuaca, kodeAktivitas, aturanOpsional) {
    const rule = resolveRule(kodeAktivitas, aturanOpsional);
    if (!rule) {
      throw new Error(`Kode aktivitas tidak dikenal: ${kodeAktivitas}`);
    }
    const obs = normalizeObs(dataCuaca);

    if (kodeAktivitas === 'olahraga') return evaluateOlahraga(obs, rule);
    if (kodeAktivitas === 'motor') return evaluateMotor(obs, rule);
    if (kodeAktivitas === 'jemur') return evaluateJemur(obs, rule);
    if (kodeAktivitas === 'wisata') return evaluateWisata(obs, rule);
    if (kodeAktivitas === 'lapangan') return evaluateLapangan(obs, rule);

    throw new Error(`Evaluator tidak tersedia untuk: ${kodeAktivitas}`);
  }

  /**
   * 3. Menghitung skor kelayakan untuk kelima aktivitas harian sekaligus.
   */
  function hitungSemuaAktivitas(dataCuaca, aturanOpsional) {
    const out = {};
    for (let i = 0; i < ACTIVITIES.length; i += 1) {
      const id = ACTIVITIES[i];
      out[id] = hitungSkorAktivitas(dataCuaca, id, aturanOpsional);
    }
    return out;
  }

  function formatRentangJamWib(startJam, endJam) {
    const startStr = `${String(startJam).padStart(2, '0')}:00`;
    if (startJam === endJam) {
      return `${startStr} WIB`;
    }
    const endStr = `${String(endJam).padStart(2, '0')}:00`;
    return `${startStr} – ${endStr} WIB`;
  }

  function bangunRentangKontigu(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return [];
    const sorted = entries.slice().sort((a, b) => a.jam - b.jam);
    const runs = [];
    let current = [sorted[0]];

    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].jam === sorted[i - 1].jam + 1) {
        current.push(sorted[i]);
      } else {
        runs.push(current);
        current = [sorted[i]];
      }
    }
    runs.push(current);

    return runs.map((run) => {
      let totalSkor = 0;
      let maxSkor = -1;
      for (let k = 0; k < run.length; k += 1) {
        totalSkor += run[k].skor;
        if (run[k].skor > maxSkor) maxSkor = run[k].skor;
      }
      return {
        start: run[0].jam,
        end: run[run.length - 1].jam,
        length: run.length,
        avgSkor: totalSkor / run.length,
        maxSkor,
      };
    });
  }

  function pilihRentangTerbaik(runs) {
    if (!Array.isArray(runs) || runs.length === 0) return null;
    const ranked = runs.slice().sort((a, b) => {
      if (b.length !== a.length) return b.length - a.length;
      if (Math.abs(b.avgSkor - a.avgSkor) > 0.01) return b.avgSkor - a.avgSkor;
      if (b.maxSkor !== a.maxSkor) return b.maxSkor - a.maxSkor;
      return a.start - b.start;
    });
    return ranked[0];
  }

  /**
   * 4. Menghitung proporsi jam Ideal, Waspada, Tidak Disarankan dalam 24 jam + rentang jam terbaik fisis.
   */
  function hitungProporsiJam24(arrayCuaca24Jam, kodeAktivitas, aturanOpsional) {
    const list = Array.isArray(arrayCuaca24Jam) ? arrayCuaca24Jam : [];
    let ideal = 0;
    let waspada = 0;
    let tidakDisarankan = 0;
    const hasilJam = [];

    for (let i = 0; i < list.length; i += 1) {
      const obs = list[i];
      const res = hitungSkorAktivitas(obs, kodeAktivitas, aturanOpsional);
      if (res.status === 'ideal') ideal += 1;
      else if (res.status === 'waspada') waspada += 1;
      else tidakDisarankan += 1;

      const jamVal = Number(obs.jam ?? obs.jam_wib ?? i);
      hasilJam.push({
        jam: jamVal,
        skor: res.skor,
        status: res.status,
      });
    }

    const idealEntries = hasilJam.filter((e) => e.status === 'ideal');
    let bestRun = null;

    if (kodeAktivitas === 'jemur') {
      // Jemur WAJIB hanya memilih jendela radiasi matahari efektif 08:00–15:00 WIB
      const jemurIdeal = idealEntries.filter((e) => e.jam >= 8 && e.jam <= 15);
      bestRun = pilihRentangTerbaik(bangunRentangKontigu(jemurIdeal));
    } else if (kodeAktivitas === 'olahraga') {
      // Prioritaskan jendela pagi (05:00–09:00 WIB, toleransi kontigu hingga 10:00) atau sore (16:00–18:00)
      // dan hindari memilih tengah hari (11:00–14:00) bila pagi/sore sama-sama Ideal
      const pagiInti = idealEntries.filter((e) => e.jam >= 5 && e.jam <= 9);
      const pagiExt = idealEntries.filter((e) => e.jam >= 5 && e.jam <= 10);
      const sore = idealEntries.filter((e) => e.jam >= 16 && e.jam <= 18);

      const bestPagi = pagiInti.length > 0 ? pilihRentangTerbaik(bangunRentangKontigu(pagiExt)) : null;
      const bestSore = pilihRentangTerbaik(bangunRentangKontigu(sore));

      if (bestPagi && bestSore) {
        if (bestSore.avgSkor > bestPagi.avgSkor + 6 && bestSore.length >= bestPagi.length) {
          bestRun = bestSore;
        } else {
          bestRun = bestPagi;
        }
      } else if (bestPagi) {
        bestRun = bestPagi;
      } else if (bestSore) {
        bestRun = bestSore;
      } else {
        bestRun = pilihRentangTerbaik(bangunRentangKontigu(idealEntries));
      }
    } else if (kodeAktivitas === 'wisata' || kodeAktivitas === 'lapangan') {
      // Prioritaskan jam terang 06:00–17:00 WIB
      const terangIdeal = idealEntries.filter((e) => e.jam >= 6 && e.jam <= 17);
      bestRun =
        pilihRentangTerbaik(bangunRentangKontigu(terangIdeal)) ||
        pilihRentangTerbaik(bangunRentangKontigu(idealEntries));
    } else {
      // Komuter motor: prioritaskan jam aktivitas 06:00–20:00 WIB
      const aktifIdeal = idealEntries.filter((e) => e.jam >= 6 && e.jam <= 20);
      bestRun =
        pilihRentangTerbaik(bangunRentangKontigu(aktifIdeal)) ||
        pilihRentangTerbaik(bangunRentangKontigu(idealEntries));
    }

    const jamTerbaik = bestRun
      ? formatRentangJamWib(bestRun.start, bestRun.end)
      : 'Tidak disarankan hari ini';

    const total = list.length;
    const denom = total > 0 ? total : 1;
    return {
      ideal,
      waspada,
      tidakDisarankan,
      tidak_disarankan: tidakDisarankan,
      persenIdeal: Math.round((ideal / denom) * 100),
      persenWaspada: Math.round((waspada / denom) * 100),
      persenTidakDisarankan: Math.round((tidakDisarankan / denom) * 100),
      jamTerbaik,
      total,
    };
  }

  function komponenDDkeDMS(decimalDeg, posHemi, negHemi) {
    const val = Number(decimalDeg);
    if (!Number.isFinite(val)) {
      throw new Error(`Koordinat tidak valid: ${decimalDeg}`);
    }
    const hemi = val >= 0 ? posHemi : negHemi;
    const absVal = Math.abs(val);
    let deg = Math.floor(absVal);
    const minFloat = (absVal - deg) * 60;
    let min = Math.floor(minFloat);
    let sec = Number(((minFloat - min) * 60).toFixed(2));

    // 60-second carry-over guard: cegah 59.999" tampil sebagai 60.00"
    if (sec >= 60) {
      sec = 0;
      min += 1;
    }
    if (min >= 60) {
      min = 0;
      deg += 1;
    }

    const minStr = String(min).padStart(2, '0');
    const secStr = sec.toFixed(2).padStart(5, '0');
    return {
      deg,
      min,
      sec,
      hemi,
      formatted: `${deg}°${minStr}'${secStr}" ${hemi}`,
    };
  }

  /**
   * 5. Konversi presisi Decimal Degrees (DD) ke Degrees-Minutes-Seconds (DMS).
   */
  function konversiDDkeDMS(lat, lon) {
    const latDms = komponenDDkeDMS(lat, 'LU', 'LS');
    const lonDms = komponenDDkeDMS(lon, 'BT', 'BB');
    const ddFormatted = `${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}`;
    return {
      lat: latDms,
      lon: lonDms,
      formatted: `${latDms.formatted}, ${lonDms.formatted}`,
      ddFormatted,
    };
  }

  /**
   * 6. Menghitung jarak sferis Haversine (km) antar-dua koordinat WGS 84.
   */
  function hitungJarakHaversine(lat1, lon1, lat2, lon2) {
    const R = 6371.0;
    const toRad = (deg) => (Number(deg) * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const rawKm = R * c;
    const jarakKm = Number(rawKm.toFixed(2));
    return { jarakKm };
  }

  function hitungJarakTitikKeSegmenKm(latP, lonP, latA, lonA, latB, lonB) {
    const meanLatRad = (((latA + latB) / 2) * Math.PI) / 180;
    const kmPerDegLat = 110.574;
    const kmPerDegLon = 111.32 * Math.cos(meanLatRad);

    const abX = (lonB - lonA) * kmPerDegLon;
    const abY = (latB - latA) * kmPerDegLat;
    const apX = (lonP - lonA) * kmPerDegLon;
    const apY = (latP - latA) * kmPerDegLat;
    const abLen2 = abX * abX + abY * abY;

    let t = 0;
    if (abLen2 > 1e-12) {
      t = clamp((apX * abX + apY * abY) / abLen2, 0, 1);
    }
    const projLat = latA + t * (latB - latA);
    const projLon = lonA + t * (lonB - lonA);
    const { jarakKm } = hitungJarakHaversine(latP, lonP, projLat, projLon);
    let segmen = 'tengah';
    if (t <= 0.25) segmen = 'awal';
    else if (t >= 0.75) segmen = 'tujuan';
    return { jarakKm, t, segmen };
  }

  function lookupObs(mapCuacaJamAktif, idLokasi) {
    if (!mapCuacaJamAktif) return null;
    if (mapCuacaJamAktif instanceof Map) {
      return mapCuacaJamAktif.get(idLokasi) || null;
    }
    if (Array.isArray(mapCuacaJamAktif)) {
      return mapCuacaJamAktif.find((o) => o.id_lokasi === idLokasi) || null;
    }
    if (typeof mapCuacaJamAktif === 'object') {
      return mapCuacaJamAktif[idLokasi] || null;
    }
    return null;
  }

  /**
   * 7. Evaluasi risiko hujan sepanjang segmen garis koridor rute A -> B
   *    terhadap buffer radius 2 km seluruh stasiun yang sedang hujan >= 5 mm/jam.
   */
  function evaluasiRisikoRute(titikA, titikB, daftarLokasi, mapCuacaJamAktif) {
    const latA = Number(titikA.lat_dd ?? titikA.lat);
    const lonA = Number(titikA.lon_dd ?? titikA.lon);
    const latB = Number(titikB.lat_dd ?? titikB.lat);
    const lonB = Number(titikB.lon_dd ?? titikB.lon);

    const titikTerdampak = [];
    const lokasiArr = Array.isArray(daftarLokasi) ? daftarLokasi : [];

    for (let i = 0; i < lokasiArr.length; i += 1) {
      const st = lokasiArr[i];
      const obs = lookupObs(mapCuacaJamAktif, st.id_lokasi);
      if (!obs || Number(obs.hujan_mm) < 5.0) continue;

      const proj = hitungJarakTitikKeSegmenKm(
        Number(st.lat_dd),
        Number(st.lon_dd),
        latA,
        lonA,
        latB,
        lonB
      );

      if (proj.jarakKm <= 2.0) {
        const segmenKena = [proj.segmen];
        titikTerdampak.push({
          id_lokasi: st.id_lokasi,
          nama_lokasi: st.nama_lokasi,
          hujan_mm: Number(obs.hujan_mm),
          jarak_min_km: Number(proj.jarakKm.toFixed(2)),
          segmen: segmenKena,
        });
      }
    }

    const obsA = titikA.id_lokasi ? lookupObs(mapCuacaJamAktif, titikA.id_lokasi) : null;
    const obsB = titikB.id_lokasi ? lookupObs(mapCuacaJamAktif, titikB.id_lokasi) : null;
    const hujanA = obsA ? Number(obsA.hujan_mm) : 0;
    const hujanB = obsB ? Number(obsB.hujan_mm) : 0;

    if (titikTerdampak.length > 0) {
      const daftarNama = titikTerdampak
        .map((t) => `${t.nama_lokasi} (${t.hujan_mm.toFixed(1)} mm/jam)`)
        .join(', ');
      return {
        status: 'Tidak Disarankan',
        warna: STATUS_COLORS.tidak_disarankan,
        pesan: `Rute beririsan dengan radius 2 km hujan sedang–lebat di ${daftarNama}. Siapkan jas hujan atau tunda perjalanan.`,
        titikTerdampak,
      };
    }

    if (hujanA >= 0.5 || hujanB >= 0.5) {
      return {
        status: 'Waspada',
        warna: STATUS_COLORS.waspada,
        pesan: `Terdapat hujan ringan pada titik rute (asal ${hujanA.toFixed(1)} mm/jam, tujuan ${hujanB.toFixed(1)} mm/jam). Berkendara lebih hati-hati.`,
        titikTerdampak: [],
      };
    }

    return {
      status: 'Ideal',
      warna: STATUS_COLORS.ideal,
      pesan: 'Koridor rute dari titik asal, titik tengah, hingga tujuan bebas dari zona hujan >= 5 mm/jam.',
      titikTerdampak: [],
    };
  }

  /**
   * 8. Menyaring lokasi aman/ideal menggunakan Array.prototype.filter() (Materi Minggu 09).
   */
  function filterLokasiAman(daftarLokasi, mapCuacaJamAktif, kodeAktivitas, batasSkor = 75) {
    const lokasiArr = Array.isArray(daftarLokasi) ? daftarLokasi : [];
    const hasil = [];
    const lolos = lokasiArr.filter((lokasi) => {
      const obs = lookupObs(mapCuacaJamAktif, lokasi.id_lokasi);
      if (!obs) return false;
      const skorObj = hitungSkorAktivitas(obs, kodeAktivitas);
      if (skorObj.skor >= batasSkor) {
        hasil.push({ lokasi, obs, hasil: skorObj });
        return true;
      }
      return false;
    });
    return hasil.length === lolos.length ? hasil : hasil;
  }

  /**
   * 9. Konversi derajat arah asal angin (0–359°) ke 8 arah mata angin Indonesia.
   */
  function arahAnginKeKompas(deg) {
    const norm = ((Number(deg) % 360) + 360) % 360;
    const sektor = [
      { kode: 'U', nama: 'Utara' },
      { kode: 'TL', nama: 'Timur Laut' },
      { kode: 'T', nama: 'Timur' },
      { kode: 'TG', nama: 'Tenggara' },
      { kode: 'S', nama: 'Selatan' },
      { kode: 'BD', nama: 'Barat Daya' },
      { kode: 'B', nama: 'Barat' },
      { kode: 'BL', nama: 'Barat Laut' },
    ];
    const idx = Math.floor(((norm + 22.5) % 360) / 45);
    return sektor[idx];
  }

  /**
   * Validasi ganda formulir laporan cuaca warga sesuai schema.sql & 02-contracts.md.
   */
  function validasiLaporanWarga(payload, lokasiList) {
    const errors = [];
    const data = payload || {};
    const idLokasi = String(data.id_lokasi || '').trim();
    const nama = String(data.nama_pelapor || '').trim().replace(/\s+/g, ' ');
    const kondisi = String(data.kondisi || '').trim();
    const catatan = String(data.catatan || '').trim().replace(/\s+/g, ' ');

    const lokasiValid =
      Array.isArray(lokasiList) && lokasiList.some((l) => l.id_lokasi === idLokasi);
    if (!lokasiValid) {
      errors.push('Pilih lokasi pengamatan Cekungan Bandung yang valid.');
    }
    if (nama.length < 2 || nama.length > 60) {
      errors.push('Nama pelapor wajib diisi (2–60 karakter).');
    }
    if (!VALID_LAPORAN_KONDISI.includes(kondisi)) {
      errors.push('Pilih kondisi cuaca lapangan yang sesuai daftar.');
    }
    if (catatan.length < 5 || catatan.length > 180) {
      errors.push('Catatan lapangan wajib diisi (5–180 karakter).');
    }

    if (errors.length > 0) {
      return { valid: false, errors, sanitized: null };
    }
    return {
      valid: true,
      errors: [],
      sanitized: { id_lokasi: idLokasi, nama_pelapor: nama, kondisi, catatan },
    };
  }

  return {
    ACTIVITIES,
    STATUS_COLORS,
    VALID_LAPORAN_KONDISI,
    setAturan,
    getAturan,
    hitungSkorAktivitas,
    hitungSemuaAktivitas,
    hitungProporsiJam24,
    konversiDDkeDMS,
    hitungJarakHaversine,
    evaluasiRisikoRute,
    filterLokasiAman,
    arahAnginKeKompas,
    validasiLaporanWarga,
  };
});
