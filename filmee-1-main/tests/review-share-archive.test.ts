import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReviewShareArchive } from '../utils/reviewShareArchive';

describe('review image archive', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('writes a readable stored ZIP with correct CRC, UTF-8 names and central offsets', async () => {
        vi.stubGlobal('Blob', NodeBlob);
        const files = [new NodeFile(['123456789'], 'filmee-wide-1.png'), new NodeFile(['page two'], 'filmee-é-wide-2.png')];
        const archive = await createReviewShareArchive(files as unknown as File[]);
        expect(archive.type).toBe('application/zip');
        const buffer = await archive.arrayBuffer();
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);
        const decoder = new TextDecoder();
        const offsets: number[] = [];
        let offset = 0;
        for (const [index, file] of files.entries()) {
            offsets.push(offset);
            expect(view.getUint32(offset, true)).toBe(0x04034b50);
            expect(view.getUint16(offset + 6, true)).toBe(0x0800);
            expect(view.getUint16(offset + 8, true)).toBe(0); // stored data
            if (index === 0) expect(view.getUint32(offset + 14, true)).toBe(0xcbf43926);
            const size = view.getUint32(offset + 18, true);
            const nameSize = view.getUint16(offset + 26, true);
            expect(decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameSize))).toBe(file.name);
            expect(decoder.decode(bytes.subarray(offset + 30 + nameSize, offset + 30 + nameSize + size))).toBe(await file.text());
            offset += 30 + nameSize + size;
        }
        const centralOffset = offset;
        for (const [index, file] of files.entries()) {
            expect(view.getUint32(offset, true)).toBe(0x02014b50);
            expect(view.getUint32(offset + 42, true)).toBe(offsets[index]);
            const nameSize = view.getUint16(offset + 28, true);
            expect(decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameSize))).toBe(file.name);
            offset += 46 + nameSize;
        }
        expect(view.getUint32(offset, true)).toBe(0x06054b50);
        expect(view.getUint16(offset + 10, true)).toBe(files.length);
        expect(view.getUint32(offset + 16, true)).toBe(centralOffset);
        expect(buffer.byteLength).toBe(offset + 22);
    });
});
