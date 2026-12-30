#!/usr/bin/env bash
# Pure release decision. The workflow obtains TIP_SHA by fetching main; this
# script validates event evidence and never treats a stale SHA as publishable.
set -euo pipefail
sha_ok() { [[ "$1" =~ ^[0-9a-f]{40}$ ]]; }
fail() { echo "::error title=Pages bloqueado::$*" >&2; exit 1; }
mode=${1:-candidate}
tip=${TIP_SHA:-}
sha_ok "$tip" || fail "No se pudo confirmar el SHA de main."
if [[ "$mode" == "candidate" ]]; then
  case "${EVENT_NAME:-}" in
    workflow_dispatch)
      [[ "${REF:-}" == refs/heads/main ]] || fail "La publicación manual se permite solo desde main."
      candidate=${SHA:-}; manual=true
      ;;
    workflow_run)
      # GitHub cancela el verify que espera cuando entra otra fusión. Ese SHA ya
      # no es main: se omite sin error. Si aún es la punta, nadie más lo prueba.
      if [[ "${RUN_EVENT:-}" == push && "${CONCLUSION:-}" == cancelled ]] &&
        sha_ok "${HEAD_SHA:-}" && [[ "$HEAD_SHA" != "$tip" ]]; then
        printf 'sha=%s\nmanual=false\npublish=false\n' "$HEAD_SHA" >> "$GITHUB_OUTPUT"
        echo "::notice title=Verificación superada::verify de $HEAD_SHA se canceló y main ya está en $tip. No se publica ese SHA."
        exit 0
      fi
      [[ "${RUN_EVENT:-}" == push && "${CONCLUSION:-}" == success ]] ||
        fail "verify terminó en ${CONCLUSION:-sin veredicto} (evento ${RUN_EVENT:-desconocido}). No se publica."
      candidate=${HEAD_SHA:-}; manual=false
      ;;
    *) fail "Evento de publicación no válido." ;;
  esac
  sha_ok "$candidate" || fail "No se pudo confirmar el SHA verificado."
  printf 'sha=%s\nmanual=%s\n' "$candidate" "$manual" >> "$GITHUB_OUTPUT"
  if [[ "$candidate" != "$tip" ]]; then
    echo "publish=false" >> "$GITHUB_OUTPUT"
    echo "::notice title=Publicación obsoleta omitida::verify cubrió $candidate; main ya está en $tip. Se omite el build redundante."
  else
    echo "publish=true" >> "$GITHUB_OUTPUT"
  fi
elif [[ "$mode" == "tip" ]]; then
  candidate=${CANDIDATE_SHA:-}
  sha_ok "$candidate" || fail "No se pudo confirmar el SHA construido."
  if [[ "$candidate" != "$tip" ]]; then
    echo "skip=true" >> "$GITHUB_OUTPUT"
    echo "::warning title=Pages no pisa un main más nuevo::main está en $tip y el artefacto cubre $candidate. No se publica ese SHA."
  else
    echo "skip=false" >> "$GITHUB_OUTPUT"
  fi
else
  fail "Modo de compuerta no válido."
fi
