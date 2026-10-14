#!/usr/bin/env bash
set -euo pipefail
: "${BASE_URL:?Missing deployment URL}"
# GitHub's signed, short-lived token; never print it or send it to the data source.
token=$(curl --silent --show-error --fail --max-time 20 \
  -H "Authorization: Bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}" \
  "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=filmee-bms-tracker" | jq -er '.value')
body=$(mktemp)
trap 'rm -f "$body"' EXIT
for attempt in 1 2 3; do
  status=$(curl --silent --show-error --max-time 65 -o "$body" -w '%{http_code}' \
    -X POST -H "Authorization: Bearer ${token}" "${BASE_URL%/}/api/bookmyshow-refresh?tracker=1") || status=000
  if [[ "$status" == 200 ]] && jq -e '.status == "available" and .movies > 0' "$body" >/dev/null 2>&1; then
    jq -c . "$body"
    if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
      jq -r '"Prepared BMS tracker: \(.movies) films, \(.eligibleMovies) eligible. Daily history: \(.withDailyHistory); seven-day history: \(.withWeeklyHistory). Source updated: \(.sourceUpdatedAt). Checked: \(.preparedAt). Unmatched events: \(.unmatched | length)."' "$body" >> "$GITHUB_STEP_SUMMARY"
    fi
    exit 0
  fi
  echo "Tracker refresh attempt ${attempt}: HTTP ${status}" >&2
  jq -c '{status,reason}' "$body" 2>/dev/null || true
  if [[ "$status" == 401 || "$status" == 403 ]]; then break; fi
  if (( attempt < 3 )); then sleep $(( attempt * 10 )); fi
 done
 echo 'Tracker refresh failed; the prior successful publication is preserved.' >&2
 exit 1
