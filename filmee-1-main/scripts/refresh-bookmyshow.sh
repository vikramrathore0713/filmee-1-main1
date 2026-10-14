#!/usr/bin/env bash
set -euo pipefail
: "${BASE_URL:?BASE_URL is required}"
response_dir=$(mktemp -d)
trap 'rm -rf "$response_dir"' EXIT
page=1
total=1
refreshed=0
withheld=0
delayed=0
declare -A seen
renew_identity() {
  local payload
  if ! payload=$(curl --fail --silent --show-error --max-time 15 \
    -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
    "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=filmee-bookmyshow"); then
    echo '::error::Could not request the scheduled refresh identity.' >&2
    return 1
  fi
  if ! identity=$(jq -er '.value | select(type == "string" and length > 0)' <<< "$payload" 2>/dev/null); then
    echo '::error::The scheduled refresh identity response was invalid.' >&2
    return 1
  fi
  echo "::add-mask::$identity" >&2
}
request_json() {
  local query=$1 timeout=$2 code attempt
  for attempt in 1 2; do
    renew_identity || return 1
    code=000
    # Never follow a redirect with the refresh identity. Use the canonical host
    # and require an actual JSON 200 response; curl --fail accepts HTTP 3xx.
    if code=$(curl --silent --show-error --max-time "$timeout" \
      --output "$response_dir/body" --write-out '%{http_code}' \
      -X POST -H "Authorization: Bearer $identity" "${BASE_URL}/api/bookmyshow-refresh?${query}"); then
      if [[ "$code" == 200 ]]; then
        if jq -e 'type == "object"' "$response_dir/body" >/dev/null 2>&1; then
          cat "$response_dir/body"
          return 0
        fi
        echo "::error::BookMyShow refresh ${query}: expected JSON, received an invalid response." >&2
        return 1
      fi
      if [[ "$code" == 3?? ]]; then
        echo "::error::BookMyShow refresh ${query}: HTTP ${code} redirect. BASE_URL must use the canonical deployment host." >&2
        return 1
      fi
      if [[ "$code" != 429 && "$code" != 5?? ]]; then
        echo "::error::BookMyShow refresh ${query}: HTTP ${code}." >&2
        return 1
      fi
    fi
    if [[ "$attempt" == 1 ]]; then
      echo "::warning::BookMyShow refresh ${query}: HTTP ${code}; retrying automatically." >&2
      sleep 2
    fi
  done
  echo "::error::BookMyShow refresh ${query}: request failed after two attempts (HTTP ${code})." >&2
  return 1
}
warm_source() {
  local source_index=$1 source_result
  if source_result=$(request_json "source=${source_index}" 65); then
    if jq -e '.status == "available" and .count > 0' <<< "$source_result" >/dev/null; then
      jq -c . <<< "$source_result"
      return 0
    fi
    jq -c . <<< "$source_result"
  fi
  echo "Regional source ${source_index} remains delayed; the scan reports its coverage." >&2
  return 1
}
inventory=$(request_json inventory=1 20) || exit 1
jq -e '.sources | type == "array" and length > 0 and length <= 20' <<< "$inventory" >/dev/null
# Serial warming avoids provider contention. Successful daily records
# are reused, so subsequent runs only retry failed/new regional sources.
for source_index in $(jq -r '.sources[].index' <<< "$inventory"); do
  if ! warm_source "$source_index"; then :; fi
done
while (( page <= total )); do
  if ! result=$(request_json "page=${page}" 65); then
    echo 'Daily source discovery failed; existing verified observations remain bounded and labelled.' >&2
    exit 1
  fi
  total=$(jq -r '.totalPages' <<< "$result")
  jq -e '.totalPages >= 0 and .totalPages <= 500 and (.movies | type == "array")' <<< "$result" >/dev/null
  if (( page == 1 )); then
    jq -c '{totalPages,catalogueSize,sources,window}' <<< "$result"
    source_delayed=$(jq '[.sources[] | select(.reason)] | length' <<< "$result")
    delayed=$((delayed + source_delayed))
  fi
  for id in $(jq -r '.movies[]' <<< "$result"); do
    if [[ ${seen[$id]+present} ]]; then continue; fi
    seen[$id]=1
    if ! observation=$(request_json "movie=${id}" 65); then
      delayed=$((delayed + 1))
      continue
    fi
    jq -c --arg movie "$id" '{movie:$movie,status,listings,reason}' <<< "$observation"
    if jq -e '.status == "available"' <<< "$observation" >/dev/null; then
      refreshed=$((refreshed + 1))
    elif jq -e '.reason as $reason | ["source_release_mismatch","source_release_not_eligible","source_credits_unverified","source_title_mismatch","source_listings_ambiguous","source_movie_not_listed"] | index($reason) != null' <<< "$observation" >/dev/null; then
      withheld=$((withheld + 1))
    elif jq -e '.status != "ineligible"' <<< "$observation" >/dev/null; then
      delayed=$((delayed + 1))
    fi
  done
  page=$((page + 1))
done
echo "Daily BookMyShow refresh: ${refreshed} verified films, ${withheld} unverified or out-of-window films withheld, ${delayed} fetch/cache/source failures."
(( delayed == 0 ))
