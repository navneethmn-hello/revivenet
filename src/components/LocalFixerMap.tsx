import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { motion, AnimatePresence } from 'motion/react';
import { Technician, ProviderTier, ApplianceCategory } from '../types';
import { MOCK_TECHNICIANS, CATEGORIES_CONFIG } from '../utils/repairDatabase';
import {
  computeHaversineKm,
  filterProvidersForMap,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  roundCoordinates2Decimals,
} from '../utils/repairLogic';
import { subscribeToProvidersInBounds } from '../firebase/firestoreService';
import {
  Star,
  Phone,
  Navigation,
  ArrowRight,
  LocateFixed,
  Search,
  RefreshCw,
  ExternalLink,
  Clock,
  Store,
  X,
} from 'lucide-react';

interface LocalFixerMapProps {
  technicians?: Technician[];
  onSelectFixerForBooking: (tech: Technician) => void;
}

interface ExternalShop {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number;
  verifiedOnRevive: false;
  label: string;
  directionsUrl: string;
}

interface OsmPrediction {
  placeId: string;
  description: string;
  lat: number;
  lng: number;
}

const OsmSearchBox: React.FC<{
  onLocationChosen: (loc: { lat: number; lng: number; label: string }) => void;
}> = ({ onLocationChosen }) => {
  const [input, setInput] = useState('');
  const [predictions, setPredictions] = useState<OsmPrediction[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const query = input.trim();
    if (query.length < 3) {
      setPredictions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geo/search?q=${encodeURIComponent(query)}`);
        const json = await res.json();
        if (!cancelled && json?.ok && Array.isArray(json.data)) {
          setPredictions(json.data);
        }
      } catch {
        if (!cancelled) setPredictions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [input]);

  const choose = (item: OsmPrediction) => {
    const shortLabel = item.description.split(',').slice(0, 2).join(',').trim() || item.description;
    setInput(shortLabel);
    setPredictions([]);
    onLocationChosen({
      lat: item.lat,
      lng: item.lng,
      label: shortLabel,
    });
  };

  return (
    <div className="relative flex-1 min-w-[200px]">
      <Search className="w-3.5 h-3.5 text-black absolute left-2.5 top-2.5 pointer-events-none" />
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Search area via OpenStreetMap..."
        aria-label="Search neighborhood via OpenStreetMap"
        className="w-full h-8 pl-8 pr-6 bg-white border border-black rounded-md text-xs font-medium focus:outline-none"
      />
      {searching && (
        <span className="absolute right-2 top-2 text-[10px] font-mono text-neutral-500">...</span>
      )}
      {predictions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-black rounded-xl nb-shadow-lg z-50 divide-y divide-black/15 max-h-56 overflow-y-auto"
        >
          {predictions.map((p) => (
            <button
              key={p.placeId}
              type="button"
              role="option"
              onClick={() => choose(p)}
              className="w-full px-3 py-2 text-left text-xs font-bold hover:bg-[#ffe17c] truncate"
            >
              {p.description}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

function createPinIcon(fillColor: string, isHighlighted: boolean, labelText?: string): L.DivIcon {
  const size = isHighlighted ? 34 : 26;
  const ring = isHighlighted ? 'box-shadow: 0 0 0 3px #000000;' : 'box-shadow: 2px 2px 0px #000000;';
  return L.divIcon({
    className: 'revive-custom-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
    html: `<div style="
      width:${size}px;
      height:${size}px;
      background:${fillColor};
      border:2px solid #000000;
      border-radius:9999px 9999px 9999px 0;
      transform:rotate(-45deg);
      display:flex;
      align-items:center;
      justify-content:center;
      ${ring}
    "><span style="transform:rotate(45deg);font-size:${isHighlighted ? 12 : 10}px;font-weight:800;color:#000000;font-family:monospace;">${labelText || ''}</span></div>`,
  });
}

