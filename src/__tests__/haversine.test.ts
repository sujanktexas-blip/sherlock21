import { describe, expect, it } from 'vitest';
import {
  calculateHaversineDistanceKm,
  formatRoundedCoords,
  isValidCoordinate,
  roundCoordinate,
} from '../lib/haversine.ts';

describe('haversine distance & coordinate rounding', () => {
  it('returns 0 km for identical coordinates', () => {
    expect(calculateHaversineDistanceKm(37.7894, -122.4014, 37.7894, -122.4014)).toBe(0);
  });

  it('computes accurate short-range distance in San Francisco (~1.7 km)', () => {
    // Union Square to Civic Center Plaza
    const km = calculateHaversineDistanceKm(37.788, -122.4075, 37.7793, -122.4193);
    expect(km).toBeGreaterThan(1.3);
    expect(km).toBeLessThan(1.6);
  });

  it('computes accurate long-range distance between SF and NYC (~4129 km)', () => {
    const km = calculateHaversineDistanceKm(37.7749, -122.4194, 40.7128, -74.006);
    expect(km).toBeGreaterThan(4100);
    expect(km).toBeLessThan(4160);
  });

  it('validates coordinate bounds strictly', () => {
    expect(isValidCoordinate(37.78, -122.41)).toBe(true);
    expect(isValidCoordinate(90, 180)).toBe(true);
    expect(isValidCoordinate(-90, -180)).toBe(true);
    expect(isValidCoordinate(90.01, 0)).toBe(false);
    expect(isValidCoordinate(0, -180.01)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 0)).toBe(false);
    expect(isValidCoordinate(0, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('throws RangeError when computing distance on invalid coordinates', () => {
    expect(() => calculateHaversineDistanceKm(95, 0, 37, -122)).toThrow(RangeError);
    expect(() => calculateHaversineDistanceKm(37, -122, 37, 200)).toThrow(RangeError);
    expect(() => calculateHaversineDistanceKm(Number.NaN, -122, 37, -122)).toThrow(RangeError);
  });

  it('rounds coordinates strictly to 2 decimal places to protect exact user locations', () => {
    expect(roundCoordinate(37.789421)).toBe(37.79);
    expect(roundCoordinate(-122.401489)).toBe(-122.4);
    expect(roundCoordinate(0.0049)).toBe(0);
    expect(() => roundCoordinate(Number.NaN)).toThrow(RangeError);
  });

  it('formats rounded coordinates with exactly 2 decimal digits', () => {
    const formatted = formatRoundedCoords(37.789421, -122.401489);
    expect(formatted).toBe('37.79, -122.40');
    expect(formatted).not.toContain('7894');
    expect(formatted).not.toContain('4014');
  });
});
