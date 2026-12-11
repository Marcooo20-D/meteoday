var roiBandung = ee.Geometry.Rectangle(
  [107.560, -6.985, 107.810, -6.780],
  'EPSG:4326',
  false
);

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

var startDate = '2025-10-01';
var endDate   = '2026-04-16';

var modisCol = ee.ImageCollection('MODIS/061/MOD11A2')
  .filterDate(startDate, endDate)
  .filterBounds(roiBandung);

function preprocessModisLst(img) {
  var lstRaw = img.select('LST_Day_1km');
  var qc = img.select('QC_Day');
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

var lstMedian = lstCollection.median().clip(roiBandung).rename('LST_Day_C');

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

var stasiunLst = lstMedian.sampleRegions({
  collection: fcStasiun,
  scale: 1000,
  geometries: false
});
print('Sampel LST (°C) pada 10 Titik Lokasi METEODAY:', stasiunLst);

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
