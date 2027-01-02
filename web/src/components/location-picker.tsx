"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { CrosshairIcon, MagnifyingGlassIcon, SpinnerGapIcon as Loader2 } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { findAddress, type AddressSearch, type Place } from "@/lib/geocode";
import type { GeoPoint } from "@/lib/types";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Nominatim (OpenStreetMap). Kebijakannya maks. 1 permintaan per detik dan tanpa autocomplete,
 * jadi pencarian hanya dipanggil dari tombol dan permintaan berikutnya diberi jeda.
 */
let nextCall = 0;
function nominatim(near: GeoPoint): AddressSearch {
  return async (q, { limit, nearOnly }) => {
    const wait = nextCall - Date.now();
    if (wait > 0) await sleep(wait);
    const params = new URLSearchParams({
      q,
      format: "jsonv2",
      countrycodes: "id",
      limit: String(limit),
      viewbox: [near.lng - 0.7, near.lat + 0.7, near.lng + 0.7, near.lat - 0.7].join(","),
      "accept-language": "id",
    });
    if (nearOnly) params.set("bounded", "1");
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
    nextCall = Date.now() + 1100;
    if (!res.ok) throw new Error("geocoder");
    return res.json();
  };
}

/** Peta untuk menandai satu titik. `radiiKm` digambar sebagai lingkaran zona di sekitar `center`. */
export function LocationPicker({ value, onChange, center, radiiKm = [], query }: { value?: GeoPoint; onChange: (p: GeoPoint) => void; center: GeoPoint; radiiKm?: number[]; query: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ L: typeof Leaflet; map: Leaflet.Map; marker?: Leaflet.Marker }>(null);
  const change = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<"cari" | "gps">();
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
    if (!ready || !m || !value) return;
    if (!m.marker) {
      const icon = m.L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 28], html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="#c0392b" stroke="#fff" stroke-width="1.2"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.800 7-13a7 7 0 0 0-7-7Z"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>' });
      const marker = m.L.marker([value.lat, value.lng], { draggable: true, icon, title: "Titik lokasi, bisa digeser" }).addTo(m.map);
      marker.on("dragend", () => { const p = marker.getLatLng(); change.current({ lat: p.lat, lng: p.lng }); });
      m.marker = marker;
    }
    m.marker.setLatLng([value.lat, value.lng]);
    if (!m.map.getBounds().contains([value.lat, value.lng])) m.map.setView([value.lat, value.lng], 14);
  }, [ready, value]);

  const show = (p: GeoPoint) => map.current?.map.setView([p.lat, p.lng], 15);
  const choose = (p: GeoPoint) => {
    onChange({ lat: p.lat, lng: p.lng });
    show(p);
  };

  async function search() {
    if (query.trim().length < 5) return setMessage("Isi alamatnya dulu, lalu cari.");
    setBusy("cari");
    setMessage(undefined);
    setPlaces([]);
    try {
      const found = await findAddress(query, center, nominatim(center));
      if (found.kind === "tepat") {
        choose(found.places[0]);
        setPlaces(found.places);
      } else if (found.kind === "pilihan") {
        setPlaces(found.places);
        if (found.area) show(found.area);
        setMessage("Jalan ini tidak ketemu di desa yang Anda tulis. Pilih lokasi yang cocok di bawah, atau ketuk peta.");
      } else if (found.kind === "wilayah") {
        // Jangan pasang pin di tengah desa/kota: ongkir akan dihitung dari titik yang salah.
        show(found.area);
        setMessage(`Jalan ini belum ada di peta. Peta diarahkan ke ${found.area.label.split(",")[0]}, ketuk lokasi acara yang tepat.`);
      } else setMessage("Alamat tidak ditemukan di peta. Ketuk peta untuk menandai lokasinya.");
    } catch {
      setMessage("Pencarian alamat sedang bermasalah. Ketuk peta untuk menandai lokasinya.");
    }
    setBusy(undefined);
  }

  function locate() {
    if (!navigator.geolocation) return setMessage("Browser ini tidak mendukung lokasi otomatis.");
    setBusy("gps");
    setMessage(undefined);
    setPlaces([]);
    navigator.geolocation.getCurrentPosition(
      (pos) => { choose({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setBusy(undefined); },
      () => { setMessage("Lokasi perangkat tidak bisa dibaca. Cari alamat atau ketuk peta."); setBusy(undefined); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={search} disabled={!!busy}>{busy === "cari" ? <Loader2 className="animate-spin" /> : <MagnifyingGlassIcon />} Cari alamat di peta</Button>
        <Button type="button" variant="ghost" onClick={locate} disabled={!!busy}>{busy === "gps" ? <Loader2 className="animate-spin" /> : <CrosshairIcon />} Pakai lokasi saya</Button>
      </div>
      {message && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{message}</p>}
      {(places.length > 1 || (places.length > 0 && message)) && (
        <ul className="divide-y rounded-2xl border text-sm">
          {places.map((p) => <li key={`${p.lat},${p.lng}`}><button type="button" className="w-full px-3 py-2 text-left hover:bg-muted/60" onClick={() => { choose(p); setMessage(undefined); }}>{p.label}</button></li>)}
        </ul>
      )}
      <div ref={box} className="isolate h-72 w-full overflow-hidden rounded-2xl border bg-muted" aria-label="Peta lokasi" />
      <p className="text-xs text-muted-foreground">Hasil pencarian bisa meleset. Ketuk peta atau geser pin sampai tepat di lokasi.</p>
    </div>
  );
}
