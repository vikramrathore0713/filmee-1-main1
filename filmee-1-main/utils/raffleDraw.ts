/** Rejection sampling avoids modulo bias, including for pools larger than the wheel labels. */
export function randomRaffleIndex(size: number, fill: (array: Uint32Array) => Uint32Array = array => crypto.getRandomValues(array)) {
    if (!Number.isSafeInteger(size) || size < 1 || size > 0xffffffff) throw new Error('Invalid raffle pool size');
    const limit = Math.floor(0x100000000 / size) * size;
    const value = new Uint32Array(1);
    do { fill(value); } while (value[0] >= limit);
    return value[0] % size;
}
