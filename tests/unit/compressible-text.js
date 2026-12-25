/**
 * Text of an exact length for size-limit tests: varied enough that LZ coding stays
 * fast (a single repeated character takes over ten times as long at 5 MiB), and
 * uneven enough to compress well below the 1,000,000-character link limit.
 */
export function compressibleText(length, [common, rare] = "xy") {
  const parts = new Array(length);
  for (let i = 0, seed = 1; i < length; i++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    parts[i] = (seed >>> 0) % 16 ? common : rare;
  }
  return parts.join("");
}
