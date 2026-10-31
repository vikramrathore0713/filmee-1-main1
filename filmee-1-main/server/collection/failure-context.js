// Parser locations contain controlled names only, never source responses,
// arbitrary error messages, request URLs, credentials or stack traces.
const contracts=new Set(['film_contract','map_totals','format_prices','map_dates','us_extra_dates','australia_counts','uk_counts','uk_dates','uk_chain_counts','uk_date_coverage','worldwide_currency','new_zealand_counts','worldwide_expressions','worldwide_core_markets','worldwide_market_rows','worldwide_totals','map_languages','country_numbers','data_field','script_constants','us_supplement','chain_estimates','canada_rollup','worldwide_rows','market_fields']);
const reasons=new Set(['market_identity','duplicate_market','ticket_count','usd_value','market_reference','market_overlap_or_value']);
const shapes=new Set(['literal','identifier','member','fallback','call','arithmetic','conditional','unsupported']);
export function sourceFailureContext(error){
 if(!/^parser_boxoffy_[a-z0-9_]{1,80}$/.test(error?.code || ''))return {};
 return {...(contracts.has(error.contract)?{contract:error.contract}:{}),
  ...(typeof error.field==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,100}$/.test(error.field)?{field:error.field}:{}),
  ...(reasons.has(error.check)?{check:error.check}:{}),
  ...Object.fromEntries(['ticketShape','usdShape'].filter(key=>shapes.has(error[key])).map(key=>[key,error[key]])),
  ...Object.fromEntries(['ticketPath','usdPath'].filter(key=>typeof error[key]==='string'&&/^[A-Za-z][A-Za-z0-9_.]{0,100}$/.test(error[key])).map(key=>[key,error[key]]))};
}
