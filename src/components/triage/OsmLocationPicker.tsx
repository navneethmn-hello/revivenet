import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { OSM_ATTRIBUTION, OSM_TILE_URL } from '../../utils/repairLogic';

export const OsmAddressAutocomplete: React.FC<{
  value: string;
  onChange: (val: string) => void;
  onPlaceSelected: (place: { address: string; lat: number; lng: number }) => void;
}> = ({ value, onChange, onPlaceSelected }) => {
  const [suggestions, setSuggestions] = useState<
    Array<{ description: string; placeId: string; lat: number; lng: number }>
  >([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 3) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (!cancelled && json?.ok && Array.isArray(json.data)) {
          setSuggestions(json.data);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value]);

  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type street or neighborhood (OpenStreetMap search)..."
        aria-label="Search pickup neighborhood"
        className="w-full h-11 px-3.5 bg-[#f4f4f5] border-2 border-black rounded-xl text-sm font-medium focus:outline-none focus:bg-[#ffe17c]/30"
      />
      {searching && (
        <span className="absolute right-3 top-3 text-[11px] font-mono text-neutral-500">...</span>
      )}
      {suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-black rounded-xl nb-shadow-lg z-40 divide-y divide-black/15 overflow-hidden max-h-48 overflow-y-auto">
          {suggestions.map((s) => (
            <button
              key={s.placeId}
              type="button"
              onClick={() => {
                onChange(s.description);
                setSuggestions([]);
                onPlaceSelected({ address: s.description, lat: s.lat, lng: s.lng });
              }}
              className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-black hover:bg-[#ffe17c] flex items-center gap-2"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{s.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const WizardLeafletPicker: React.FC<{
  coords: { lat: number; lng: number };
  onCoordsChange: (next: { lat: number; lng: number }) => void;
}> = ({ coords, onCoordsChange }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [coords.lat, coords.lng],
      zoom: 13,
      zoomControl: true,
    });
    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);
    const pinIcon = L.divIcon({
      className: 'revive-wizard-pin',
      iconSize: [24, 24],
      iconAnchor: [12, 24],
      html: `<div style="width:24px;height:24px;background:#ffe17c;border:2px solid #000;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);box-shadow:2px 2px 0 #000;"></div>`,
    });
    const marker = L.marker([coords.lat, coords.lng], {
      icon: pinIcon,
      draggable: true,
      title: 'Drag or tap map to set pickup area',
    }).addTo(map);
    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onCoordsChange({ lat: pos.lat, lng: pos.lng });
    });
    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onCoordsChange({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([coords.lat, coords.lng]);
      mapRef.current.setView([coords.lat, coords.lng], mapRef.current.getZoom(), { animate: true });
    }
  }, [coords]);

  return (
    <div
      ref={containerRef}
      aria-label="Tap map to set pickup location"
      className="mt-2 h-44 border-2 border-black rounded-xl overflow-hidden z-0 isolate"
    />
  );
};
