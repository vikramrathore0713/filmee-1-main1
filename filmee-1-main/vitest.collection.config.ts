import {defineConfig} from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['tests/collection-*.spec.ts','tests/bookmyshow-*.spec.ts','tests/bms-manual-refresh.spec.ts','tests/bms-tracker.spec.ts'],maxWorkers:2,restoreMocks:true,
 env:{FIRECRAWL_API_KEY:'test-only-extraction-key',BMS_SOURCE_AUTHORIZED:'true',BMS_SOURCE_PROVIDER:'firecrawl-catalogue'}}});
