/** Content-Length is optional; also enforce the limit while receiving chunks. */
export async function limitedImageBytes(response: Response, maximum: number): Promise<Uint8Array> {
    if (Number(response.headers.get('content-length')) > maximum) throw new Error('Image too large');
    const reader = response.body?.getReader();
    if (!reader) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > maximum) throw new Error('Image too large');
        return bytes;
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
        while (true) {
            const result = await reader.read();
            if (result.done) break;
            length += result.value.length;
            if (length > maximum) { await reader.cancel(); throw new Error('Image too large'); }
            chunks.push(result.value);
        }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
}
