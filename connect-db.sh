#!/usr/bin/env bash
set -euo pipefail
set +x

config="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/.env"
if [[ ! -r "$config" ]]; then
  printf 'No se puede leer %s. Usa .env.example como plantilla.\n' "$config" >&2
  exit 1
fi
if ! command -v psql >/dev/null; then
  printf 'Instala el cliente PostgreSQL (psql).\n' >&2
  exit 1
fi

# Formato literal CLAVE=valor: no ejecuta el archivo ni interpreta la contraseña.
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE
while IFS= read -r line || [[ -n "$line" ]]; do
  line=${line%$'\r'}
  case "${line%%=*}" in
    PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD)
      if [[ "$line" == *=* ]]; then export "$line"; fi
      ;;
  esac
done < "$config"
for key in PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD; do
  if [[ -z ${!key:-} ]]; then
    printf 'Falta %s en .env.\n' "$key" >&2
    exit 1
  fi
done

export PGSSLMODE=require PGCONNECT_TIMEOUT=8 PGGSSENCMODE=disable
psql -X --no-password --set=ON_ERROR_STOP=1 --command='SELECT 1 AS conexion;' 
printf 'Conexión OK.\n'
