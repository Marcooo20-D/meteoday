/**
 * ============================================================================
 * METEODAY — Skrip Google Earth Engine (GEE) Ekstraksi MODIS LST Cekungan Bandung
 * ME3105 Sistem Informasi Meteorologi, Prodi Meteorologi, FITB ITB (2026)
 * Dosen Pengampu : Mamad Tamamadin, S.Si., M.Si., Ph.D. & Rachmy Fitriani, S.Si., M.Si.
 * Kelompok 8     : Atiqah Azalia Nibroos (12824054), Gias Sabik Putra Ellegi (12824055),
 *                  Yohanida Azahra Rahmadewi (12824056), Desi Natalia Sagala (12824057),
 *                  Ghazazka Razki Gunawan (12824058), Muhammad Asyrofi (12824059),
 *                  Abiel Diva Ayu Nurani (12824064)
 * ============================================================================
 * Petunjuk Eksekusi:
 *   Salin dan jalankan skrip ini langsung di Google Earth Engine Code Editor
 *   (https://code.earthengine.google.com/). Hasil ekspor offline berformat
 *   EPSG:4326 digunakan sebagai rujukan layer img/raster_lst.png di portal METEODAY.
 * ============================================================================
 */

// 1. Region of Interest (ROI) Cekungan Bandung — Seragam dengan data/raster_meta.json
//    Format GEE Rectangle: [west_lon, south_lat, east_lon, north_lat] (WGS 84 / EPSG:4326)
var roiBandung = ee.Geometry.Rectangle(
  [107.560, -6.985, 107.810, -6.780],
  'EPSG:4326',
  false
);

// 2. Titik 10 Lokasi Strategis METEODAY (LOC01-LOC10) untuk Verifikasi Visual & Sampling
var stasiunList = [
  ee.Feature(ee.Geometry.Point([107.609931, -6.889487]), {id_lokasi: 'LOC01', nama: 'ITB Ganesha', elevasi_m: 768}),
  ee.Feature(ee.Geometry.Point([107.618740, -6.900320]), {id_lokasi: 'LOC02', nama: 'Lapangan Gasibu', elevasi_m: 735}),
  ee.Feature(ee.Geometry.Point([107.607080, -6.921850]), {id_lokasi: 'LOC03', nama: 'Alun-Alun Bandung', elevasi_m: 705}),
  ee.Feature(ee.Geometry.Point([107.632600, -6.856500]), {id_lokasi: 'LOC04', nama: 'Dago Atas / Tahura', elevasi_m: 1050}),
  ee.Feature(ee.Geometry.Point([107.617500, -6.811500]), {id_lokasi: 'LOC05', nama: 'Lembang', elevasi_m: 1312}),
  ee.Feature(ee.Geometry.Point([107.638200, -6.948800]), {id_lokasi: 'LOC06', nama: 'Buah Batu', elevasi_m: 682}),
  ee.Feature(ee.Geometry.Point([107.604800, -6.874200]), {id_lokasi: 'LOC07', nama: 'Ciumbuleuit', elevasi_m: 860}),
  ee.Feature(ee.Geometry.Point([107.768816, -6.931767]), {id_lokasi: 'LOC08', nama: 'ITB Jatinangor', elevasi_m: 775}),
  ee.Feature(ee.Geometry.Point([107.622400, -6.842800]), {id_lokasi: 'LOC09', nama: 'Punclut', elevasi_m: 1120}),
  ee.Feature(ee.Geometry.Point([107.702000, -6.943500]), {id_lokasi: 'LOC10', nama: 'Gedebage', elevasi_m: 668})
];
var fcStasiun = ee.FeatureCollection(stasiunList);

// 3. Akuisisi Koleksi MODIS/061/MOD11A2 (Komposit 8-Harian Land Surface Temperature 1 km)
var startDate = '2025-10-01';
var endDate   = '2026-04-16';

var modisCol = ee.ImageCollection('MODIS/061/MOD11A2')
  .filterDate(startDate, endDate)
  .filterBounds(roiBandung);

