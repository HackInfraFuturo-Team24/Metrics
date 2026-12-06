#!/usr/bin/env python3
"""Load the Team 14 snapshot into santiago (sql/015_santiago_team14.sql)."""
# /// script
# requires-python = ">=3.10"
# dependencies = ["psycopg[binary]==3.3.3"]
# ///

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import os
from pathlib import Path
import subprocess

import psycopg
from psycopg.types.json import Jsonb


ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / 'sql/015_santiago_team14.sql'
REV = '1b9ac4ba86a21897cc65db4edc89295924fc99da'
BASE = f'https://github.com/platanus-hack/platanus-hack-26-cl-team-14/blob/{REV}/'
SCOPES = ('data/mvp', 'data/validation', 'data/replays', 'web/data', 'context/research')
DOCS = {
    'santiago-data-catalog.md', 'land-use.md', 'land-use-blocks.md',
    'data-sources-buildings-activity.md', 'santiago-roof-heights.md',
    'santiago-source-joins.md', 'santiago-transport-verified.md',
    'v1-building-activity-coverage.md', 'santiago-floor-area-job-score.md',
}
# Index the core urban layers. Original files outside this list are still archived.
MVP_SQL = {
    'activity_points.csv', 'blocks.csv', 'building_permits.csv', 'buildings.geojson',
    'communes.csv', 'communes.geojson', 'communes_urban.geojson', 'cycleways.geojson',
    'event_venues.json', 'health_points.csv', 'higher_ed.csv', 'land_use.csv',
    'land_use_blocks.csv', 'metro_planned.geojson', 'named_places.csv',
    'roads.geojson', 'schools.csv', 'site_inputs.csv',
}
WEB_SQL = {
    'estadio_monumental_parts.geojson', 'estadio_nacional_parts.geojson',
    'green_areas.geojson.gz', 'ground.geojson', 'mapocho_detail.geojson',
    'metro_tracks.geojson.gz', 'mut_parts.geojson', 'open_surfaces.geojson.gz',
    'santiago_landmarks.geojson', 'stops.json',
}
QUERYABLE = {f'data/mvp/{name}' for name in MVP_SQL} | {f'web/data/{name}' for name in WEB_SQL}
MODELED = {
    'fan_base', 'jobs', 'jobs_2026', 'jobs_landuse', 'shopping_huff',
    'car_colour_proxy', 'car_mix', 'car_bodies', 'car_paths', 'transit_paths',
    'travel_times', 'travel_times_blocks', 'station_score_run',
    'car_routes', 'local_mover_routes', 'event_car_routes', 'event_transit_routes',
    'event_transit_access', 'station_access_baseline', 'station_access_routes',
    'station_access_routes_grecia_larrain', 'editable_transit',
}
CHUNK = 512 * 1024
LIMIT = 500_000_000


def git(repo, *args):
    return subprocess.check_output(['git', '-C', repo, *args])


def underlying(path):
    return path.removesuffix('.gz')


def paths(repo):
    for path in git(repo, 'ls-tree', '-rz', '--name-only', REV, '--', *SCOPES).decode().split('\0'):
        if not path:
            continue
        name = Path(path).name
        if path.startswith('context/research/') and name.endswith('.md') and name not in DOCS:
            continue
        if Path(underlying(path)).suffix in {'.md', '.json', '.geojson', '.csv', '.bin', '.i16', '.spc', '.xml'} or name == 'SHA256SUMS':
            yield path


def evidence_type(path):
    stem = Path(underlying(path)).stem
    if path.endswith('.md') or stem in {'SHA256SUMS', 'query'}:
        return 'documentacion'
    if '/replays/' in path or stem in MODELED or path.startswith('context/research/mapocho/') or 'optional-' in stem or stem.startswith(('v4_', 'v5_', 'metro_closure_', 'metro_full_closure')):
        return 'modelo_o_escenario'
    if stem.startswith(('city_building', 'city_footprints')):
        return 'mezcla_osm_e_imputacion'
    if stem == 'buildings':
        return 'huellas_osm_y_alturas_mixtas'
    if stem == 'satellite_roof_heights':
        return 'alturas_estimadas'
    if stem == 'land_use':
        return 'superficie_construida_no_normativa'
    if stem == 'land_use_blocks':
        return 'cruce_espacial_derivado'
    if stem == 'metro_planned':
        return 'infraestructura_planificada'
    return 'fuente_o_derivado_ver_documentacion'


