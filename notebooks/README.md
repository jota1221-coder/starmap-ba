# StarMap BA — Análisis de datos

Análisis exploratorio de **contaminación lumínica** en la Provincia de Buenos Aires con datos satelitales VIIRS, para poner a prueba los ratings de cielo oscuro (Bortle) de [StarMap BA](https://starmapba.com.ar).

## Notebook

**[`01_contaminacion_luminica_ba.ipynb`](01_contaminacion_luminica_ba.ipynb)** — recorta el compuesto VIIRS anual a la Provincia, mapea la contaminación lumínica y **compara los 13 Bortle asignados a mano** con el satélite.

**Hallazgo principal:** el Bortle asignado a mano correlaciona fuerte con la radiancia satelital, diez veces más fina que la grilla de la que salió (Spearman **+0.76**, n = 13, IC 95%: 0.41 a 0.94). No es una medición independiente: esa grilla también se calcula con VIIRS. El **91.7%** de la Provincia casi no emite luz (menos de 0.5 nW/cm²/sr).

## Datos

- **VIIRS VNL v2.2** anual 2024 (`median_masked`) — [Earth Observation Group / NOAA](https://eogdata.mines.edu/products/vnl/), dominio público.
- El ráster global (~312 MB) **no** está versionado; sí el recorte a BA (`data/viirs_ba_2024.tif`, 0.75 MB), así el notebook corre tal cual tras clonar.

## Cómo correrlo

```bash
uv venv --python 3.12
uv pip install -r requirements.txt
jupyter lab
```

## Scripts

- **`clip_viirs_ba.py`** — recorta el ráster VIIRS global a la Provincia usando el mismo polígono IGN que la app (`lib/ba-province.ts`). Requiere el archivo global de EOG en `data/`.
- **`provincia.py`** — qué celdas del ráster caen dentro de la Provincia y cuánto mide cada una. Todo porcentaje provincial sale de acá: el ráster es un rectángulo y 4 de cada 10 celdas quedan afuera.
