/** Store already-compressed PNG files in a ZIP, avoiding blocked multiple downloads. */
export async function createReviewShareArchive(files: File[]): Promise<Blob> {
    const encoder = new TextEncoder();
    const entries = await Promise.all(files.map(async file => ({
        name: encoder.encode(file.name), bytes: new Uint8Array(await file.arrayBuffer()),
    })));
    const table = Array.from({ length: 256 }, (_, index) => {
        let value = index;
        for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
        return value >>> 0;
    });
    const crc = (bytes: Uint8Array) => {
        let value = 0xffffffff;
        for (const byte of bytes) value = table[(value ^ byte) & 255] ^ (value >>> 8);
        return (value ^ 0xffffffff) >>> 0;
    };
    const localSize = entries.reduce((sum, entry) => sum + 30 + entry.name.length + entry.bytes.length, 0);
    const centralSize = entries.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
    const buffer = new ArrayBuffer(localSize + centralSize + 22);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let offset = 0;
    let localOffset = 0;
    const checksums = entries.map(entry => crc(entry.bytes));
    for (const [index, entry] of entries.entries()) {
        view.setUint32(offset, 0x04034b50, true);
        view.setUint16(offset + 4, 20, true);
        view.setUint16(offset + 6, 0x0800, true); // UTF-8 names, stored PNG data.
        view.setUint16(offset + 12, 0x0021, true); // January 1, 1980 (valid ZIP date).
        view.setUint32(offset + 14, checksums[index], true);
        view.setUint32(offset + 18, entry.bytes.length, true);
        view.setUint32(offset + 22, entry.bytes.length, true);
        view.setUint16(offset + 26, entry.name.length, true);
        bytes.set(entry.name, offset + 30);
        bytes.set(entry.bytes, offset + 30 + entry.name.length);
        offset += 30 + entry.name.length + entry.bytes.length;
    }
    for (const [index, entry] of entries.entries()) {
        view.setUint32(offset, 0x02014b50, true);
        view.setUint16(offset + 4, 20, true);
        view.setUint16(offset + 6, 20, true);
        view.setUint16(offset + 8, 0x0800, true);
        view.setUint16(offset + 14, 0x0021, true);
        view.setUint32(offset + 16, checksums[index], true);
        view.setUint32(offset + 20, entry.bytes.length, true);
        view.setUint32(offset + 24, entry.bytes.length, true);
        view.setUint16(offset + 28, entry.name.length, true);
        view.setUint32(offset + 42, localOffset, true);
        bytes.set(entry.name, offset + 46);
        offset += 46 + entry.name.length;
        localOffset += 30 + entry.name.length + entry.bytes.length;
    }
    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 8, entries.length, true);
    view.setUint16(offset + 10, entries.length, true);
    view.setUint32(offset + 12, centralSize, true);
    view.setUint32(offset + 16, localSize, true);
    return new Blob([buffer], { type: 'application/zip' });
}
