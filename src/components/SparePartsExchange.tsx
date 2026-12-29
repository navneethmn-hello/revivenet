import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { SparePart, ApplianceCategory } from '../types';
import {
  Package,
  Search,
  MapPin,
  CheckCircle2,
  ShieldCheck,
  ShoppingBag,
  Plus,
  X,
  AlertTriangle,
  Flag,
  Map as MapIcon,
  List as ListIcon,
  RefreshCw,
  ExternalLink,
  Loader2,
  Star,
  Wrench,
} from 'lucide-react';
import { CATEGORIES_CONFIG } from '../utils/repairDatabase';
import {
  IfixitShoppingPart,
  isValidPartTransition,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  PartLifecycleState,
  roundCoordinates2Decimals,
  validateSparePartListing,
} from '../utils/repairLogic';
import { useAuth } from '../firebase/authContext';
import type { LoadState } from '../utils/store';

interface SparePartsExchangeProps {
  parts: SparePart[];
  partsState?: LoadState;
  onRetryParts?: () => void;
  onReservePart?: (
    partId: string,
    repairRequestId?: string,
    reservedBy?: string,
    quantity?: number
  ) => Promise<{ success: boolean; error?: string }>;
  onAddPart?: (part: Omit<SparePart, 'id'>) => Promise<SparePart> | void;
  onApproveReservation?: (partId: string, reservationId: string, approve: boolean) => void;
  onConfirmCollection?: (partId: string, reservationId: string, actorRole: 'donor' | 'collector') => void;
  onReleasePart?: (partId: string, reservationId: string) => void;
  onReportConduct?: (targetType: 'part' | 'ticket' | 'provider' | 'message', targetId: string, reason: string) => void;
}

const PAGE_SIZE = 20;

const PartsLeafletMap: React.FC<{
  parts: SparePart[];
  onSelectPart: (part: SparePart) => void;
}> = ({ parts, onSelectPart }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [12.9716, 77.6412],
      zoom: 12,
      zoomControl: true,
    });
    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = markersRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const part of parts) {
      const approx = roundCoordinates2Decimals(part.lat || 12.9716, part.lng || 77.6412);
      const icon = L.divIcon({
        className: 'revive-part-pin',
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        html: `<div style="width:28px;height:28px;background:#ffe17c;border:2px solid #000;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-family:monospace;box-shadow:2px 2px 0 #000;">P</div>`,
      });
      const marker = L.marker([approx.lat, approx.lng], {
        icon,
        title: `${part.partName} (${part.location})`,
      });
      marker.on('click', () => onSelectPart(part));
      marker.addTo(layer);
    }
  }, [parts, onSelectPart]);

  return <div ref={containerRef} data-testid="osm-parts-map" className="h-[460px] w-full z-0" />;
};

