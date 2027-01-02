"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { CrosshairIcon, MagnifyingGlassIcon, SpinnerGapIcon as Loader2 } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveMapsLink } from "@/app/actions";
import { addressParts, decodePlusCode, findMapsUrl, findPlusCode, parseCoordinates, parseMapsUrl } from "@/lib/geo-parse";
import type { GeoPoint } from "@/lib/types";

/** `exact` = titik bangunan/koordinat, boleh jadi pin. Selain itu hanya perkiraan area, peta digeser saja. */
type Place = GeoPoint & { label: string; exact: boolean; zoom: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cari koordinat alamat lewat Nominatim (OpenStreetMap). Alamat desa sering tidak lengkap di OSM, jadi bila
 * tidak ketemu, bagian paling depan (nomor rumah, nama jalan) dibuang satu per satu. Hasil seperti itu hanya
 * titik tengah jalan/desa, jadi ditandai tidak `exact`.
 * Kebijakan Nominatim: maks. 1 permintaan per detik dan tanpa autocomplete, jadi hanya dipanggil dari tombol.
 */
async function searchAddress(query: string, near: GeoPoint): Promise<Place[]> {
  const parts = addressParts(query);
  for (let i = 0; i < Math.min(parts.length, 4); i++) {
    if (i) await sleep(1100);
    const params = new URLSearchParams({
      q: parts.slice(i).join(", "),
      format: "jsonv2",
      countrycodes: "id",
      limit: "4",
      viewbox: [near.lng - 0.7, near.lat + 0.7, near.lng + 0.7, near.lat - 0.7].join(","),
      "accept-language": "id",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
    if (!res.ok) throw new Error("geocoder");
    const rows = (await res.json()) as { display_name: string; lat: string; lon: string; place_rank: number }[];
    // place_rank: 30 = bangunan/tempat, 26-27 = jalan, di bawahnya desa/kecamatan/kota.
    if (rows.length) return rows.map((r) => ({
      label: r.display_name, lat: Number(r.lat), lng: Number(r.lon),
      exact: i === 0 && r.place_rank >= 28, zoom: r.place_rank >= 26 ? 17 : r.place_rank >= 16 ? 15 : 13,
    }));
  }
  return [];
}

/** Terima koordinat, link Google Maps, alamat dengan Plus Code, atau alamat biasa. */
async function findPlaces(text: string, near: GeoPoint): Promise<Place[]> {
  const pin = (p: GeoPoint): Place[] => [{ ...p, label: "", exact: true, zoom: 17 }];
  const link = findMapsUrl(text);
  if (link) {
    const direct = parseMapsUrl(link).point;
    if (direct) return pin(direct);
    const info = await resolveMapsLink(link.href);
    if (info?.point) return pin(info.point);
    if (info?.view) return [{ ...info.view, label: info.address ?? "", exact: false, zoom: 17 }];
    return info?.address ? findPlaces(info.address, near) : [];
  }
  const coords = parseCoordinates(text);
  if (coords) return pin(coords);
  const plus = findPlusCode(text);
  if (plus) {
    // Kode pendek dihitung dari kota yang tertulis di belakangnya, mis. "9G8F+6X Kota Batu".
    const ref = plus.short ? (await searchAddress(plus.rest, near))[0] : undefined;
    const point = decodePlusCode(plus.code, ref);
    if (point) return pin(point);
  }
  return searchAddress(text, near);
}

/**
 * Peta untuk menandai satu titik. `radiiKm` digambar sebagai lingkaran zona di sekitar `center`.
 * `onClear` dipanggil saat pencarian hanya menemukan perkiraan, supaya pin lama tidak ikut terpakai.
 */
export function LocationPicker({ value, onChange, onClear, center, radiiKm = [], query }: { value?: GeoPoint; onChange: (p: GeoPoint) => void; onClear?: () => void; center: GeoPoint; radiiKm?: number[]; query: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ L: typeof Leaflet; map: Leaflet.Map; marker?: Leaflet.Marker }>(null);
  const change = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<"cari" | "tempel" | "gps">();
  const [pasted, setPasted] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [message, setMessage] = useState<string>();

  useEffect(() => { change.current = onChange; });

  useEffect(() => {
    let active = true;
    let created: Leaflet.Map | undefined;
    import("leaflet").then((L) => {
      if (!active || !box.current) return;
      const m = L.map(box.current, { scrollWheelZoom: false }).setView([center.lat, center.lng], 12);
      created = m;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      for (const km of radiiKm) L.circle([center.lat, center.lng], { radius: km * 1000, color: "#1f5c4a", weight: 1, fillOpacity: 0.04, interactive: false }).addTo(m);
      if (radiiKm.length) L.circleMarker([center.lat, center.lng], { radius: 6, color: "#1f5c4a", fillOpacity: 1 }).bindTooltip("Gudang Panderman").addTo(m);
      m.on("click", (e) => { setMessage(undefined); change.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
      map.current = { L, map: m };
      setReady(true);
    });
    return () => {
      active = false;
      created?.remove();
      map.current = null;
    };
    // Peta dibuat sekali; titik dan zona gudang tidak berubah selama halaman terbuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    if (!value) {
      m.marker?.remove();
      m.marker = undefined;
      return;
    }
    if (!m.marker) {
      const icon = m.L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 28], html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="#c0392b" stroke="#fff" stroke-width="1.2"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.800 7-13a7 7 0 0 0-7-7Z"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>' });
      const marker = m.L.marker([value.lat, value.lng], { draggable: true, icon, title: "Titik lokasi, bisa digeser" }).addTo(m.map);
      marker.on("dragend", () => { const p = marker.getLatLng(); change.current({ lat: p.lat, lng: p.lng }); });
      m.marker = marker;
    }
    m.marker.setLatLng([value.lat, value.lng]);
    if (!m.map.getBounds().contains([value.lat, value.lng])) m.map.setView([value.lat, value.lng], 14);
  }, [ready, value]);

  function choose(p: Place) {
    map.current?.map.setView([p.lat, p.lng], p.zoom);
    if (p.exact) {
      setMessage(undefined);
      return onChange({ lat: p.lat, lng: p.lng });
    }
    onClear?.();
    setMessage("Titik persisnya tidak ditemukan, peta hanya dibawa ke sekitar lokasi. Ketuk peta tepat di lokasinya, atau tempel link Google Maps.");
  }

  async function search(source: "cari" | "tempel") {
    const text = (source === "cari" ? query : pasted).trim();
    if (text.length < 5) return setMessage(source === "cari" ? "Isi alamatnya dulu, lalu cari." : "Tempel link atau koordinat dari Google Maps dulu.");
    setBusy(source);
    setMessage(undefined);
    setPlaces([]);
    try {
      const found = await findPlaces(text, center);
      if (found.length) {
        choose(found[0]);
        setPlaces(found);
      } else {
        onClear?.();
        setMessage("Lokasi tidak ditemukan. Ketuk peta untuk menandainya, atau tempel link Google Maps.");
      }
    } catch {
      onClear?.();
      setMessage("Pencarian lokasi sedang bermasalah. Ketuk peta untuk menandai lokasinya.");
    }
    setBusy(undefined);
  }

  function locate() {
    if (!navigator.geolocation) return setMessage("Browser ini tidak mendukung lokasi otomatis.");
    setBusy("gps");
    setMessage(undefined);
    setPlaces([]);
    navigator.geolocation.getCurrentPosition(
      (pos) => { choose({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: "", exact: true, zoom: 17 }); setBusy(undefined); },
      () => { setMessage("Lokasi perangkat tidak bisa dibaca. Cari alamat atau ketuk peta."); setBusy(undefined); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => search("cari")} disabled={!!busy}>{busy === "cari" ? <Loader2 className="animate-spin" /> : <MagnifyingGlassIcon />} Cari alamat di peta</Button>
        <Button type="button" variant="ghost" onClick={locate} disabled={!!busy}>{busy === "gps" ? <Loader2 className="animate-spin" /> : <CrosshairIcon />} Pakai lokasi saya</Button>
      </div>
      <div className="flex gap-2">
        <Input
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!busy) search("tempel"); } }}
          aria-label="Link atau koordinat Google Maps"
          placeholder="Tempel link atau koordinat Google Maps"
        />
        <Button type="button" variant="outline" onClick={() => search("tempel")} disabled={!!busy}>{busy === "tempel" && <Loader2 className="animate-spin" />} Pakai</Button>
      </div>
      {message && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{message}</p>}
      {places.length > 1 && (
        <ul className="divide-y rounded-2xl border text-sm">
          {places.map((p) => <li key={`${p.lat},${p.lng}`}><button type="button" className="w-full px-3 py-2 text-left hover:bg-muted/60" onClick={() => choose(p)}>{p.label}</button></li>)}
        </ul>
      )}
      <div ref={box} className="isolate h-72 w-full overflow-hidden rounded-2xl border bg-muted" aria-label="Peta lokasi" />
      <p className="text-xs text-muted-foreground">Paling akurat: di Google Maps pilih Bagikan, salin linknya, lalu tempel di atas. Pin juga bisa digeser, atau ketuk peta tepat di lokasi.</p>
    </div>
  );
}
