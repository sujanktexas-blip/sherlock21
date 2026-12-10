/**
 * Pure geographic distance & coordinate rounding utilities.
 */

const EARTH_RADIUS_KM = 6371.0088;

/**
 * Converts degrees to radians.
 */
export function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Checks that latitude [-90, 90] and longitude [-180, 180] are finite valid coordinates.
 */
export function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Rounds a coordinate to 2 decimal places (~1.1 km precision) to protect exact user locations.
 */
export function roundCoordinate(value: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError('Coordinate value must be finite.');
  }
  return Math.round(value * 100) / 100;
}

/**
 * Formats a coordinate pair rounded strictly to 2 decimal places for UI display.
 */
export function formatRoundedCoords(lat: number, lng: number): string {
  return `${roundCoordinate(lat).toFixed(2)}, ${roundCoordinate(lng).toFixed(2)}`;
}

/**
 * Calculates great-circle distance in kilometers via the Haversine formula.
 * @throws {RangeError} when any coordinate is non-finite or out of range.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (!isValidCoordinate(lat1, lng1) || !isValidCoordinate(lat2, lng2)) {
    throw new RangeError(
      'Coordinates must be finite numbers within latitude [-90, 90] and longitude [-180, 180].',
    );
  }

  const dLat = degreesToRadians(lat2 - lat1);
  const dLng = degreesToRadians(lng2 - lng1);
  const radLat1 = degreesToRadians(lat1);
  const radLat2 = degreesToRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 1000) / 1000;
}