def documentation(path):
    if path.startswith('web/data/'):
        return BASE + 'context/research/santiago-data-catalog.md'
    if path.startswith('data/replays/'):
        return BASE + 'data/replays/README.md'
    if Path(path).name.startswith('land_use'):
        return BASE + 'context/research/land-use-blocks.md'
    if path.startswith(('data/validation/', 'context/research/')):
        return BASE + 'context/research/santiago-data-catalog.md'
    return BASE + 'data/mvp/README.md'


def point(attrs):
    for lon_key, lat_key in [('longitude', 'latitude'), ('stop_lon', 'stop_lat'), ('lon', 'lat')]:
        lon, lat = attrs.get(lon_key), attrs.get(lat_key)
        if lon in ('', None) or lat in ('', None):
            continue
        x, y = float(lon), float(lat)
        if math.isfinite(x) and math.isfinite(y) and -180 <= x <= 180 and -90 <= y <= 90 and (x, y) != (0, 0):
            return {'type': 'Point', 'coordinates': [x, y]}
    return None


def unpack(path, data):
    if path not in QUERYABLE:
        return 'archivo', []
    ext = Path(underlying(path)).suffix
    if path.endswith('.gz'):
        data = gzip.decompress(data)
    if ext == '.geojson':
        source = json.loads(data)
        if source['type'] != 'FeatureCollection':
            raise ValueError(f'{path}: expected a GeoJSON FeatureCollection')
        records = [({**(f.get('properties') or {}), **({'_feature_id': f['id']} if 'id' in f else {})}, f.get('geometry'))
                   for f in source['features']]
    elif ext == '.json':
        source = json.loads(data)
        rows = source if path == 'web/data/stops.json' else source['venues']
        records = [(attrs, point(attrs)) for attrs in rows]
    else:
        records = []
        for attrs in csv.DictReader(io.StringIO(data.decode('utf-8-sig'), newline='')):
            if None in attrs or None in attrs.values():
                raise ValueError(f'{path}: malformed CSV row {len(records) + 1}')
            records.append((attrs, point(attrs)))
    if not records:
        raise ValueError(f'{path}: source contains no data')
    return ext[1:], records


def prepare(repo):
    for path in paths(repo):
        raw = git(repo, 'show', f'{REV}:{path}')
        if raw.startswith(b'version https://git-lfs.github.com/spec/') or not raw:
            raise ValueError(f'{path}: missing file contents')
        mode, rows = unpack(path, raw)
        stored = raw if path.endswith('.gz') else gzip.compress(raw, compresslevel=6, mtime=0)
        codec = 'original' if path.endswith('.gz') else 'gzip'
        chunks = (len(stored) + CHUNK - 1) // CHUNK
        yield ((path, BASE + path, documentation(path), evidence_type(path), mode,
                hashlib.sha256(raw).hexdigest(), len(raw), codec, len(stored), chunks, len(rows)), stored, rows)


def pg_env(config):
    keys = {'PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'}
    settings = {}
    for line in config.read_text().splitlines():
        key, sep, value = line.partition('=')
        if sep and key in keys and value:
            settings[key[2:].lower()] = value
    if set(settings) != {key[2:].lower() for key in keys}:
        raise ValueError('Expected PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD in the environment file')
    settings['dbname'] = settings.pop('database')
    return dict(settings, sslmode='require', connect_timeout=8, gssencmode='disable')


def verify(cur, manifest):
    actual = cur.execute('select * from santiago.fuentes').fetchall()
    if sorted(actual) != sorted(row for row, _, _ in manifest):
        raise ValueError('Database source catalog does not match the pinned snapshot')
    counts = cur.execute('select archivo, count(*) from santiago.registros group by archivo').fetchall()
    if dict(counts) != {row[0]: row[-1] for row, _, _ in manifest if row[-1]}:
        raise ValueError('Database row counts do not match the parsed files')
    digests = dict(cur.execute("""
        select archivo, encode(extensions.digest(string_agg(contenido, ''::bytea order by parte), 'sha256'), 'hex')
        from santiago.archivos group by archivo
    """).fetchall())
    if digests != {row[0]: digest for row, digest, _ in manifest}:
        raise ValueError('Database archive checksums do not match the source files')
    for role in ('anon', 'authenticated'):
        if cur.execute("select has_schema_privilege(%s, 'santiago', 'USAGE')", (role,)).fetchone()[0]:
            raise ValueError(f'Unexpected schema access for {role}')
    geometry = cur.execute('select count(geom) from santiago.registros').fetchone()[0]
    if geometry != sum(count for _, _, count in manifest):
        raise ValueError('PostGIS geometry count does not match the source files')
    print(f'Verified {len(manifest):,} files, {sum(dict(counts).values()):,} queryable rows, {geometry:,} geometries')


