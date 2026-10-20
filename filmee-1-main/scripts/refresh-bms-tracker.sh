#!/usr/bin/env bash
set -euo pipefail
: "${BASE_URL:?Missing deployment URL}"
body=$(mktemp)
trap 'rm -f "$body"' EXIT
request() {
  local query=$1 status token attempt
  for attempt in 1 2; do
    # Renew before every request; never print/send the identity to a data source.
    token=$(curl --silent --show-error --fail --max-time 20 \
      -H "Authorization: Bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}" \
      "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=filmee-bms-tracker" | jq -er '.value') || return 1
    echo "::add-mask::$token" >&2
    status=$(curl --silent --show-error --max-time 65 -o "$body" -w '%{http_code}' \
      -X POST -H "Authorization: Bearer ${token}" "${BASE_URL%/}/api/bookmyshow-refresh?tracker=1${query}") || status=000
    if [[ "$status" == 200 ]] && jq -e 'type == "object"' "$body" >/dev/null 2>&1; then cat "$body"; return 0; fi
    echo "Tracker refresh attempt ${attempt}: HTTP ${status}" >&2
    jq -c '{status,reason}' "$body" 2>/dev/null || true
    if [[ "$status" != 000 && "$status" != 5?? ]]; then return 1; fi
    if (( attempt < 2 )); then sleep 2; fi
  done
  return 1
}
inventory=$(request '&inventory=1') || exit 1
jq -e '.movies | type == "array" and length > 0 and length <= 100' <<< "$inventory" >/dev/null
failed=0
for id in $(jq -r '.movies[].movieId' <<< "$inventory" | sort -u); do
  extra=''
  if [[ "${FORCE_BMS_REFRESH:-false}" == true ]]; then extra='&force=1'; fi
  if result=$(request "&movie=${id}${extra}"); then
    jq -c . <<< "$result"
    if ! jq -e '.status == "available"' <<< "$result" >/dev/null; then failed=$((failed+1)); fi
  else failed=$((failed+1)); fi
done
result=$(request '') || exit 1
jq -e '.status == "available" and .movies > 0 and (.eligibleMovies | type == "number") and .eligibleMovies > 0 and (.withDailyHistory | type == "number") and (.withWeeklyHistory | type == "number") and (.preparedAt | type == "string") and (.sourceUpdatedAt | type == "string")' <<< "$result" >/dev/null
jq -c . <<< "$result"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  jq -r '"Prepared BMS tracker: \(.movies) films, \(.eligibleMovies) eligible. Daily history: \(.withDailyHistory); seven-day history: \(.withWeeklyHistory). Checked: \(.preparedAt). Withheld events: \(.unmatched | length)."' <<< "$result" >> "$GITHUB_STEP_SUMMARY"
fi
if (( failed > 0 )); then echo "${failed} BMS movie refreshes remain delayed; saved observations are bounded." >&2; exit 1; fi