function createUserCenterIcon(): L.DivIcon {
  return L.divIcon({
    className: 'revive-user-center-pin',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="
      width:24px;
      height:24px;
      background:#171e19;
      border:2px solid #ffffff;
      border-radius:9999px;
      box-shadow:0 0 0 2px #000000;
      display:flex;
      align-items:center;
      justify-content:center;
    "><div style="width:8px;height:8px;background:#ffe17c;border-radius:9999px;"></div></div>`,
  });
}

export const LocalFixerMap: React.FC<LocalFixerMapProps> = ({
  technicians = MOCK_TECHNICIANS,
  onSelectFixerForBooking,
}) => {
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>({
    lat: 12.9716,
    lng: 77.6412,
  });
  const [mapViewportCenter, setMapViewportCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [showSearchAreaBtn, setShowSearchAreaBtn] = useState(false);
  const [locationLabel, setLocationLabel] = useState<string>('Bengaluru · Tap map or search');
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [tileWarning, setTileWarning] = useState(false);

  // Filters: 10 km default radius per spec Section 7.2
  const [selectedTier, setSelectedTier] = useState<ProviderTier | 'all'>('all');
  const [selectedCategory, setSelectedCategory] = useState<ApplianceCategory | 'all'>('all');
  const [maxDistance, setMaxDistance] = useState<number>(10);
  const [activeTechId, setActiveTechId] = useState<string | null>(null);
  const [hoveredTechId, setHoveredTechId] = useState<string | null>(null);
  const [infoWindowTech, setInfoWindowTech] = useState<Technician | null>(null);

  // Travel times from OSRM /api/routes/matrix + Optional external OpenStreetMap Overpass layer
  const [travelTimes, setTravelTimes] = useState<Record<string, { minutes: number; approx: boolean }>>({});
  const [showExternalShops, setShowExternalShops] = useState(false);
  const [externalShops, setExternalShops] = useState<ExternalShop[]>([]);
  const [boundedTechs, setBoundedTechs] = useState<Technician[] | null>(null);
  const [boundsError, setBoundsError] = useState<string | null>(null);

  // Leaflet instance refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const suppressMoveEndRef = useRef<boolean>(false);

  const reverseGeocodeLabel = useCallback(async (lat: number, lng: number, prefix = '') => {
    try {
      const res = await fetch(`/api/osm/reverse?lat=${lat}&lng=${lng}`);
      const json = await res.json();
      if (json?.ok && json.data?.label) {
        setLocationLabel(prefix ? `${prefix}: ${json.data.label}` : json.data.label);
        return;
      }
    } catch {
      // Fallback to coordinates below
    }
    setLocationLabel(`${prefix || 'Pin'}: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  }, []);

  const requestCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationLabel('Geolocation unavailable · Search OSM or click map');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setShowSearchAreaBtn(false);
        setIsLocating(false);
        setTravelTimes({});
        reverseGeocodeLabel(coords.lat, coords.lng, 'GPS');
      },
      () => {
        setIsLocating(false);
        setLocationLabel('Bengaluru · Tap map or search');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }, [reverseGeocodeLabel]);

  useEffect(() => {
    requestCurrentLocation();
  }, [requestCurrentLocation]);

  // Geohash-bounded live Firestore subscription for map viewport center & radius
  useEffect(() => {
    let active = true;
    setBoundsError(null);
    const unsub = subscribeToProvidersInBounds(
      userLocation.lat,
      userLocation.lng,
      maxDistance,
      (providers, meta) => {
        if (!active) return;
        // Fall back smoothly to passed directory prop if Firestore has no geohash-indexed docs yet
        if (meta.docCount > 0) {
          setBoundedTechs(providers);
        } else {
          setBoundedTechs(null);
        }
      },
      (errMsg) => {
        if (!active) return;
        setBoundedTechs(null);
        setBoundsError(errMsg);
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [userLocation.lat, userLocation.lng, maxDistance]);

  const effectiveSourceTechs = useMemo(() => {
    if (boundedTechs && boundedTechs.length > 0) {
      // Merge with non-overlapping fallback entries outside Firestore query only if none returned
      return boundedTechs;
    }
    return technicians;
  }, [boundedTechs, technicians]);

  // Verified active non-paused providers with distance
  const techsWithLiveDistance = useMemo(() => {
    return filterProvidersForMap(technicians, userLocation, 9999, 'all', 'all');
  }, [technicians, userLocation]);

  const filteredTechs = useMemo(() => {
    return filterProvidersForMap(effectiveSourceTechs, userLocation, maxDistance, selectedTier, selectedCategory);
  }, [effectiveSourceTechs, userLocation, maxDistance, selectedTier, selectedCategory]);

  // Clear stale popup/selection when shrinking radius hides that provider
  useEffect(() => {
    if (infoWindowTech && !filteredTechs.some((t) => t.id === infoWindowTech.id)) {
      setInfoWindowTech(null);
    }
    if (activeTechId && !filteredTechs.some((t) => t.id === activeTechId)) {
      setActiveTechId(filteredTechs[0]?.id || null);
    }
  }, [filteredTechs, infoWindowTech, activeTechId]);

  // Fetch cached OSRM travel times for top 5 visible markers in one batch call
  useEffect(() => {
    const top5 = filteredTechs.slice(0, 5).filter((tech) => !(tech.id in travelTimes));
    if (top5.length === 0) return;

    let cancelled = false;
    fetch('/api/routes/matrix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: { lat: userLocation.lat, lng: userLocation.lng },
        destinations: top5.map((t) => ({ id: t.id, lat: t.lat, lng: t.lng })),
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d?.ok || !Array.isArray(d.data)) return;
        setTravelTimes((prev) => {
          const next = { ...prev };
          for (const item of d.data) {
            next[item.id] = { minutes: item.minutes, approx: Boolean(item.approx) };
          }
          return next;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [filteredTechs, userLocation, travelTimes]);

  // Optional external OpenStreetMap Overpass repair shops filtered by maxDistance radius
  useEffect(() => {
    if (!showExternalShops) {
      setExternalShops([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/places/external-shops?lat=${userLocation.lat}&lng=${userLocation.lng}&radiusKm=${maxDistance}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok && Array.isArray(d.data)) {
          setExternalShops(
            d.data.filter(
              (shop: ExternalShop) =>
                computeHaversineKm(userLocation.lat, userLocation.lng, shop.lat, shop.lng) <= maxDistance
            )
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showExternalShops, userLocation, maxDistance]);

  const activeTech = useMemo(() => {
    if (activeTechId) {
      return filteredTechs.find((t) => t.id === activeTechId) || filteredTechs[0];
    }
    return filteredTechs[0];
  }, [activeTechId, filteredTechs]);

  // Initialize Leaflet OpenStreetMap instance once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [userLocation.lat, userLocation.lng],
      zoom: 12,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    });

    tileLayer.on('tileerror', () => {
      setTileWarning(true);
    });
    tileLayer.on('tileload', () => {
      setTileWarning(false);
    });
    tileLayer.addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const circle = L.circle([userLocation.lat, userLocation.lng], {
      radius: maxDistance * 1000,
      color: '#171e19',
      weight: 2,
      dashArray: '6 6',
      fillColor: '#ffe17c',
      fillOpacity: 0.08,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const next = { lat: e.latlng.lat, lng: e.latlng.lng };
      setUserLocation(next);
      setShowSearchAreaBtn(false);
      setTravelTimes({});
      reverseGeocodeLabel(next.lat, next.lng, 'Pin');
    });

    map.on('moveend', () => {
      if (suppressMoveEndRef.current) {
        suppressMoveEndRef.current = false;
        return;
      }
      const center = map.getCenter();
      setMapViewportCenter({ lat: center.lat, lng: center.lng });
      setShowSearchAreaBtn(true);
    });

    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;
    radiusCircleRef.current = circle;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      radiusCircleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter Leaflet map and fit bounds to radius ring when userLocation or maxDistance changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const circle = radiusCircleRef.current;
    if (!map) return;

    suppressMoveEndRef.current = true;
    if (circle) {
      circle.setLatLng([userLocation.lat, userLocation.lng]);
      circle.setRadius(maxDistance * 1000);
      map.fitBounds(circle.getBounds(), { padding: [22, 22], maxZoom: 14, animate: true });
    } else {
      map.setView([userLocation.lat, userLocation.lng], map.getZoom(), { animate: true });
    }
  }, [userLocation, maxDistance]);

  // Sync Leaflet markers with filtered providers + external OSM shops
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    // Search center marker
    L.marker([userLocation.lat, userLocation.lng], {
      icon: createUserCenterIcon(),
      title: 'Search Center',
      zIndexOffset: 500,
    }).addTo(layer);

    // Verified Revive provider markers
    filteredTechs.forEach((tech) => {
      const isHighlighted = activeTech?.id === tech.id || hoveredTechId === tech.id;
      const pinBackground =
        tech.tier === 'volunteer'
          ? '#b7c6c2'
          : tech.tier === 'repair_cafe'
          ? '#ffe17c'
          : '#ffffff';

      const glyph =
        tech.tier === 'volunteer' ? 'V' : tech.tier === 'repair_cafe' ? 'C' : 'P';

      const approxPos = roundCoordinates2Decimals(tech.lat, tech.lng);
      const marker = L.marker([approxPos.lat, approxPos.lng], {
        icon: createPinIcon(pinBackground, isHighlighted, glyph),
        title: `${tech.name} (${tech.tierLabel})`,
        zIndexOffset: isHighlighted ? 400 : 100,
      });

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setActiveTechId(tech.id);
        setInfoWindowTech(tech);
      });

      marker.addTo(layer);
    });

    // External OpenStreetMap repair shops layer (unverified)
    if (showExternalShops) {
      externalShops.forEach((shop) => {
        const marker = L.marker([shop.lat, shop.lng], {
          icon: createPinIcon('#272727', false, 'S'),
          title: `${shop.name} (Not on Revive, unverified)`,
          zIndexOffset: 50,
        });
        marker.bindPopup(
          `<div style="font-family:Satoshi,sans-serif;max-width:220px;">
            <div style="font-size:10px;font-weight:800;text-transform:uppercase;background:#e4e4e7;border:1px solid #000;border-radius:4px;padding:1px 5px;display:inline-block;margin-bottom:4px;">Unverified · OSM</div>
            <div style="font-weight:800;font-size:13px;color:#000;">${shop.name}</div>
            <div style="font-size:11px;color:#52525b;margin:2px 0 6px;">${shop.address}</div>
            <a href="${shop.directionsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 8px;background:#000;color:#ffe17c;font-size:11px;font-weight:800;border-radius:6px;text-decoration:none;">OSM Directions ↗</a>
          </div>`
        );
        marker.addTo(layer);
      });
    }
  }, [filteredTechs, activeTech, hoveredTechId, userLocation, showExternalShops, externalShops]);

  const handleSearchThisArea = () => {
    if (mapViewportCenter) {
      setUserLocation(mapViewportCenter);
      setTravelTimes({});
      setShowSearchAreaBtn(false);
      reverseGeocodeLabel(mapViewportCenter.lat, mapViewportCenter.lng, 'Area');
    }
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              OpenStreetMap · Nominatim &amp; OSRM Integration
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter text-black">
              Local Fixer &amp; Repair Cafe Radar
            </h1>
            <p className="text-sm sm:text-base text-neutral-700 font-medium mt-1 max-w-2xl">
              Verified community volunteers, local professionals, and repair cafes within {maxDistance} km.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowExternalShops((v) => !v)}
            className={`px-3.5 py-2 text-xs font-extrabold rounded-xl border-2 border-black flex items-center gap-1.5 self-start ${
              showExternalShops ? 'bg-black text-[#ffe17c]' : 'bg-white text-black hover:bg-[#ffe17c]'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>{showExternalShops ? 'Hide External OSM Shops' : 'Show External OSM Shops (Unverified)'}</span>
          </button>
        </div>

        {/* Filter Controls */}
        <div className="bg-white border-2 border-black rounded-2xl p-5 mb-6 grid grid-cols-1 md:grid-cols-3 gap-5 items-center nb-shadow-sm">
          <div>
            <label className="block text-xs font-extrabold text-black mb-2 uppercase tracking-wider">
              Provider Tier
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'volunteer', 'independent_pro', 'repair_cafe'] as const).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setSelectedTier(tier)}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                    selectedTier === tier
                      ? 'bg-[#171e19] text-[#ffe17c]'
                      : tier === 'volunteer'
                      ? 'bg-[#b7c6c2] text-black'
                      : tier === 'repair_cafe'
                      ? 'bg-[#ffe17c] text-black'
                      : 'bg-white text-black'
                  }`}
                >
                  {tier === 'all'
                    ? 'All Tiers'
                    : tier === 'volunteer'
                    ? 'Volunteers'
                    : tier === 'independent_pro'
                    ? 'Local Pros'
                    : 'Repair Cafes'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-black mb-2 uppercase tracking-wider">
              Appliance Skill
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as any)}
              className="w-full h-10 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl text-black"
            >
              <option value="all">Any Category</option>
              {CATEGORIES_CONFIG.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between items-center mb-2 gap-2">
              <label htmlFor="radius-slider" className="text-xs font-extrabold text-black uppercase tracking-wider">
                Search Radius
              </label>
              <span
                data-testid="visible-tech-count"
                className="text-[11px] font-mono font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md text-black"
              >
                {maxDistance} km · {filteredTechs.length}/{techsWithLiveDistance.length} fixers
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Radius filter presets">
              {[2, 5, 10, 25].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => setMaxDistance(km)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-extrabold rounded-lg border-2 border-black transition-colors ${
                    maxDistance === km
                      ? 'bg-[#171e19] text-[#ffe17c]'
                      : 'bg-white text-black hover:bg-[#ffe17c]'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
            <input
              id="radius-slider"
              type="range"
              min="2"
              max="25"
              step="1"
              value={maxDistance}
              onChange={(e) => setMaxDistance(parseInt(e.target.value, 10))}
              className="w-full accent-black cursor-pointer"
            />
          </div>
        </div>

        {/* Map + List */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border-2 border-black rounded-2xl overflow-hidden flex flex-col h-[560px] nb-shadow-lg relative z-0 isolate">
            <div className="px-4 py-2.5 bg-[#ffe17c] border-b-2 border-black flex flex-wrap items-center justify-between gap-2 text-xs text-black relative z-20">
              <div className="flex items-center gap-2 font-extrabold truncate max-w-[230px]">
                <Navigation className="w-4 h-4 shrink-0" />
                <span className="truncate">{locationLabel}</span>
              </div>

              <OsmSearchBox
                onLocationChosen={(loc) => {
                  setUserLocation({ lat: loc.lat, lng: loc.lng });
                  setTravelTimes({});
                  setShowSearchAreaBtn(false);
                  setLocationLabel(loc.label);
                }}
              />

              <button
                onClick={requestCurrentLocation}
                disabled={isLocating}
                className="px-2.5 py-1 bg-white hover:bg-black hover:text-[#ffe17c] border border-black rounded-md font-extrabold text-[11px] flex items-center gap-1"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>{isLocating ? 'Locating...' : 'My Location'}</span>
              </button>
            </div>

            <div className="relative flex-1 w-full h-full min-h-[460px] revive-osm-map">
              <div
                ref={mapContainerRef}
                data-testid="osm-fixer-map"
                className="w-full h-full z-0"
              />

              {/* Explicit Search This Area Button (Sec 7.2) */}
              {showSearchAreaBtn && (
                <button
                  type="button"
                  onClick={handleSearchThisArea}
                  className="absolute top-3 left-1/2 -translate-x-1/2 z-[450] px-4 py-2 bg-black text-[#ffe17c] border-2 border-white rounded-full text-xs font-extrabold flex items-center gap-1.5 nb-shadow-sm"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Search this area</span>
                </button>
              )}

              {(tileWarning || boundsError) && (
                <div className="absolute top-3 right-3 z-[450] px-3 py-1.5 bg-[#ffe17c] border-2 border-black rounded-lg text-[11px] font-bold text-black nb-shadow-sm">
                  {tileWarning
                    ? 'OSM tile server slow — pins & distance filters remain active'
                    : 'Live directory sync unavailable — showing cached local providers'}
                </div>
              )}

              {/* Selected Pin Detail Card (Desktop Overlay / Mobile Bottom Sheet) */}
              <AnimatePresence>
                {infoWindowTech && (
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 16 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="fixed sm:absolute bottom-20 sm:bottom-auto left-3 right-3 sm:left-auto sm:top-14 sm:right-3 z-[450] sm:w-72 bg-white border-2 border-black rounded-2xl p-3.5 nb-shadow-lg text-black space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 bg-[#ffe17c] border border-black rounded inline-block">
                        {infoWindowTech.tierLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInfoWindowTech(null)}
                        aria-label="Close pin details"
                        className="p-1 rounded hover:bg-neutral-200 min-w-[32px] min-h-[32px] flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="font-extrabold text-sm leading-tight">{infoWindowTech.name}</div>
                    <div className="text-xs text-neutral-600">{infoWindowTech.address}</div>
                    <div className="text-xs font-mono font-bold">
                      {infoWindowTech.distanceKm} km{' '}
                      {travelTimes[infoWindowTech.id]
                        ? `· ~${travelTimes[infoWindowTech.id].minutes} min`
                        : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectFixerForBooking(infoWindowTech)}
                      className="w-full min-h-[44px] py-2 bg-black text-[#ffe17c] text-xs font-extrabold uppercase rounded-lg nb-btn"
                    >
                      Request Repair
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Map Legend Strip (keeps OSM attribution unobstructed) */}
            <div className="bg-white border-t-2 border-black px-4 py-2.5 flex items-center justify-between text-[11px] font-bold text-black shrink-0">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-sm bg-[#b7c6c2] border border-black inline-block" />
                  Volunteers
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-sm bg-white border border-black inline-block" />
                  Local Pros
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded-sm bg-[#ffe17c] border border-black inline-block" />
                  Repair Cafes
                </span>
                {showExternalShops && (
                  <span className="flex items-center gap-1">
                    <span className="w-3 h-3 rounded-sm bg-[#272727] border border-black inline-block" />
                    Unverified OSM Shops
                  </span>
                )}
              </div>
              <span className="font-mono text-[10px]">{filteredTechs.length} Verified</span>
            </div>
          </div>

          {/* Right Directory Column */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {activeTech ? (
              <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm">
                <div className="flex items-start justify-between mb-2">
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border border-black bg-[#ffe17c]">
                    {activeTech.tierLabel}
                  </span>
                  <div className="font-display text-base font-extrabold font-mono">
                    {activeTech.baseFee === 0 ? 'FREE' : `₹${activeTech.baseFee} Base`}
                  </div>
                </div>
                <h3 className="font-display font-extrabold text-xl text-black">{activeTech.name}</h3>
                {activeTech.businessName && (
                  <div className="text-xs font-bold text-neutral-700 mb-2">{activeTech.businessName}</div>
                )}

                <div className="text-xs flex items-center gap-3 py-2 border-y-2 border-black mb-3 font-bold flex-wrap">
                  <span className="flex items-center">
                    <Star className="w-4 h-4 fill-[#ffbc2e] text-black mr-1" />
                    {activeTech.rating} ({activeTech.reviewsCount})
                  </span>
                  <span>·</span>
                  <span>{activeTech.distanceKm} km</span>
                  {travelTimes[activeTech.id] && (
                    <>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />~{travelTimes[activeTech.id].minutes} min{' '}
                        {travelTimes[activeTech.id].approx ? '(approx.)' : ''}
                      </span>
                    </>
                  )}
                </div>

                <div className="text-xs text-neutral-800 font-medium mb-4">
                  <strong className="text-black">Area:</strong> {activeTech.address}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => onSelectFixerForBooking(activeTech)}
                    className="flex-1 h-11 bg-black text-[#ffe17c] text-xs font-extrabold uppercase rounded-xl nb-btn flex items-center justify-center gap-1.5"
                  >
                    <span>Request Repair</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href={`tel:${activeTech.phone}`}
                    className="h-11 px-3.5 bg-white hover:bg-[#ffe17c] rounded-xl flex items-center justify-center text-black nb-btn"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="p-6 text-center bg-white border-2 border-black rounded-2xl text-xs font-bold space-y-3 nb-shadow-sm">
                <div>No verified providers within {maxDistance} km.</div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {maxDistance < 10 && (
                    <button
                      type="button"
                      onClick={() => setMaxDistance(10)}
                      className="nb-btn px-3.5 py-1.5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
                    >
                      Widen to 10 km
                    </button>
                  )}
                  {maxDistance < 25 && (
                    <button
                      type="button"
                      onClick={() => setMaxDistance(25)}
                      className="nb-btn px-3.5 py-1.5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl"
                    >
                      Widen to 25 km
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Hover-synced Provider List */}
            <div className="bg-white border-2 border-black rounded-2xl p-4 nb-shadow-sm space-y-2 max-h-60 overflow-y-auto">
              <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                Verified Providers ({filteredTechs.length})
              </div>
              {filteredTechs.map((tech) => (
                <button
                  key={tech.id}
                  onMouseEnter={() => setHoveredTechId(tech.id)}
                  onMouseLeave={() => setHoveredTechId(null)}
                  onClick={() => {
                    setActiveTechId(tech.id);
                    setInfoWindowTech(tech);
                    if (mapInstanceRef.current) {
                      const approxPos = roundCoordinates2Decimals(tech.lat, tech.lng);
                      suppressMoveEndRef.current = true;
                      mapInstanceRef.current.panTo([approxPos.lat, approxPos.lng], { animate: true });
                    }
                  }}
                  className={`w-full p-3 text-left rounded-xl border-2 border-black transition-colors flex items-center justify-between text-xs ${
                    activeTech?.id === tech.id ? 'bg-[#ffe17c] font-extrabold' : 'bg-white hover:bg-[#f4f4f5]'
                  }`}
                >
                  <div className="truncate pr-2">
                    <div className="font-extrabold text-black truncate">{tech.name}</div>
                    <div className="text-[11px] text-neutral-700 font-medium truncate">
                      {tech.distanceKm} km{' '}
                      {travelTimes[tech.id] ? `· ~${travelTimes[tech.id].minutes} min` : ''}
                    </div>
                  </div>
                  <span className="font-mono font-extrabold shrink-0">
                    {tech.baseFee === 0 ? 'FREE' : `₹${tech.baseFee}`}
                  </span>
                </button>
              ))}

              {showExternalShops && externalShops.length > 0 && (
                <div className="pt-3 border-t-2 border-black space-y-2">
                  <div className="text-[11px] font-extrabold uppercase text-neutral-700">
                    External Local Shops (Not on Revive, unverified)
                  </div>
                  {externalShops.map((shop) => (
                    <div key={shop.id} className="p-2.5 bg-[#f4f4f5] border border-black rounded-lg text-xs flex justify-between items-center gap-2">
                      <div className="truncate">
                        <div className="font-bold text-black truncate">{shop.name}</div>
                        <div className="text-[10px] text-neutral-600">{shop.label}</div>
                      </div>
                      <a
                        href={shop.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 bg-white border border-black rounded text-[10px] font-extrabold flex items-center gap-1 shrink-0"
                      >
                        Directions <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
