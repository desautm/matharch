export function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return Math.abs(a);
}

export function parseNumber(input) {
  const text = String(input).trim().replace(",", ".");
  const ratio = /^([+-]?)(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(text);
  if (ratio) {
    const [, sign, whole, numerator, denominator] = ratio;
    const [w, n, d] = [Number(whole ?? 0), Number(numerator), Number(denominator)];
    if (![w, n, d].every(Number.isSafeInteger) || !d || (whole && n >= d)) return null;
    return { value: (sign === "-" ? -1 : 1) * (w + n / d), kind: whole ? "mixed" : "fraction",
      reduced: gcd(n, d) === 1 };
  }
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? { value, kind: text.includes(".") ? "decimal" : "integer", reduced: true } : null;
}

export function subdivisions(inches, denominator) {
  const scaled = Math.abs(inches) * denominator;
  const rounded = Math.round(scaled + Math.min(1e-8, Number.EPSILON * scaled));
  if (!Number.isSafeInteger(rounded)) throw new Error("Mesure impériale hors limites.");
  return inches < 0 ? -rounded : rounded;
}

export function imperialParts(inches, denominator) {
  if (inches < 0) throw new Error("La mesure attendue doit être positive ou nulle.");
  const total = subdivisions(inches, denominator);
  return [Math.floor(total / (12 * denominator)),
    Math.floor(total / denominator) % 12, (total % denominator) / denominator];
}

export function within(actual, expected, absolute = 1e-8, relative = 0) {
  return Math.abs(actual - expected) <= Math.max(absolute, Math.abs(expected) * relative);
}

export function roundDecimal(value, places) {
  const scale = 10 ** places;
  const [mantissa, exponent = 0] = String(value).split("e");
  const shifted = Number(mantissa + "e" + (Number(exponent) + places));
  if (!Number.isSafeInteger(Math.round(shifted))) return value;
  return Math.round(shifted) / scale;
}
