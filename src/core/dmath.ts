// Deterministic maths. Browser engines disagree in the last digits of Math.sin, exp and friends,
// which would break replays and multiplayer. Everything here is plain IEEE-754 arithmetic plus Math.sqrt
// (correctly rounded by the standard), so every engine produces identical bits.
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;
export const DEG = PI / 180;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function dsin(x: number): number {
  x = x - TAU * Math.floor(x / TAU + 0.5); // [-PI, PI]
  if (x > HALF_PI) x = PI - x;
  else if (x < -HALF_PI) x = -PI - x;
  const y = x * x;
  return x * (1 + y * (-1 / 6 + y * (1 / 120 + y * (-1 / 5040 + y * (1 / 362880 + y * (-1 / 39916800 + y * (1 / 6227020800 - y / 1307674368000)))))));
}
export const dcos = (x: number) => dsin(x + HALF_PI);
export const dtan = (x: number) => dsin(x) / dcos(x);

export function datan(x: number): number {
  if (x < 0) return -datan(-x);
  if (x > 1) return HALF_PI - datan(1 / x);
  // two half-angle reductions leave |x| < 0.2, then a short series
  x = x / (1 + Math.sqrt(1 + x * x));
  x = x / (1 + Math.sqrt(1 + x * x));
  const y = x * x;
  return 4 * x * (1 + y * (-1 / 3 + y * (1 / 5 + y * (-1 / 7 + y * (1 / 9 + y * (-1 / 11 + y * (1 / 13 - y / 15)))))));
}
export function datan2(y: number, x: number): number {
  if (x === 0) return y > 0 ? HALF_PI : y < 0 ? -HALF_PI : 0;
  const a = datan(y / x);
  if (x > 0) return a;
  return y >= 0 ? a + PI : a - PI;
}
export const dasin = (x: number) => { x = clamp(x, -1, 1); return datan2(x, Math.sqrt(Math.max(0, 1 - x * x))); };
export const dhypot = (a: number, b: number, c = 0) => Math.sqrt(a * a + b * b + c * c);

const LN2 = 0.6931471805599453;
export function dexp(x: number): number {
  if (x < -700) return 0;
  const k = Math.floor(x / LN2 + 0.5);
  const r = x - k * LN2;
  let term = 1, sum = 1;
  for (let i = 1; i < 14; i++) { term *= r / i; sum += term; }
  let p = 1; const b = k < 0 ? 0.5 : 2;
  for (let i = Math.abs(k); i > 0; i--) p *= b;
  return sum * p;
}
export function dlog(x: number): number {
  if (x <= 0) return -Infinity;
  let k = 0;
  while (x > 1.5) { x /= 2; k++; }
  while (x < 0.75) { x *= 2; k--; }
  const z = (x - 1) / (x + 1), y = z * z;
  let sum = 0, t = z;
  for (let i = 1; i < 30; i += 2) { sum += t / i; t *= y; }
  return 2 * sum + k * LN2;
}
export const dpow = (a: number, b: number) => (a <= 0 ? 0 : dexp(b * dlog(a)));
/** logistic */
export const sigmoid = (x: number) => 1 / (1 + dexp(-x));
/** wrap an angle to (-PI, PI] */
export const wrapPi = (a: number) => a - TAU * Math.floor(a / TAU + 0.5);
