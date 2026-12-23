"""
Qué celdas del ráster caen dentro de la Provincia y cuánta superficie tiene cada una.

El .tif es un rectángulo: 4 de cada 10 celdas son mar, Uruguay o provincias
vecinas, y valen 0. Todo "% de la Provincia" se calcula con `pct_provincia`,
nunca dividiendo por el total del ráster (eso infla la parte oscura).
"""

import json
import re
from pathlib import Path

import numpy as np
from rasterio.features import geometry_mask

BA_TS = Path(__file__).resolve().parent.parent / "lib" / "ba-province.ts"


def anillo_ba() -> list[list[float]]:
    """Polígono IGN de la Provincia ([lng, lat] por vértice), el mismo que usa la app."""
    return json.loads(re.search(r"\[\[.*\]\]", BA_TS.read_text("utf-8"), re.DOTALL).group(0))


def adentro_y_area(ds) -> tuple[np.ndarray, np.ndarray]:
    """Para un ráster abierto: máscara de celdas adentro y km² de cada celda."""
    poligono = {"type": "Polygon", "coordinates": [anillo_ba()]}
    adentro = geometry_mask([poligono], out_shape=ds.shape, transform=ds.transform, invert=True)
    # Las celdas miden lo mismo en grados, no en km²: hacia el sur son más angostas.
    lat = ds.transform.f + ds.transform.e * (np.arange(ds.height) + 0.5)
    km2 = (ds.transform.a * 111.32) ** 2 * np.cos(np.radians(lat))
    return adentro, np.repeat(km2[:, None], ds.width, axis=1)


def pct_provincia(condicion: np.ndarray, adentro: np.ndarray, area: np.ndarray) -> float:
    """% de la superficie de la Provincia donde se cumple `condicion`."""
    return 100 * area[adentro & condicion].sum() / area[adentro].sum()
