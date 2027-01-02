import { distanceKm } from "./distance.ts";
import type { GeoPoint } from "./types";

export type Place = GeoPoint & { label: string };
export type NominatimRow = { display_name: string; lat: string; lon: string; category?: string };
/** `tepat`: jalan/tempatnya ketemu. `pilihan`: namanya sama tapi beda desa. `wilayah`: hanya desa/kotanya yang ada di peta. */
export type AddressResult =
  | { kind: "tepat"; places: Place[] }
  | { kind: "pilihan"; places: Place[]; area?: Place }
  | { kind: "wilayah"; area: Place }
  | { kind: "kosong" };
export type AddressSearch = (q: string, opts: { limit: number; nearOnly?: boolean }) => Promise<NominatimRow[]>;

const expand = (s: string) => s
  .replace(/\b(?:jln|jl)\b\.?\s*/gi, "Jalan ")
  .replace(/\b(?:gg)\b\.?\s*/gi, "Gang ");

/** Buang yang tidak dikenal OSM: nomor rumah, RT/RW, dan kode pos. */
const stripDetail = (s: string) => s
  .replace(/\b(?:rt|rw)\b[\s.:]*\d+(?:\s*\/\s*(?:rw\b[\s.:]*)?\d+)?/gi, " ")
  .replace(/\b(?:no|nomor|nomer)\b[\s.:]*\d+\s*[a-z]?\b(?:\s*[/-]\s*\d+\s*[a-z]?\b)?/gi, " ")
  .replace(/\b\d{5}\b/g, " ");

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s.\-/]+|[\s.\-/]+$/g, "");
const stripAdmin = (s: string) => tidy(s.replace(/^\s*(?:(?:kec|kel|kab|ds)\b\.?|(?:kecamatan|kelurahan|kabupaten|desa|kota|provinsi)\b)\s*/i, ""));
const words = (s: string) => expand(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const PROVINCE = /^(?:jawa timur|jatim|indonesia)$/i;

/** Pecah alamat bebas jadi nama jalan (atau tempat) dan wilayahnya, dari desa ke kota. */
export function parseAddress(text: string) {
  const parts = text.split(/[,\n]/).map((p) => tidy(stripDetail(expand(p)))).filter(Boolean);
  const at = Math.max(0, ["jalan", "gang"].map((w) => parts.findIndex((p) => words(p)[0] === w)).find((i) => i >= 0) ?? 0);
  const main = tidy((parts[at] ?? "")
    .replace(/^(Jalan .+?)\s+Gang\b.*$/i, "$1")
    .replace(/^(Jalan .*\D)\s+\d{1,3}\s*[a-z]?$/i, "$1"));
  const area = parts.slice(at + 1).map(stripAdmin).filter((p) => p && !PROVINCE.test(p) && !/^(?:gang|jalan)\b/i.test(p));
  return { main, area: area.filter((a, i) => area.findIndex((b) => b.toLowerCase() === a.toLowerCase()) === i) };
}

const hasAll = (haystack: string, needle: string) => {
  const have = words(haystack);
  return words(needle).every((w) => have.includes(w));
};

/**
 * Cari titik sebuah alamat. Hasil hanya dianggap jalannya bila nama jalan memang ada di labelnya; tanpa cek ini,
 * alamat yang jalannya tidak ada di OSM diam-diam jatuh ke pusat kota.
 */
export async function findAddress(text: string, near: GeoPoint, search: AddressSearch): Promise<AddressResult> {
  const { main, area } = parseAddress(text);
  if (!main) return { kind: "kosong" };
  const queries: [string, { limit: number; nearOnly?: boolean }][] = [[[main, ...area].join(", "), { limit: 10 }]];
  if (area.length > 1) queries.push([`${main}, ${area.at(-1)}`, { limit: 10 }]);
  if (area.length) queries.push([main, { limit: 40, nearOnly: true }]);

  const label = (r: NominatimRow): Place => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) });
  const matches = (r: NominatimRow) => {
    if (r.category === "boundary" || r.category === "place") return false;
    // Tanpa koma, nama wilayah ikut di `main`, jadi cocokkan ke seluruh label.
    return area.length ? r.display_name.split(",").some((c) => hasAll(c, main)) : hasAll(r.display_name, main);
  };
  const inArea = (p: Place, a: string) => p.label.split(",").some((c) => stripAdmin(c).toLowerCase() === a.toLowerCase());

  let others: Place[] = [];
  let areaHit: Place | undefined;
  for (const [q, opts] of queries) {
    const rows = await search(q, opts);
    const found = rows.filter(matches).map(label).sort((a, b) => distanceKm(near, a) - distanceKm(near, b));
    const exact = area.length ? found.filter((p) => inArea(p, area[0])) : found;
    if (exact.length) return { kind: "tepat", places: exact.slice(0, 4) };
    if (!others.length) others = found.filter((p) => area.some((a) => inArea(p, a)));
    const region = rows.find((r) => r.category === "boundary" || r.category === "place");
    if (!area.length && region) areaHit ??= label(region);
  }
  for (let i = 0; i < Math.min(area.length, 2) && !areaHit; i++) {
    const [row] = await search(area.slice(i).join(", "), { limit: 1 });
    if (row) areaHit = label(row);
  }
  if (others.length) return { kind: "pilihan", places: others.slice(0, 4), area: areaHit };
  return areaHit ? { kind: "wilayah", area: areaHit } : { kind: "kosong" };
}
