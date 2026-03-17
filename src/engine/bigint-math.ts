const binomialCache = new Map<string, bigint>();

export function binomial(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  if (k === 0 || k === n) return 1n;
  if (k > n - k) return binomial(n, n - k);

  const key = `${n},${k}`;
  const cached = binomialCache.get(key);
  if (cached !== undefined) return cached;

  let result = 1n;
  for (let i = 0; i < k; i++) {
    result = (result * BigInt(n - i)) / BigInt(i + 1);
  }

  binomialCache.set(key, result);
  return result;
}

/**
 * Convert a BigInt ratio (numerator/denominator) to a Number.
 * Uses scaling to preserve precision for very large BigInts.
 */
export function bigintRatioToNumber(
  numerator: bigint,
  denominator: bigint,
): number {
  if (denominator === 0n) return 0;
  if (numerator === 0n) return 0;

  const PRECISION_BITS = 53;
  const SCALE = 1n << BigInt(PRECISION_BITS);

  const scaled = (numerator * SCALE) / denominator;
  return Number(scaled) / Number(SCALE);
}

export function clearBinomialCache(): void {
  binomialCache.clear();
}
