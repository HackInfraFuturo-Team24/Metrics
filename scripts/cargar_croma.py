#!/usr/bin/env python3
"""Download public sources and load the private croma schema via PostgreSQL."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOCIAL = 'https://observatorio.ministeriodesarrollosocial.gob.cl/storage/docs/'
MINISTERIO = 'Ministerio de Desarrollo Social y Familia'
SOURCES = {
    'prc': ('Municipalidad de Providencia', 'Modificación 8 al PRCP: observaciones a la Imagen Objetivo', 'https://providencia.cl/provi/site/docs/20221117/20221117150734/informe_de_observaciones_a_la_imagen_objetivo.pdf'),
    'sea': ('SEA / Comité de Ministros', 'Acta ordinaria 2/2022: reclamaciones Línea 7 Metro de Santiago', 'https://www.sea.gob.cl/sites/default/files/imce/archivos/2022/02/28/acta_cm_ord._2_2022.pdf'),
    'ems': ('CEDEUS', 'Encuesta de Movilidad de Santiago 2024: informe de resultados', 'https://www.cedeus.cl/download/44506/?tmstv=1724265104'),
    'casen_pobreza': (MINISTERIO, 'Casen 2024: pobreza por ingresos', SOCIAL + 'casen/2024/Resultados_Pobreza_Ingresos_Casen_2024.pdf'),
    'casen_ingreso': (MINISTERIO, 'Casen 2024: ingresos de los hogares', SOCIAL + 'casen/2024/Resultados_ingresos_Casen_2024.pdf'),
    'sae_ingresos': (MINISTERIO, 'SAE 2024: pobreza por ingresos por comuna', SOCIAL + 'pobreza-comunal/2024/SAE_ingresos_2024.xlsx'),
    'sae_multidimensional': (MINISTERIO, 'SAE 2024: pobreza multidimensional por comuna', SOCIAL + 'pobreza-comunal/2024/SAE_multidimensional_2024.xlsx'),
    'red_20261003': ('DTPM / Red Movilidad', 'GTFS V168.20261003; radio de 500 m desde PC463, Rancagua / Av. Salvador', 'https://www.dtpm.cl/descargas/gtfs/GTFS_20261003.zip'),
}

# Paraphrases of aggregate findings; omit names, addresses and individual submissions.
EVIDENCE = [
    ('prc', 'edificacion', 'Providencia', 'Equipamiento público de salud', 'Hubo apoyo a aumentar parámetros del Hospital del Salvador mediante incentivos de sustentabilidad y espacio público, y también apoyo a una alternativa distinta por parte del Servicio de Salud.', 14),
    ('prc', 'usos_patrimoniales', 'Providencia', 'Usos de suelo patrimonial', 'Las observaciones discreparon sobre los usos compatibles con los sectores residenciales y patrimoniales, en particular sobre patentes de alcohol y actividad nocturna.', 16),
    ('sea', 'impactos', 'Región Metropolitana', 'Línea 7: temas de las reclamaciones ciudadanas', 'Los temas incluyeron localización, Parque Forestal, salud y ruido ferroviario, aguas superficiales y subterráneas, grupos humanos, patrimonio y cumplimiento de normas de participación.', 2),
    ('sea', 'respuesta', 'Región Metropolitana', 'Línea 7: decisión sobre reclamaciones', 'El Comité rechazó las reclamaciones de observantes y resolvió incorporar de oficio a la RCA observaciones que no figuraban en ella, pero que sí habían sido consideradas en la evaluación.', 3),
    ('ems', 'seguridad', 'Santiago', 'Seguridad percibida', 'Las mujeres encuestadas manifestaron mayor inseguridad en transporte y espacio público que los hombres encuestados.', 17),
    ('ems', 'espacio_publico', 'Santiago', 'Distribución de espacio e inversión', 'La mayoría de las respuestas priorizó dar más espacio a bicicletas, caminata y transporte público; la inversión mostró una tendencia similar.', 19),
    ('ems', 'bicicleta', 'Santiago', 'Barreras al uso de bicicleta', 'Entre quienes no usaron bicicleta en su viaje principal, destacaron la distancia y el temor a accidentes y asaltos; la infraestructura ciclista en la ruta fue el principal facilitador.', 20),
    ('ems', 'accesibilidad', 'Santiago', 'Accesibilidad percibida', 'La percepción de acceso a destinos habituales fue en general positiva, aunque menor entre usuarios de modos motorizados.', 21),
]


def download(source, directory):
    org, title, url = SOURCES[source]
    suffix = '.xlsx' if source.startswith('sae_') else '.zip' if source.startswith('red_') else '.pdf'
    path = directory / (source + suffix)
    if not path.exists():
        with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60) as response:
            content = response.read(40_000_001)
    else:
        content = path.read_bytes()
    signature = b'%PDF' if suffix == '.pdf' else b'PK'
    if len(content) > 40_000_000 or not content.startswith(signature):
        raise ValueError(f'Unexpected file at source {source}')
    if not path.exists():
        path.write_bytes(content)
    return path, dict(id=source, organismo=org, titulo=title, url=url,
                      sha256=hashlib.sha256(content).hexdigest())


def pdf_pages(path):
    result = subprocess.run(['pdftotext', '-layout', str(path), '-'], check=True,
                            capture_output=True)
    return result.stdout.decode().split('\f')


def indicators(pages):
    def row(source, key, territory, year, value, unit, page):
        return dict(fuente_id=source, clave=key, territorio=territory, anio=year,
                    valor=value, unidad=unit, pagina=page)

    records = [row('prc', 'ingresos_en_plazo', 'Providencia', 2023, 5, 'observaciones', 14),
               row('prc', 'ingresos_fuera_de_plazo', 'Providencia', 2023, 1, 'observaciones', 14),
               row('sea', 'reclamaciones_observantes', 'Región Metropolitana', 2022, 2, 'reclamaciones', 2),
               row('ems', 'mas_espacio_automovil', 'Santiago', 2024, 20, 'porcentaje_respuestas', 19)]
    assert 'ingresaron cinco observaciones' in pages['prc'][13]
    assert '20% indicó' in pages['ems'][18]
    for mode, trips, share in re.findall(r'^\s*(Automóvil|Bus|Metro|Bus-metro|Taxi/apps|Motos|Ciclos|Caminata|Otros)\s+[\d.]+\s+[\d,]+%\s+([\d.]+)\s+([\d,]+)%', pages['ems'][9], re.M):
        records.extend([row('ems', f'viajes_{mode}', 'Santiago', 2024, trips.replace('.', ''), 'viajes_expandidos_sin_correccion_caminata', 10),
                        row('ems', f'particion_{mode}', 'Santiago', 2024, share.replace(',', '.'), 'porcentaje_viajes_sin_correccion_caminata', 10)])
    assert sum(r['clave'].startswith('viajes_') for r in records) == 9
    def regional_last(source, page, columns):
        match = re.search(r'^Metropolitana\s+(.+)$', pages[source][page - 1], re.M)
        if match is None or len(match[1].split()) != columns:
            raise ValueError(f'Missing regional row in {source} p. {page}')
        return match[1].split()[-1]

    for key, page in [('trabajo', 26), ('autonomo', 28), ('subsidios', 30), ('monetario', 32)]:
        source = 'casen_ingreso'
        records.append(row(source, f'{key}_promedio_mensual_hogar', 'Región Metropolitana', 2024,
                           regional_last(source, page, 9).replace('.', ''), 'CLP_noviembre_2024', page))
    source = 'casen_pobreza'
    for key, page in [('pobreza_por_ingresos', 24), ('pobreza_extrema_por_ingresos', 26)]:
        records.append(row(source, key, 'Región Metropolitana', 2024, regional_last(source, page, 8).replace(',', '.'), 'porcentaje_personas', page))
    return records


def poverty(source, path):
    with ZipFile(path) as book:
        shared = ET.fromstring(book.read('xl/sharedStrings.xml'))
        strings = [''.join(node.text or '' for node in item.findall('.//{*}t')) for item in shared]
        sheet = ET.fromstring(book.read('xl/worksheets/sheet1.xml'))
    records = []
    for row in sheet.findall('.//{*}row'):
        fields = {}
        for cell in row:
            val = cell.findtext('{*}v')
            if val is not None:
                fields[cell.attrib['r'].rstrip('0123456789')] = strings[int(val)] if cell.get('t') == 's' else val
        code = fields.get('A', '')
        if not re.fullmatch(r'13\d{3}', code):
            continue
        records.append(dict(fuente_id=source, codigo_comuna=code, comuna=fields['C'], anio=2024,
                            poblacion=fields['D'], personas_estimadas=fields['E'], proporcion=fields['F'],
                            limite_inferior=fields['G'], limite_superior=fields['H'],
                            en_muestra_casen={'Sí': True, 'No': False}[fields['I']], metodo=fields['J']))
    assert len({r['codigo_comuna'] for r in records}) == len(records) == 52
    return records


def distance(origin, point):
    lat, lon = map(math.radians, origin)
    a, b = map(math.radians, point)
    h = math.sin((a - lat) / 2)**2 + math.cos(lat) * math.cos(a) * math.sin((b - lon) / 2)**2
    return 12_742_000 * math.asin(math.sqrt(h))


def transit(source, path):
    with ZipFile(path) as feed:
        def rows(name):
            with io.TextIOWrapper(feed.open(name + '.txt'), encoding='utf-8-sig', newline='') as handle:
                yield from csv.DictReader(handle)

        assert next(rows('feed_info'))['feed_version'] == 'V168.20261003'
        def coord(row):
            return float(row['stop_lat']), float(row['stop_lon'])
        raw_stops = [r for r in rows('stops') if r['stop_lat'] and r['stop_lon']]
        center = coord(next(r for r in raw_stops if r['stop_id'] == 'PC463'))
        stops = {}
        for r in raw_stops:
            lat, lon = coord(r)
            d = distance(center, (lat, lon))
            if d <= 500:
                stops[r['stop_id']] = dict(fuente_id=source, stop_id=r['stop_id'], nombre=r['stop_name'],
                                          latitud=lat, longitud=lon, distancia_m=d,
                                          location_type=r['location_type'] or 0,
                                          wheelchair_boarding=r['wheelchair_boarding'] or 0)
        trips = {r['trip_id']: r for r in rows('trips')}
        frequency = defaultdict(list)
        for r in rows('frequencies'):
            frequency[r.pop('trip_id')].append(r)
        times = []
        for r in rows('stop_times'):
            if r['stop_id'] not in stops:
                continue
            trip = trips[r['trip_id']]
            times.append(dict(fuente_id=source, stop_id=r['stop_id'], trip_id=r['trip_id'],
                              stop_sequence=r['stop_sequence'], route_id=trip['route_id'],
                              service_id=trip['service_id'], destino=trip['trip_headsign'] or None,
                              salida_gtfs=r['departure_time'] or None, frecuencias=frequency.get(r['trip_id'], [])))
        route_ids = {r['route_id'] for r in times}
        routes = [dict(fuente_id=source, route_id=r['route_id'], codigo=r['route_short_name'] or None,
                       nombre=r['route_long_name'] or None, route_type=r['route_type'])
                  for r in rows('routes') if r['route_id'] in route_ids]
        exceptions = defaultdict(list)
        for r in rows('calendar_dates'):
            exceptions[r.pop('service_id')].append(r)
        calendar = {r.pop('service_id'): r for r in rows('calendar')}
        services = [dict(fuente_id=source, service_id=s, calendario=calendar.get(s, {}), excepciones=exceptions[s])
                    for s in sorted({r['service_id'] for r in times})]
        assert len(stops) > 1 and times and len(routes) == len(route_ids)
        return dict(red_paradas=list(stops.values()), red_recorridos=routes, red_servicios=services, red_horarios=times)


KEYS = {
    'fuentes': ('id',), 'evidencia': ('fuente_id', 'clave'),
    'indicadores': ('fuente_id', 'clave', 'territorio', 'anio'), 'pobreza_comunal': ('fuente_id', 'codigo_comuna'),
    'red_paradas': ('fuente_id', 'stop_id'), 'red_recorridos': ('fuente_id', 'route_id'),
    'red_servicios': ('fuente_id', 'service_id'), 'red_horarios': ('fuente_id', 'stop_id', 'trip_id', 'stop_sequence'),
}


def psql(sql):
    # As in connect-db.sh, read only the literal PG settings and never source .env.
    env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
    settings = {'PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'}
    for line in (ROOT / '.env').read_text().splitlines():
        key, _, value = line.partition('=')
        if key in settings and value:
            env[key] = value
    if not settings <= env.keys():
        raise SystemExit('Missing PostgreSQL settings in .env; see connect-db.sh')
    env.update(PGSSLMODE='require', PGCONNECT_TIMEOUT='8', PGGSSENCMODE='disable')
    return subprocess.run(['psql', '-X', '-w', '-At', '-v', 'ON_ERROR_STOP=1'],
                          input=sql, text=True, env=env, check=True, stdout=subprocess.PIPE).stdout


def load(data):
    commands = ['begin;', 'set local standard_conforming_strings = on;', (ROOT / 'sql/002_croma.sql').read_text()]
    checks = []
    for table, keys in KEYS.items():
        rows = data[table]
        assert rows and len({tuple(r[k] for k in keys) for r in rows}) == len(rows), table
        relation = 'croma.' + table
        cols = list(rows[0])
        updates = ', '.join(f'{c}=excluded.{c}' for c in cols if c not in keys)
        payload = json.dumps(rows, ensure_ascii=False).replace("'", "''")
        commands.append(f"insert into {relation} ({', '.join(cols)}) select {', '.join(cols)} from jsonb_populate_recordset(null::{relation}, '{payload}') on conflict ({', '.join(keys)}) do update set {updates};")
        checks.append(f"select '{table}', count(*) from (select * from jsonb_populate_recordset(null::{relation}, '{payload}') intersect select * from {relation}) as verified;")
    psql('\n'.join([*commands, 'commit;']))
    verified = dict(line.split('|') for line in psql('\n'.join(checks)).splitlines())
    for table in KEYS:
        if int(verified[table]) != len(data[table]):
            raise RuntimeError(f'Read-back mismatch in croma.{table}')
        print(f'croma.{table}: {verified[table]} verified rows')


def run(directory, dry_run):
    with ThreadPoolExecutor() as pool:
        downloaded = dict(zip(SOURCES, pool.map(lambda source: download(source, directory), SOURCES)))
    paths = {k: v[0] for k, v in downloaded.items()}
    pages = {k: pdf_pages(p) for k, p in paths.items() if p.suffix == '.pdf'}
    data = dict(fuentes=[v[1] for v in downloaded.values()],
                evidencia=[dict(zip(('fuente_id', 'clave', 'territorio', 'tema', 'resumen', 'pagina'), row))
                           for row in EVIDENCE], indicadores=indicators(pages),
                pobreza_comunal=[r for k in SOURCES if k.startswith('sae_') for r in poverty(k, paths[k])])
    data.update(transit('red_20261003', paths['red_20261003']))
    if dry_run:
        print({table: len(rows) for table, rows in data.items()})
    else:
        load(data)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--download-dir', type=Path, help='Retain source files in this directory')
    parser.add_argument('--dry-run', action='store_true', help='Download and parse without writing to Supabase')
    args = parser.parse_args()
    if args.download_dir:
        args.download_dir.mkdir(parents=True, exist_ok=True)
        run(args.download_dir, args.dry_run)
    else:
        with TemporaryDirectory(prefix='metrics-croma-') as tmp:
            run(Path(tmp), args.dry_run)
