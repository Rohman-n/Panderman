import type { DeliveryZone, GeoPoint } from "./types";

/** Jarak garis lurus dua titik dalam km (rumus haversine), dibulatkan 1 desimal. */
export function distanceKm(a: GeoPoint, b: GeoPoint) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Zona terkecil yang radiusnya masih mencakup jarak ini. undefined = di luar jangkauan. */
export function zoneForDistance<Z extends Pick<DeliveryZone, "maxKm">>(zones: Z[], km: number): Z | undefined {
  return [...zones].sort((a, b) => a.maxKm - b.maxKm).find((z) => km <= z.maxKm);
}
