import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', include: ['tests/bookmyshow-source.spec.ts', 'tests/bookmyshow-service.spec.ts','tests/bookmyshow-refresh.spec.ts','tests/bookmyshow-extraction.spec.ts'], restoreMocks: true } });