/**
 * Konversi DN MODIS LST_Day_1km -> Derajat Celsius:
 *   T(°C) = (DN * 0.02) - 273.15
 * Saring piksel valid (LST_Day_1km > 0) dan masking awan kasar melalui QC_Day bit 0-1 <= 1.
 */
function preprocessModisLst(img) {
  var lstRaw = img.select('LST_Day_1km');
  var qc = img.select('QC_Day');
  // Bit 0-1 (Mandatory QA flags): 0 = Good quality, 1 = Other quality (usable)
  var qaMask = qc.bitwiseAnd(3).lte(1);
  var validMask = lstRaw.gt(0).and(qaMask);

  var lstCelsius = lstRaw
    .multiply(0.02)
    .subtract(273.15)
    .updateMask(validMask)
    .rename('LST_Day_C');

  return lstCelsius.copyProperties(img, ['system:time_start']);
}

var lstCollection = modisCol.map(preprocessModisLst);
print('Jumlah citra MODIS/061/MOD11A2 dalam rentang waktu:', lstCollection.size());

// Komposit median musiman (tahan terhadap outlier tutupan awan tropis) dipotong ke ROI
var lstMedian = lstCollection.median().clip(roiBandung).rename('LST_Day_C');

// 4. Visualisasi di Peta GEE (Palet Termal RdYlBu_r, rentang 21-35 °C seragam web METEODAY)
var lstVisParams = {
  min: 21.0,
  max: 35.0,
  palette: ['#313695', '#74ADD1', '#FFFFBF', '#F46D43', '#A50026']
};

Map.centerObject(roiBandung, 11);
Map.addLayer(lstMedian, lstVisParams, 'MODIS LST Siang Cekungan Bandung (°C)', true, 0.85);
Map.addLayer(
  roiBandung,
  {color: '#0F4C81'},
  'Batas ROI Cekungan Bandung (WGS 84)',
  false
);
Map.addLayer(
  fcStasiun.style({color: '#0F172A', fillColor: '#FFFFFF', pointSize: 5, width: 1.5}),
  {},
  '10 Lokasi Strategis METEODAY'
);

// 5. Statistik Deskriptif (Min, Max, Mean) pada ROI Cekungan Bandung di Console
var statsReducer = ee.Reducer.minMax().combine({
  reducer2: ee.Reducer.mean(),
  sharedInputs: true
});

var lstStats = lstMedian.reduceRegion({
  reducer: statsReducer,
  geometry: roiBandung,
  scale: 1000,
  crs: 'EPSG:4326',
  maxPixels: 1e8,
  bestEffort: true
});

print('=== STATISTIK MODIS LST SIANG CEKUNGAN BANDUNG (°C) ===');
print('ROI Bounds [W, S, E, N] :', [107.560, -6.985, 107.810, -6.780]);
print('Statistik Min/Max/Mean  :', lstStats);

// Ekstraksi sampel nilai LST pada ke-10 titik lokasi METEODAY
var stasiunLst = lstMedian.sampleRegions({
  collection: fcStasiun,
  scale: 1000,
  geometries: false
});
print('Sampel LST (°C) pada 10 Titik Lokasi METEODAY:', stasiunLst);

// 6. Ekspor ke Google Drive dalam EPSG:4326 (Data Ilmiah GeoTIFF & Visual RGB untuk Leaflet)
Export.image.toDrive({
  image: lstMedian.toFloat(),
  description: 'METEODAY_MODIS_LST_Bandung_C_EPSG4326',
  folder: 'ME3105_METEODAY_Exports',
  fileNamePrefix: 'raster_lst_celsius_bandung',
  region: roiBandung,
  scale: 1000,
  crs: 'EPSG:4326',
  fileFormat: 'GeoTIFF',
  maxPixels: 1e8
});

Export.image.toDrive({
  image: lstMedian.visualize(lstVisParams),
  description: 'METEODAY_MODIS_LST_Bandung_VisualRGB_EPSG4326',
  folder: 'ME3105_METEODAY_Exports',
  fileNamePrefix: 'raster_lst_visual_bandung',
  region: roiBandung,
  scale: 1000,
  crs: 'EPSG:4326',
  fileFormat: 'GeoTIFF',
  maxPixels: 1e8
});
