"""Genera el SQL de carga de public.elsoc_variables desde el listado oficial de variables de ELSOC.

Uso: python3 scripts/cargar_elsoc_preguntas.py [ruta.xlsx] --subir   (carga con psql usando PG* de .env, como connect-db.sh)
     python3 scripts/cargar_elsoc_preguntas.py [ruta.xlsx] > elsoc.sql  (solo genera el SQL)
Sin ruta, descarga el listado desde COES. Solo usa la biblioteca estándar.
"""
import io
import json
import pathlib
import re
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

URL = "https://coes.cl/wp-content/uploads/2025/05/Listado-de-Variables-ELSOC-2.xlsx"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def leer_xlsx(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t")))
    sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    filas = []
    for row in sheet.find("m:sheetData", NS).findall("m:row", NS):
        celdas = {}
        for c in row.findall("m:c", NS):
            col = re.match(r"[A-Z]+", c.get("r")).group()
            v = c.find("m:v", NS)
            if c.get("t") == "inlineStr":
                texto = "".join(t.text or "" for t in c.iter(f"{{{NS['m']}}}t"))
            elif v is None:
                texto = ""
            elif c.get("t") == "s":
                texto = shared[int(v.text)]
            else:
                texto = v.text
            celdas[col] = texto
        filas.append(celdas)
    columnas = sorted({k for f in filas for k in f}, key=lambda s: (len(s), s))
    return [[f.get(c, "") for c in columnas] for f in filas]


def lit(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return "'" + str(v).replace("'", "''") + "'"


def limpio(v):
    v = (v or "").strip()
    return None if v in ("", "-") else v


def si_no(v):
    return {"Si": True, "No": False}.get((v or "").strip())


def olas(fila, idx):
    out = []
    for col, i in idx.items():
        m = re.match(r"(ola|llamado)_(\d{4})_m([12])$", col)
        if m and (fila[i] or "").strip() == "Si":
            nombre = m.group(2) + (" llamado" if m.group(1) == "llamado" else "") + (" refresco" if m.group(3) == "2" else "")
            out.append(nombre)
    return out


def opciones(op, co):
    if not op or not co:
        return None
    o, c = [x.strip() for x in op.split("|")], [x.strip() for x in co.split("|")]
    if len(o) != len(c):
        return None
    try:
        return [(int(cc), oo) for oo, cc in zip(o, c)]
    except ValueError:
        return None


def filas_elsoc(data):
    filas = leer_xlsx(data)
    idx = {h.strip(): i for i, h in enumerate(filas[0])}
    g = lambda f, k: f[idx[k]] if k in idx else ""
    out = []
    for f in filas[1:]:
        codigo = limpio(g(f, "codigo_longitudinal"))
        if not codigo:
            continue
        op, co = limpio(g(f, "opciones_respuesta")), limpio(g(f, "codigos_respuesta"))
        pares = opciones(op, co)
        out.append({
            "variable": codigo, "pregunta": limpio(g(f, "fraseo_pregunta")), "item": limpio(g(f, "fraseo_item")),
            "etiquetas": {str(v): e for v, e in pares} if pares else None,
            "etiqueta": limpio(g(f, "etiqueta")), "modulo": limpio(g(f, "modulo")),
            "concepto_general": limpio(g(f, "concepto_general")), "concepto_especifico": limpio(g(f, "Concepto_especifico")),
            "preambulo": limpio(g(f, "preambulo_pregunta")), "tipo_pregunta": limpio(g(f, "tipo_pregunta")),
            "tipo_variable": limpio(g(f, "tipo_variable")), "opciones_texto": op, "codigos_texto": co,
            "olas": olas(f, idx), "variable_creada": si_no(g(f, "variable_creada")),
            "longitudinal": si_no(g(f, "var_longitudinal")), "publica": si_no(g(f, "var_publica")),
            "observaciones": limpio(g(f, "Observaciones")), "fuente_url": URL,
        })
    return out


def como_sql(filas):
    cols = list(filas[0])
    def val(c, v):
        if c == "etiquetas":
            return (lit(json.dumps(v, ensure_ascii=False)) + "::jsonb") if v else "null"
        if c == "olas":
            return "array[" + ",".join(lit(x) for x in v) + "]::text[]"
        return lit(v)
    upd = ",".join(f"{c}=excluded.{c}" for c in cols[1:]) + ",cargado_en=now()"
    lotes = []
    for i in range(0, len(filas), 150):
        vals = ",\n".join("(" + ",".join(val(c, f[c]) for c in cols) + ")" for f in filas[i:i + 150])
        lotes.append(f"insert into public.elsoc_variables ({','.join(cols)}) values\n{vals}\non conflict (variable) do update set {upd};")
    return "\n".join(lotes) + "\n"


def subir(sql):
    # Mismo formato literal CLAVE=valor que lee connect-db.sh; la contraseña nunca se imprime.
    env_path = pathlib.Path(__file__).resolve().parent.parent / ".env"
    claves = ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD")
    env = {}
    for linea in env_path.read_text().splitlines():
        k, _, v = linea.rstrip("\r").partition("=")
        if k in claves and _:
            env[k] = v
    faltan = [k for k in claves if not env.get(k)]
    if faltan:
        sys.exit(f"Falta en .env: {', '.join(faltan)}")
    env.update(PGSSLMODE="require", PGCONNECT_TIMEOUT="8", PGGSSENCMODE="disable")
    sql += "select count(*) as elsoc_variables from public.elsoc_variables;\n"
    subprocess.run(["psql", "-X", "--no-password", "--set=ON_ERROR_STOP=1", "--single-transaction", "--quiet", "-f", "-"],
                   input=sql.encode(), env={**env, "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin"}, check=True)


def main():
    args = [a for a in sys.argv[1:] if a != "--subir"]
    data = open(args[0], "rb").read() if args else urllib.request.urlopen(URL, timeout=90).read()
    filas = filas_elsoc(data)
    sql = como_sql(filas)
    subir(sql) if "--subir" in sys.argv else sys.stdout.write(sql)
    print(f"-- variables: {len(filas)} · con etiquetas: {sum(1 for f in filas if f['etiquetas'])}", file=sys.stderr)


if __name__ == "__main__":
    main()
