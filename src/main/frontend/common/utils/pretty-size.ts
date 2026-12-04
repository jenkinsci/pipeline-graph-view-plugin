export function prettySizeString(size: number): string {
  const kib = 1024;
  const mib = 1024 * 1024;
  const gib = 1024 * 1024 * 1024;
  if (size < kib) return `${size}B`;
  if (size < mib) return `${(size / kib).toFixed(2)}KiB`;
  if (size < gib) return `${(size / mib).toFixed(2)}MiB`;
  return `${(size / gib).toFixed(2)}GiB`;
}