export const SparePartsExchange: React.FC<SparePartsExchangeProps> = ({
  parts,
  partsState = 'loaded',
  onRetryParts,
  onReservePart,
  onAddPart,
  onApproveReservation,
  onConfirmCollection,
  onReleasePart,
  onReportConduct,
}) => {
  const { userProfile } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ApplianceCategory | 'all'>('all');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Reservation modal
  const [selectedPartForReserve, setSelectedPartForReserve] = useState<SparePart | null>(null);
  const [reserveLoading, setReserveLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // List Part modal
  const [showListModal, setShowListModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newCategory, setNewCategory] = useState<ApplianceCategory>('climate_airflow');
  const [newCondition, setNewCondition] = useState<SparePart['condition']>('Salvaged & Tested');
  const [newPrice, setNewPrice] = useState<number>(80);
  const [newStock, setNewStock] = useState<number>(2);
  const [newLocality, setNewLocality] = useState(userProfile?.locality || 'Indiranagar, Bengaluru');
  const [newExactAddress, setNewExactAddress] = useState('Shop 4, 12th Main, Indiranagar');
  const [newVoltage, setNewVoltage] = useState('');
  const [newSpecs, setNewSpecs] = useState('');
  const [newCompat, setNewCompat] = useState('ceiling_fan');
  const [listError, setListError] = useState<string | null>(null);

  // Report modal
  const [reportTargetPart, setReportTargetPart] = useState<SparePart | null>(null);
  const [reportReason, setReportReason] = useState('');

  // iFixit Shopping Parts Catalog tab
  const [catalogSource, setCatalogSource] = useState<'community' | 'ifixit'>('community');
  const [ifixitPartQuery, setIfixitPartQuery] = useState('laptop battery');
  const [ifixitPartsLoading, setIfixitPartsLoading] = useState(false);
  const [ifixitPartsError, setIfixitPartsError] = useState<string | null>(null);
  const [ifixitPartsSafetyReason, setIfixitPartsSafetyReason] = useState<string | null>(null);
  const [ifixitShoppingParts, setIfixitShoppingParts] = useState<IfixitShoppingPart[]>([]);
  const [selectedIfixitPart, setSelectedIfixitPart] = useState<IfixitShoppingPart | null>(null);
  const [ifixitLoadedOnce, setIfixitLoadedOnce] = useState(false);

  const fetchIfixitPartsCatalog = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setIfixitPartsError('Enter at least 2 characters to search iFixit shopping parts.');
      return;
    }
    setIfixitPartsLoading(true);
    setIfixitPartsError(null);
    setIfixitPartsSafetyReason(null);
    try {
      const res = await fetch(`/api/ifixit/parts/search?q=${encodeURIComponent(trimmed)}`);
      const payload = await res.json();
      if (payload?.safetyBlocked) {
        setIfixitShoppingParts([]);
        setIfixitPartsSafetyReason(payload.safetyReason || 'High-voltage components cannot be listed.');
        return;
      }
      if (!res.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || 'Could not load iFixit shopping parts.');
      }
      setIfixitShoppingParts(payload.data.parts || []);
      setIfixitLoadedOnce(true);
    } catch (err: any) {
      setIfixitPartsError(err?.message || 'Unable to load iFixit shopping parts.');
    } finally {
      setIfixitPartsLoading(false);
    }
  };

  useEffect(() => {
    if (catalogSource === 'ifixit' && !ifixitLoadedOnce && !ifixitPartsLoading) {
      fetchIfixitPartsCatalog(ifixitPartQuery);
    }
  }, [catalogSource, ifixitLoadedOnce]);

  const activePartsList = parts || [];

  const filteredParts = useMemo(() => {
    return activePartsList.filter((part) => {
      if (part.status === 'removed' || part.status === 'withdrawn') return false;
      if (selectedCategory !== 'all' && part.category !== selectedCategory) return false;
      if (radiusKm < 999 && (part.distanceKm ?? 0) > radiusKm) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        (part.partName || '').toLowerCase().includes(q) ||
        (part.partCode || '').toLowerCase().includes(q) ||
        (part.specs || '').toLowerCase().includes(q) ||
        (part.sellerName || '').toLowerCase().includes(q) ||
        (part.location || '').toLowerCase().includes(q)
      );
    });
  }, [activePartsList, selectedCategory, radiusKm, searchQuery]);

  const paginatedParts = filteredParts.slice(0, visibleCount);

  const handleConfirmReservation = async () => {
    if (!selectedPartForReserve) return;
    const currentStatus = (selectedPartForReserve.status || 'available') as PartLifecycleState;
    if (!isValidPartTransition(currentStatus, 'reserved')) {
      setToastMsg({
        type: 'err',
        text: `Cannot reserve part while status is "${currentStatus}".`,
      });
      setSelectedPartForReserve(null);
      return;
    }
    setReserveLoading(true);
    if (onReservePart) {
      const res = await onReservePart(
        selectedPartForReserve.id,
        'tkt_direct',
        userProfile?.uid || 'customer_guest',
        1
      );
      if (res.success) {
        setToastMsg({
          type: 'ok',
          text: `Hold requested for 1x ${selectedPartForReserve.partName}. Donor approval unlocks exact pickup address.`,
        });
      } else {
        setToastMsg({ type: 'err', text: res.error || 'Failed to reserve part.' });
      }
    }
    setReserveLoading(false);
    setSelectedPartForReserve(null);
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    setListError(null);
    const hvCheck = validateSparePartListing({
      partName: newName,
      specs: newSpecs,
      compatibleAppliances: [newCompat],
      voltageRating: newVoltage,
    });
    if (!hvCheck.isValid) {
      setListError(hvCheck.reason || 'High-voltage components cannot be listed.');
      return;
    }

    if (onAddPart) {
      await onAddPart({
        ownerId: userProfile?.uid || 'tech_1',
        partName: newName.trim(),
        partCode: newCode.trim() || `PRT-${Date.now().toString().slice(-4)}`,
        category: newCategory,
        compatibleAppliances: [newCompat],
        condition: newCondition,
        price: Number(newPrice),
        isFree: Number(newPrice) === 0,
        sellerName: userProfile?.displayName || 'Community Donor',
        sellerTier:
          userProfile?.activeRole === 'independent_pro'
            ? 'Technician'
            : userProfile?.activeRole === 'organisation'
            ? 'Shop'
            : 'Volunteer',
        distanceKm: 0.8,
        inStockCount: Number(newStock),
        availableQuantity: Number(newStock),
        reservedQuantity: 0,
        location: newLocality.trim(),
        exactPickupAddress: newExactAddress.trim(),
        voltageRating: newVoltage.trim() || undefined,
        specs: newSpecs.trim() || 'Tested salvaged household component',
        status: 'available',
        lat: userProfile?.homeLat || 12.9716,
        lng: userProfile?.homeLng || 77.6412,
      });
    }

    setShowListModal(false);
    setNewName('');
    setNewCode('');
    setNewSpecs('');
    setNewVoltage('');
    setToastMsg({ type: 'ok', text: `Listed "${newName}" in local spare-parts inventory.` });
  };

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetPart || !reportReason.trim()) return;
    onReportConduct?.('part', reportTargetPart.id, reportReason.trim());
    setReportTargetPart(null);
    setReportReason('');
    setToastMsg({ type: 'ok', text: 'Conduct report submitted to Platform Admin queue.' });
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[80vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              Segregated Spare-Parts Exchange · 5-Step Lifecycle
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
              Community Spare Parts Exchange
            </h1>
            <p className="text-sm sm:text-base text-neutral-700 font-medium mt-1 max-w-2xl">
              Salvaged &amp; surplus components within local distance. HV microwave capacitors and transformers (&gt;1000V) are blocked for safety.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            <div className="flex bg-white border-2 border-black rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 ${
                  viewMode === 'list' ? 'bg-[#171e19] text-[#ffe17c]' : 'text-black'
                }`}
              >
                <ListIcon className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 border-l-2 border-black ${
                  viewMode === 'map' ? 'bg-[#171e19] text-[#ffe17c]' : 'text-black'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Map</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setListError(null);
                setShowListModal(true);
              }}
              className="h-11 px-4 bg-black text-[#ffe17c] hover:bg-[#171e19] text-xs font-extrabold uppercase tracking-wider rounded-xl nb-btn flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>List Salvaged Part</span>
            </button>
          </div>
        </div>

        {/* Source Mode Switcher: Community Salvaged vs iFixit Shopping Parts */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => setCatalogSource('community')}
            className={`px-4 py-2.5 text-xs font-extrabold rounded-xl border-2 border-black transition-colors flex items-center gap-2 ${
              catalogSource === 'community'
                ? 'bg-[#ffe17c] text-black nb-shadow-sm'
                : 'bg-white text-black hover:bg-[#b7c6c2]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Community Salvaged Exchange ({activePartsList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setCatalogSource('ifixit')}
            className={`px-4 py-2.5 text-xs font-extrabold rounded-xl border-2 border-black transition-colors flex items-center gap-2 ${
              catalogSource === 'ifixit'
                ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm'
                : 'bg-white text-black hover:bg-[#ffe17c]'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>iFixit Shopping Parts Catalog</span>
          </button>
        </div>

        {catalogSource === 'ifixit' ? (
          <div className="space-y-6">
            <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ffe17c] border border-black rounded text-[11px] font-extrabold uppercase tracking-wider text-black mb-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>iFixit API 2.0 · Replacement Part Pricing &amp; Stock</span>
                </div>
                <h2 className="font-display font-extrabold text-2xl text-black">
                  Search Official iFixit Shopping Parts
                </h2>
                <p className="text-xs text-neutral-700 font-medium mt-0.5">
                  Look up real-time part SKUs, pricing, availability, ratings, and device compatibility sourced directly from iFixit repair guides.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  fetchIfixitPartsCatalog(ifixitPartQuery);
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={ifixitPartQuery}
                    onChange={(e) => setIfixitPartQuery(e.target.value)}
                    placeholder="Search device or component (e.g. 'laptop battery', 'fan', 'display', 'speaker')..."
                    className="w-full h-11 pl-10 pr-3 text-sm font-bold bg-[#f4f4f5] border-2 border-black rounded-xl text-black focus:outline-none focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ifixitPartsLoading}
                  className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl flex items-center justify-center gap-2 shrink-0"
                >
                  {ifixitPartsLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Fetching Parts...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>Lookup Shopping Parts</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                  Quick Search:
                </span>
                {['laptop battery', 'fan', 'display', 'speaker', 'charger port'].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setIfixitPartQuery(chip);
                      fetchIfixitPartsCatalog(chip);
                    }}
                    className={`px-3 py-1 text-xs font-bold border-2 border-black rounded-lg capitalize ${
                      ifixitPartQuery.toLowerCase() === chip
                        ? 'bg-[#ffe17c] text-black'
                        : 'bg-[#f4f4f5] hover:bg-[#b7c6c2] text-black'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {ifixitPartsSafetyReason && (
              <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-start gap-3 nb-shadow-sm">
                <AlertTriangle className="w-5 h-5 text-black shrink-0 mt-0.5" />
                <div className="text-xs font-bold text-black">{ifixitPartsSafetyReason}</div>
              </div>
            )}

            {ifixitPartsError && (
              <div className="p-4 bg-white border-2 border-black rounded-xl flex items-center gap-2.5 text-xs font-bold text-black">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{ifixitPartsError}</span>
              </div>
            )}

            {ifixitPartsLoading && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="bg-white border-2 border-black rounded-2xl p-5 h-64 animate-pulse" />
                ))}
              </div>
            )}

            {!ifixitPartsLoading && ifixitShoppingParts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {ifixitShoppingParts.map((sp) => (
                  <div
                    key={sp.slug}
                    className="bg-white border-2 border-black rounded-2xl p-5 flex flex-col justify-between nb-shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="text-[11px] font-mono font-extrabold text-black bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md uppercase">
                          {sp.mpn || sp.slug.slice(0, 14)}
                        </span>
                        <span
                          className={`text-[11px] font-extrabold px-2.5 py-0.5 border border-black rounded-md ${
                            sp.inStock === false ? 'bg-neutral-200 text-neutral-800' : 'bg-[#b7c6c2] text-black'
                          }`}
                        >
                          {sp.availability || 'Check Store'}
                        </span>
                      </div>

                      {sp.imageUrl && (
                        <div className="mb-3 h-40 bg-[#f4f4f5] border-2 border-black rounded-xl overflow-hidden flex items-center justify-center">
                          <img
                            src={sp.imageUrl}
                            alt={sp.name}
                            width={320}
                            height={160}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-2"
                          />
                        </div>
                      )}

                      <h3 className="font-display font-extrabold text-lg text-black leading-snug mb-1.5">
                        {sp.name}
                      </h3>

                      {sp.description && (
                        <p className="text-xs text-neutral-700 font-medium line-clamp-2 mb-3">
                          {sp.description}
                        </p>
                      )}

                      <div className="text-xs text-neutral-700 space-y-1 py-2.5 border-t-2 border-black mb-4">
                        {sp.sourceGuideTitle && (
                          <div className="truncate">
                            <span className="font-medium">Guide: </span>
                            <strong className="text-black">{sp.sourceGuideTitle}</strong>
                          </div>
                        )}
                        {sp.ratingValue !== undefined && (
                          <div className="flex items-center gap-1 font-bold text-black">
                            <Star className="w-3.5 h-3.5 fill-[#ffbc2e] text-black" />
                            <span>
                              {sp.ratingValue} ({sp.reviewCount || 0} reviews)
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t-2 border-black gap-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                          Store Price
                        </div>
                        <div className="font-display text-xl font-extrabold font-mono text-black">
                          {sp.price !== undefined
                            ? `${sp.priceCurrency === 'USD' ? '$' : ''}${sp.price.toFixed(2)}`
                            : 'Check Store'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedIfixitPart(sp)}
                          className="nb-btn h-10 px-3 bg-white text-black text-xs font-extrabold rounded-xl"
                        >
                          Details
                        </button>
                        <a
                          href={sp.storeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="nb-btn h-10 px-3 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl inline-flex items-center gap-1"
                        >
                          <span>Shop</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>

        {/* Filter and Search Bar */}
        <div className="bg-white border-2 border-black rounded-2xl p-4 mb-6 space-y-3 nb-shadow-sm">
          <div className="flex flex-col lg:flex-row gap-3 items-center justify-between">
            <div className="relative w-full lg:w-96">
              <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search part name or code (e.g. '6201z', 'coupler', 'belt')..."
                className="w-full h-11 pl-10 pr-3 text-sm font-medium bg-[#f4f4f5] border-2 border-black rounded-xl focus:bg-white focus:outline-none text-black"
              />
            </div>

            {/* Distance Filter Pills */}
            <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                Radius:
              </span>
              {[
                { label: '2 km', val: 2 },
                { label: '5 km', val: 5 },
                { label: '10 km', val: 10 },
                { label: 'All City', val: 999 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setRadiusKm(opt.val)}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-xl border-2 border-black transition-colors ${
                    radiusKm === opt.val
                      ? 'bg-[#ffe17c] text-black nb-shadow-sm'
                      : 'bg-white text-black hover:bg-[#f4f4f5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              All Categories
            </button>
            {CATEGORIES_CONFIG.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3.5 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                  selectedCategory === c.id
                    ? 'bg-[#171e19] text-[#ffe17c]'
                    : 'bg-white text-black hover:bg-[#ffe17c]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Toast Alert */}
        {toastMsg && (
          <div
            className={`p-4 border-2 border-black rounded-xl mb-6 flex items-center justify-between nb-shadow-sm ${
              toastMsg.type === 'err' ? 'bg-red-100 text-red-950' : 'bg-[#ffe17c] text-black'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs font-bold">
              {toastMsg.type === 'err' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{toastMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-xs font-extrabold underline ml-4 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* STATE 1: LOADING */}
        {partsState === 'loading' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-white border-2 border-black rounded-2xl p-5 h-64 animate-pulse space-y-3"
              >
                <div className="h-5 w-1/3 bg-neutral-200 rounded" />
                <div className="h-6 w-3/4 bg-neutral-200 rounded" />
                <div className="h-16 w-full bg-neutral-100 rounded" />
                <div className="h-10 w-1/2 bg-neutral-200 rounded mt-auto" />
              </div>
            ))}
          </div>
        )}

        {/* STATE 2: ERROR */}
        {partsState === 'error' && (
          <div className="bg-white border-2 border-black rounded-2xl p-10 text-center nb-shadow-sm">
            <AlertTriangle className="w-8 h-8 text-black mx-auto mb-2" />
            <h2 className="font-display font-extrabold text-xl text-black">
              Could not load spare-parts inventory
            </h2>
            <p className="text-xs text-neutral-700 mt-1 mb-4">
              Check your network connection and retry loading Firestore inventory records.
            </p>
            {onRetryParts && (
              <button
                type="button"
                onClick={onRetryParts}
                className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl inline-flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* STATE 3 & 4: MAP VIEW (Leaflet + OpenStreetMap) */}
        {partsState === 'loaded' && viewMode === 'map' && (
          <div className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-lg mb-8 relative z-0 isolate">
            <PartsLeafletMap
              parts={filteredParts}
              onSelectPart={(p) => setSelectedPartForReserve(p)}
            />
            <div className="px-4 py-2 bg-[#ffe17c] border-t-2 border-black text-[11px] font-bold text-black flex items-center justify-between">
              <span>Showing {filteredParts.length} community parts (rounded ~1 km until approved)</span>
              <span className="font-mono">OpenStreetMap</span>
            </div>
          </div>
        )}

        {/* STATE 3 & 4: EMPTY OR LOADED LIST */}
        {partsState === 'loaded' && viewMode === 'list' && (
          <>
            {filteredParts.length === 0 ? (
              <div className="p-10 text-center bg-white border-2 border-black rounded-2xl nb-shadow-sm space-y-4">
                <Package className="w-9 h-9 text-black mx-auto" />
                <div className="font-display text-xl font-extrabold text-black">
                  No parts within {radiusKm < 999 ? `${radiusKm} km` : 'your current filters'}. Widen the search or list a part
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {radiusKm < 5 && (
                    <button
                      type="button"
                      onClick={() => setRadiusKm(5)}
                      className="nb-btn px-4 py-2 bg-[#b7c6c2] text-black text-xs font-extrabold rounded-xl"
                    >
                      Widen to 5 km
                    </button>
                  )}
                  {radiusKm < 10 && (
                    <button
                      type="button"
                      onClick={() => setRadiusKm(10)}
                      className="nb-btn px-4 py-2 bg-[#b7c6c2] text-black text-xs font-extrabold rounded-xl"
                    >
                      Widen to 10 km
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRadiusKm(999);
                      setSelectedCategory('all');
                      setSearchQuery('');
                    }}
                    className="nb-btn px-4 py-2 bg-white text-black text-xs font-extrabold rounded-xl"
                  >
                    Show All City Inventory
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowListModal(true)}
                    className="nb-btn px-4 py-2 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
                  >
                    + List Salvaged Part
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedParts.map((part) => {
                    const isOwner = userProfile && (part.ownerId === userProfile.uid || userProfile.activeRole === 'admin');
                    const myReservation = (part.activeReservations || []).find(
                      (r) => r.reservedBy === userProfile?.uid && r.status !== 'declined' && r.status !== 'expired'
                    );
                    const pendingApprovalRes = (part.activeReservations || []).filter(
                      (r) => r.status === 'pending_approval' || r.status === 'approved'
                    );
                    const availableUnits = part.availableQuantity ?? part.inStockCount;

                    return (
                      <div
                        key={part.id}
                        className="bg-white border-2 border-black rounded-2xl p-5 flex flex-col justify-between nb-shadow-sm hover:-translate-y-0.5 transition-transform"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <span className="text-[11px] font-mono font-extrabold text-black bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                              {part.partCode}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-black bg-[#b7c6c2] border border-black px-2.5 py-0.5 rounded-md">
                                {part.condition}
                              </span>
                              <button
                                type="button"
                                onClick={() => setReportTargetPart(part)}
                                className="p-1 border border-black rounded bg-white hover:bg-red-50 text-neutral-700"
                                title="Report unsafe or misleading listing"
                              >
                                <Flag className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <h3 className="font-display font-extrabold text-xl text-black mb-1.5 leading-snug">
                            {part.partName}
                          </h3>

                          <p className="text-xs text-neutral-700 font-medium mb-4 leading-relaxed">
                            {part.specs}
                          </p>

                          <div className="text-xs text-neutral-700 space-y-1.5 py-3 border-t-2 border-black mb-4">
                            <div className="flex items-center justify-between">
                              <span className="font-medium">Seller:</span>
                              <span className="font-bold text-black">{part.sellerName}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="font-medium">Locality:</span>
                              <span className="flex items-center gap-1 font-bold text-black">
                                <MapPin className="w-3.5 h-3.5 text-black" />
                                {part.location} ({part.distanceKm} km)
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="font-medium">Available Stock:</span>
                              <span className="font-mono font-extrabold text-black">
                                {availableUnits} units
                              </span>
                            </div>
                          </div>

                          {/* My Reservation 5-Step Status Card */}
                          {myReservation && (
                            <div className="mb-4 p-3 bg-[#ffe17c] border-2 border-black rounded-xl text-xs space-y-2">
                              <div className="font-extrabold text-black uppercase tracking-wider text-[10px]">
                                Your Hold Status: {myReservation.status.replace('_', ' ')}
                              </div>
                              {myReservation.status === 'approved' && (
                                <div className="p-2 bg-white border border-black rounded font-bold text-[11px]">
                                  Pickup Unlocked: {part.exactPickupAddress || part.location}
                                </div>
                              )}
                              <div className="flex flex-wrap gap-1.5">
                                {myReservation.status === 'approved' && !myReservation.collectorConfirmed && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onConfirmCollection?.(part.id, myReservation.reservationId, 'collector')
                                    }
                                    className="nb-btn px-2.5 py-1 bg-[#171e19] text-[#ffe17c] rounded-lg text-[11px] font-extrabold"
                                  >
                                    Confirm Collected
                                  </button>
                                )}
                                {myReservation.status !== 'collected' && (
                                  <button
                                    type="button"
                                    onClick={() => onReleasePart?.(part.id, myReservation.reservationId)}
                                    className="nb-btn px-2.5 py-1 bg-white text-black rounded-lg text-[11px] font-extrabold"
                                  >
                                    Cancel Hold
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Donor Management View */}
                          {isOwner && pendingApprovalRes.length > 0 && (
                            <div className="mb-4 p-3 bg-[#b7c6c2] border-2 border-black rounded-xl text-xs space-y-2">
                              <div className="font-extrabold text-black text-[11px]">
                                Donor Queue ({pendingApprovalRes.length})
                              </div>
                              {pendingApprovalRes.map((res) => (
                                <div
                                  key={res.reservationId}
                                  className="p-2 bg-white border border-black rounded-lg space-y-1.5"
                                >
                                  <div className="font-bold text-[11px]">
                                    Hold #{res.reservationId.slice(-5)} · {res.status}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {res.status === 'pending_approval' && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => onApproveReservation?.(part.id, res.reservationId, true)}
                                          className="px-2 py-1 bg-black text-[#ffe17c] rounded text-[10px] font-extrabold"
                                        >
                                          Approve Hold
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onApproveReservation?.(part.id, res.reservationId, false)}
                                          className="px-2 py-1 bg-red-100 text-red-900 border border-black rounded text-[10px] font-extrabold"
                                        >
                                          Decline
                                        </button>
                                      </>
                                    )}
                                    {res.status === 'approved' && !res.donorConfirmed && (
                                      <button
                                        type="button"
                                        onClick={() => onConfirmCollection?.(part.id, res.reservationId, 'donor')}
                                        className="px-2 py-1 bg-[#ffe17c] text-black border border-black rounded text-[10px] font-extrabold"
                                      >
                                        Confirm Handover
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t-2 border-black">
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                              Exchange Price
                            </div>
                            <div className="font-display text-2xl font-extrabold font-mono text-black">
                              {part.price === 0 ? 'FREE' : `₹${part.price}`}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedPartForReserve(part)}
                            disabled={availableUnits === 0}
                            className={`h-10 px-4 text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center gap-1.5 ${
                              availableUnits === 0
                                ? 'bg-neutral-200 text-neutral-500 border-2 border-neutral-400 cursor-not-allowed'
                                : 'bg-black text-[#ffe17c] hover:bg-[#171e19] nb-btn'
                            }`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>{availableUnits === 0 ? 'Reserved / Out' : 'Reserve Part'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {visibleCount < filteredParts.length && (
                  <div className="mt-8 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                      className="nb-btn h-11 px-6 bg-white text-black text-xs font-extrabold rounded-xl"
                    >
                      Load more ({filteredParts.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* Reservation Modal */}
        {selectedPartForReserve && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reserve-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-md overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <h2 id="reserve-modal-title" className="font-display font-extrabold text-lg text-black">
                  Reserve Salvaged Spare Part
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedPartForReserve(null)}
                  className="w-8 h-8 bg-white border-2 border-black rounded-lg flex items-center justify-center text-black font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="text-xs font-medium text-neutral-700">
                  Request a 48-hour hold. Donor approval reveals the exact pickup address.
                </div>

                <div className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-2 text-xs">
                  <div className="font-display font-extrabold text-black text-base">
                    {selectedPartForReserve.partName}
                  </div>
                  <div className="text-neutral-700 font-medium">
                    Code: <span className="font-mono font-bold text-black">{selectedPartForReserve.partCode}</span>
                  </div>
                  <div className="text-neutral-700 font-medium">
                    Locality: <strong className="text-black">{selectedPartForReserve.sellerName}</strong> ({selectedPartForReserve.location})
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t-2 border-black">
                    <span className="font-bold text-black">Exchange Price:</span>
                    <span className="font-display text-lg font-extrabold font-mono text-black">
                      {selectedPartForReserve.price === 0 ? 'FREE' : `₹${selectedPartForReserve.price}`}
                    </span>
                  </div>
                </div>

                <div className="text-xs font-bold text-black bg-[#b7c6c2] border-2 border-black rounded-xl p-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-black shrink-0" />
                  <span>Atomic stock decrement with 48h auto-expiry safety hold.</span>
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPartForReserve(null)}
                    className="flex-1 h-11 bg-white text-black text-xs font-extrabold rounded-xl nb-btn"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={reserveLoading}
                    onClick={handleConfirmReservation}
                    className="flex-1 h-11 bg-black text-[#ffe17c] hover:bg-[#171e19] text-xs font-extrabold uppercase tracking-wider rounded-xl nb-btn flex items-center justify-center gap-1.5"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{reserveLoading ? 'Requesting...' : 'Request 48h Hold'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* List New Part Modal (with HV Ban Guard) */}
        {showListModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <h2 className="font-display font-extrabold text-lg text-black">
                  List Salvaged or Surplus Component
                </h2>
                <button
                  type="button"
                  onClick={() => setShowListModal(false)}
                  className="w-8 h-8 bg-white border-2 border-black rounded-lg flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreatePart} className="p-6 space-y-3.5">
                {listError && (
                  <div className="p-3 bg-red-100 border-2 border-black rounded-xl text-xs font-extrabold text-red-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{listError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                    Part Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. 6201z Fan Bearing or Mixer Coupler"
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Category
                    </label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as ApplianceCategory)}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    >
                      {CATEGORIES_CONFIG.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Compatible Appliance
                    </label>
                    <input
                      type="text"
                      value={newCompat}
                      onChange={(e) => setNewCompat(e.target.value)}
                      placeholder="ceiling_fan"
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Condition
                    </label>
                    <select
                      value={newCondition}
                      onChange={(e) => setNewCondition(e.target.value as any)}
                      className="w-full h-10 px-2 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    >
                      <option value="Salvaged & Tested">Salvaged &amp; Tested</option>
                      <option value="Brand New (Surplus)">Surplus New</option>
                      <option value="Refurbished OEM">Refurbished</option>
                      <option value="Untested">Untested</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Price (₹, 0=Free)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(Number(e.target.value))}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Qty
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={newStock}
                      onChange={(e) => setNewStock(Number(e.target.value))}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Public Locality
                    </label>
                    <input
                      type="text"
                      required
                      value={newLocality}
                      onChange={(e) => setNewLocality(e.target.value)}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Exact Pickup Address (Private)
                    </label>
                    <input
                      type="text"
                      value={newExactAddress}
                      onChange={(e) => setNewExactAddress(e.target.value)}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Specs / Notes
                    </label>
                    <input
                      type="text"
                      value={newSpecs}
                      onChange={(e) => setNewSpecs(e.target.value)}
                      placeholder="Tested load specs..."
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Voltage Rating (Optional)
                    </label>
                    <input
                      type="text"
                      value={newVoltage}
                      onChange={(e) => setNewVoltage(e.target.value)}
                      placeholder="e.g. 230V AC or 12V DC"
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="nb-btn w-full h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold uppercase tracking-wider rounded-xl"
                >
                  Validate Safety &amp; Publish Part
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Report Listing Modal */}
        {reportTargetPart && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleSubmitReport}
              className="bg-white border-2 border-black rounded-2xl w-full max-w-md p-6 space-y-4 nb-shadow-xl"
            >
              <h3 className="font-display font-extrabold text-lg text-black">
                Report Spare Part Listing
              </h3>
              <p className="text-xs text-neutral-700">
                Flagging <strong>{reportTargetPart.partName}</strong> for admin review (e.g. HV hazard, counterfeit, or unreachable seller).
              </p>
              <textarea
                required
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe safety or policy concern..."
                className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-medium"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReportTargetPart(null)}
                  className="flex-1 h-10 bg-white text-black text-xs font-extrabold rounded-xl nb-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 h-10 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl nb-btn"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        )}
          </>
        )}

        {/* iFixit Shopping Part Details Modal (Always accessible across tabs) */}
        {selectedIfixitPart && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ifixit-part-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <h2 id="ifixit-part-modal-title" className="font-display font-extrabold text-lg text-black">
                  iFixit Shopping Part Details
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedIfixitPart(null)}
                  className="w-8 h-8 bg-white border-2 border-black rounded-lg flex items-center justify-center text-black font-bold"
                  aria-label="Close part details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                {selectedIfixitPart.imageUrl && (
                  <div className="h-44 bg-[#f4f4f5] border-2 border-black rounded-xl overflow-hidden flex items-center justify-center">
                    <img
                      src={selectedIfixitPart.imageUrl}
                      alt={selectedIfixitPart.name}
                      width={320}
                      height={176}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full object-contain p-3"
                    />
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    {selectedIfixitPart.mpn && (
                      <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-mono text-[11px] font-extrabold text-black">
                        MPN: {selectedIfixitPart.mpn}
                      </span>
                    )}
                    <span className="px-2 py-0.5 bg-[#b7c6c2] border border-black rounded text-[11px] font-extrabold text-black">
                      {selectedIfixitPart.availability || 'Check Store'}
                    </span>
                  </div>
                  <h3 className="font-display font-extrabold text-xl text-black">
                    {selectedIfixitPart.name}
                  </h3>
                  {selectedIfixitPart.description && (
                    <p className="text-xs text-neutral-700 font-medium mt-1 leading-relaxed">
                      {selectedIfixitPart.description}
                    </p>
                  )}
                </div>

                {selectedIfixitPart.compatibleDevices.length > 0 && (
                  <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-black mb-1.5">
                      Compatible Devices
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedIfixitPart.compatibleDevices.map((dev) => (
                        <span
                          key={dev}
                          className="px-2 py-0.5 bg-white border border-black rounded text-[11px] font-bold text-black"
                        >
                          {dev}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t-2 border-black">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-neutral-600">Price</div>
                    <div className="font-display text-2xl font-extrabold font-mono text-black">
                      {selectedIfixitPart.price !== undefined
                        ? `${selectedIfixitPart.priceCurrency === 'USD' ? '$' : ''}${selectedIfixitPart.price.toFixed(2)} ${selectedIfixitPart.priceCurrency}`
                        : 'Check Store'}
                    </div>
                  </div>

                  <a
                    href={selectedIfixitPart.storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl inline-flex items-center gap-2"
                  >
                    <span>View on iFixit Store</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
