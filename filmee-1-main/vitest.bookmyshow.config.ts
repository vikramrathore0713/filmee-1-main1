import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', include: ['tests/bookmyshow-source.spec.ts', 'tests/bookmyshow-service.spec.ts'], restoreMocks: true } });
