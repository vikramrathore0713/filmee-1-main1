import {defineConfig} from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['tests/box-office.spec.ts','tests/box-office-catalog.spec.ts','tests/box-office-match.spec.ts','tests/box-office-upcoming.spec.ts','tests/box-office-advance-report.spec.ts','tests/box-office-source-fallback.spec.ts','tests/box-office-headline.spec.ts'],restoreMocks:true}});