def execute(args):
    entries = prepare(args.source)
    manifest = []
    if args.dry_run:
        for row, _, records in entries:
            print(row[4], row[-1], sum(geom is not None for _, geom in records), row[8], row[0], sep='\t')
        return
    config = pg_env(args.env_file)
    migration = MIGRATION.read_text()
    with psycopg.connect(**config) as conn, conn.cursor() as cur:
        cur.execute("select pg_advisory_xact_lock(hashtext('metrics.santiago.team14'))")
        exists = cur.execute("select to_regnamespace('santiago') is not null").fetchone()[0]
        if exists and not cur.execute("""
            select exists (select from public.registro_cargas
                           where tabla = 'santiago.fuentes' and fuente_url = %s)
        """, (BASE + 'data/mvp/README.md',)).fetchone()[0]:
            raise ValueError('santiago already exists and does not belong to this import')
        before = cur.execute('select pg_database_size(current_database())').fetchone()[0]
        if not exists:
            cur.execute(migration)
            cur.execute('create temp table staged (fila integer, atributos jsonb, geom jsonb) on commit drop')
        for row, stored, records in entries:
            manifest.append((row, hashlib.sha256(stored).hexdigest(), sum(geom is not None for _, geom in records)))
            if exists:
                continue
            cur.execute('insert into santiago.fuentes values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)', row)
            with cur.copy('copy santiago.archivos (archivo, parte, contenido) from stdin (format binary)') as copy:
                copy.set_types(['text', 'int4', 'bytea'])
                for part, offset in enumerate(range(0, len(stored), CHUNK), 1):
                    copy.write_row((row[0], part, stored[offset:offset + CHUNK]))
            if records:
                with cur.copy('copy staged from stdin') as copy:
                    for i, (attrs, geometry) in enumerate(records, 1):
                        copy.write_row((i, Jsonb(attrs), Jsonb(geometry) if geometry is not None else None))
                cur.execute('''insert into santiago.registros
                    select %s, fila, %s, atributos,
                           extensions.st_force2d(extensions.st_geomfromgeojson(geom))
                    from staged''', (row[0], row[1]))
                cur.execute('truncate staged')
            print(f'{row[-1]:>7,}  {row[0]}', flush=True)
        if not manifest:
            raise ValueError('The pinned repository returned no data')
        if not exists:
            size = cur.execute("""select sum(pg_total_relation_size(oid))
                from pg_class where relnamespace = 'santiago'::regnamespace and relkind = 'r'""").fetchone()[0]
            if before + size >= LIMIT:
                raise ValueError(f'Import would exceed the database size budget: {before + size:,} bytes')
            cur.execute("""insert into public.registro_cargas
                (tabla, fuente, organismo, fuente_url, cobertura, filas, cargado_por, script, notas)
                values ('santiago.fuentes', %s, 'Platanus Hack Team 14', %s, %s, %s, %s, %s, %s)""",
                ('Santiaguito: snapshot catalog', BASE + 'data/mvp/README.md', 'Santiago and Región Metropolitana; varies by file',
                 len(manifest), args.loaded_by, 'scripts/cargar_santiago.py', 'Private schema; see santiago.fuentes for dataset-level provenance.'))
            cur.execute('''insert into supabase_migrations.schema_migrations (version, name, statements)
                           values (%s, %s, %s)''', ('20261206180000', MIGRATION.stem, [migration]))
            verify(cur, manifest)
    with psycopg.connect(**config) as conn, conn.cursor() as cur:
        verify(cur, manifest)
        print('Database size:', cur.execute('select pg_size_pretty(pg_database_size(current_database()))').fetchone()[0])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Path to a clone of the Team 14 repository')
    parser.add_argument('--env-file', type=Path, default=ROOT / '.env')
    parser.add_argument('--loaded-by', default=os.environ.get('CARGADO_POR', 'Hermes Agent'))
    parser.add_argument('--dry-run', action='store_true')
    execute(parser.parse_args())
