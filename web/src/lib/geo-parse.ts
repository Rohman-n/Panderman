import type { GeoPoint } from "./types";

const point = (lat: number, lng: number): GeoPoint | undefined =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined;

/** Koordinat yang disalin dari Google Maps: "-7.894, 112.529" atau 7°53'38.6"S 112°31'45.1"E. */
export function parseCoordinates(text: string): GeoPoint | undefined {
  const dec = text.match(/(?<![\d.])([-+]?\d{1,2}\.\d{3,})\s*,\s*([-+]?\d{1,3}\.\d{3,})(?![\d.])/);
  if (dec) return point(Number(dec[1]), Number(dec[2]));
  const dms = text.match(/(\d{1,2})°\s*(\d{1,2})['′’]\s*(\d{1,2}(?:\.\d+)?)["″”]\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})['′’]\s*(\d{1,2}(?:\.\d+)?)["″”]\s*([EW])/i);
  if (!dms) return;
  const deg = (d: string, m: string, s: string, dir: string) => (Number(d) + Number(m) / 60 + Number(s) / 3600) * (/[SW]/i.test(dir) ? -1 : 1);
  return point(deg(dms[1], dms[2], dms[3], dms[4]), deg(dms[5], dms[6], dms[7], dms[8]));
}

const OLC = "23456789CFGHJMPQRVWX";
const PLUS_CODE = new RegExp(`(?<![A-Z0-9])((?:[${OLC}]{4})?[${OLC}]{4}\\+[${OLC}]{2,3})(?![A-Z0-9])`);

/** Plus Code di alamat Google Maps, mis. "4G4H+9M Oro-Oro Ombo, Kota Batu". `rest` = teks tanpa kodenya. */
export function findPlusCode(text: string) {
  const code = text.match(PLUS_CODE)?.[1];
  return code ? { code, short: code.length < 11, rest: text.replace(code, " ").trim() } : undefined;
}

/** Titik tengah Plus Code (ketelitian ±14 m). Kode pendek butuh titik acuan dalam radius ±50 km. */
export function decodePlusCode(code: string, near?: GeoPoint): GeoPoint | undefined {
  let digits = code.replace("+", "").slice(0, code.indexOf("+") + 2);
  const short = code.indexOf("+") === 4;
  if (short) {
    if (!near) return;
    const a = near.lat + 90, b = near.lng + 180;
    digits = OLC[Math.floor(a / 20)] + OLC[Math.floor(b / 20)] + OLC[Math.floor(a % 20)] + OLC[Math.floor(b % 20)] + digits;
  }
  let lat = -90, lng = -180, size = 20;
  for (let i = 0; i < 10; i += 2, size /= 20) {
    lat += OLC.indexOf(digits[i]) * size;
    lng += OLC.indexOf(digits[i + 1]) * size;
  }
  lat += size * 10; // setengah sel terakhir
  lng += size * 10;
  if (short && near) {
    // Kotak acuan berukuran 1°, jadi pilih kotak tetangga bila hasilnya lebih dekat ke acuan.
    lat += Math.round(near.lat - lat);
    lng += Math.round(near.lng - lng);
  }
  return point(lat, lng);
}

/** Link pertama ke Google Maps di dalam teks. Host lain ditolak karena link ini dibuka dari server. */
export function findMapsUrl(text: string): URL | undefined {
  for (const raw of text.match(/https?:\/\/[^\s<>"]+/gi) ?? []) {
    try {
      const url = new URL(raw);
      url.protocol = "https:";
      if (isMapsUrl(url)) return url;
    } catch { /* bukan URL */ }
  }
}

export function isMapsUrl(url: URL) {
  if (url.protocol !== "https:" || url.port || url.username) return false;
  if (url.hostname === "maps.app.goo.gl") return true;
  if (url.hostname === "goo.gl") return url.pathname.startsWith("/maps/");
  if (/^maps\.google\.(com|co\.id)$/.test(url.hostname)) return true;
  return /^(www\.)?google\.(com|co\.id)$/.test(url.hostname) && /^\/maps(\/|$)/.test(url.pathname);
}

/** `point` = titik tempatnya, `view` = hanya tengah layar peta (belum tentu tempatnya), `address` = nama/alamat. */
export type MapsUrlInfo = { point?: GeoPoint; view?: GeoPoint; address?: string };

export function parseMapsUrl(url: URL): MapsUrlInfo {
  let text = url.href;
  try { text = decodeURIComponent(url.href.replace(/\+/g, " ")); } catch { /* pakai apa adanya */ }
  const info: MapsUrlInfo = {};
  const pins = [...text.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].at(-1);
  if (pins) info.point = point(Number(pins[1]), Number(pins[2]));
  const named = text.match(/\/maps\/(?:place|search)\/([^/?]+)/)?.[1];
  const params = ["q", "query", "destination", "daddr", "ll"].map((k) => url.searchParams.get(k));
  for (const value of [named, ...params]) {
    if (!value || value.startsWith("@")) continue;
    const found = parseCoordinates(value);
    if (found) info.point ??= found;
    else info.address ??= value.trim();
  }
  const at = text.match(/\/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) info.view = point(Number(at[1]), Number(at[2]));
  return info;
}

/** Ikuti pengalihan link pendek. Tiap tujuan dicek lagi supaya server hanya pernah membuka host Google Maps. */
export async function followMapsLink(start: URL): Promise<MapsUrlInfo | null> {
  const info: MapsUrlInfo = {};
  let url = start;
  try {
    for (let hop = 0; hop < 5 && isMapsUrl(url); hop++) {
      const parsed = parseMapsUrl(url);
      if (parsed.point) return parsed;
      info.view = parsed.view ?? info.view;
      info.address = parsed.address ?? info.address;
      const res = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(6000), headers: { "accept-language": "id" } });
      const next = res.headers.get("location");
      if (!next) {
        // Link dari HP kadang hanya berisi id tempat. Gambar pratinjau halamannya berpusat di sekitar tempat itu.
        const center = res.ok && !info.view ? (await res.text()).match(/staticmap\?center=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i) : null;
        if (center) info.view = point(Number(center[1]), Number(center[2]));
        break;
      }
      url = new URL(next, url);
      if (url.protocol === "http:") url.protocol = "https:";
    }
  } catch { /* Google tidak menjawab: pakai yang sudah didapat. */ }
  return info.view || info.address ? info : null;
}

/** Samakan gaya alamat Google Maps dengan OpenStreetMap: singkatan dipanjangkan, RT/RW dan kode pos dibuang. */
export function addressParts(text: string) {
  return text
    .replace(/\n/g, ",")
    .replace(/\bRT\.?\s*\d+\s*[/,]?\s*(RW\.?\s*\d+)?|\bRW\.?\s*\d+/gi, " ")
    .replace(/\b(Jln?|Jl)\b\.?/gi, "Jalan ")
    .replace(/\b(Gg)\b\.?/gi, "Gang ")
    .replace(/(^|,)\s*(Kecamatan|Kec|Kelurahan|Kel|Kabupaten|Kab|Desa|Ds|Dusun|Dsn)\b\.?\s*/gi, "$1 ")
    .replace(/\bNo(mor)?\b\.?\s*(?=\d)/gi, "")
    .replace(/\bEast Java\b/gi, "Jawa Timur")
    .replace(/\b(\w+) (City|Regency)\b/g, "$1")
    .replace(/\b\d{5}\b/g, "")
    .split(",").map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p && !/^indonesia$/i.test(p));
}
