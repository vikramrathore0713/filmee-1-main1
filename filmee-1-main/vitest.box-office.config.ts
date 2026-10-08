import {defineConfig} from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['tests/box-office.spec.ts'],restoreMocks:true}});
