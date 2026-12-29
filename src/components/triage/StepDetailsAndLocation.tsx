import React from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, LocateFixed, Upload } from 'lucide-react';
import { OsmAddressAutocomplete, WizardLeafletPicker } from './OsmLocationPicker';

interface StepDetailsAndLocationProps {
  brand: string;
  model: string;
  deviceAgeYears: number;
  faultDescription: string;
  photoUrls: string[];
  photoError: string | null;
  consumerName: string;
  consumerPhone: string;
  consumerAddress: string;
  coords: { lat: number; lng: number };
  repairMode: 'drop_off' | 'home_visit' | 'remote_guidance';
  urgency: 'Standard' | 'Urgent (Within 4h)' | 'Weekend Drop-off';
  onBack: () => void;
  onChangeField: (field: string, value: any) => void;
  onPhotoUpload: (files: FileList | null) => void;
  onRemovePhoto: (idx: number) => void;
  onUseCurrentLocation: () => void;
  onGeocodeAddress: () => void;
  onNext: () => void;
}

export const StepDetailsAndLocation: React.FC<StepDetailsAndLocationProps> = ({
  brand,
  model,
  deviceAgeYears,
  faultDescription,
  photoUrls,
  photoError,
  consumerName,
  consumerPhone,
  consumerAddress,
  coords,
  repairMode,
  urgency,
  onBack,
  onChangeField,
  onPhotoUpload,
  onRemovePhoto,
  onUseCurrentLocation,
  onGeocodeAddress,
  onNext,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="nb-btn min-h-[44px] px-3.5 py-2 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
          Step 3: Details, Photos &amp; Pin
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-extrabold uppercase text-black mb-1">Brand</label>
          <input
            type="text"
            value={brand}
            onChange={(e) => onChangeField('brand', e.target.value)}
            placeholder="e.g. Preethi, Bosch, LG"
            className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold uppercase text-black mb-1">Model</label>
          <input
            type="text"
            value={model}
            onChange={(e) => onChangeField('model', e.target.value)}
            placeholder="e.g. Zodiac MG-218"
            className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold uppercase text-black mb-1">
            Device Age (Yrs)
          </label>
          <input
            type="number"
            min={0}
            max={40}
            value={deviceAgeYears}
            onChange={(e) => onChangeField('deviceAgeYears', Number(e.target.value))}
            className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-mono font-bold"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-extrabold uppercase text-black mb-1">
          Additional Fault Notes
        </label>
        <textarea
          rows={2}
          value={faultDescription}
          onChange={(e) => onChangeField('faultDescription', e.target.value)}
          placeholder="Describe noises, error codes, or when the issue started..."
          className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-medium"
        />
      </div>

      {/* Photo Upload (Max 5) */}
      <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5] space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="text-xs font-extrabold uppercase text-black flex items-center gap-1.5">
            <Camera className="w-4 h-4" />
            <span>Photos (Optional · Max 5, 2 MB each)</span>
          </div>
          <label className="min-h-[40px] px-3 py-1.5 bg-white border-2 border-black rounded-lg text-xs font-extrabold cursor-pointer hover:bg-[#ffe17c] flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => onPhotoUpload(e.target.files)}
              className="hidden"
            />
          </label>
        </div>
        {photoError && (
          <div className="text-xs font-bold text-red-700 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{photoError}</span>
          </div>
        )}
        {photoUrls.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photoUrls.map((url, idx) => (
              <div
                key={idx}
                className="relative w-16 h-16 border-2 border-black rounded-lg overflow-hidden bg-white"
              >
                <img
                  src={url}
                  alt={`Upload ${idx + 1}`}
                  width={64}
                  height={64}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Remove upload ${idx + 1}`}
                  onClick={() => onRemovePhoto(idx)}
                  className="absolute top-0.5 right-0.5 w-5 h-5 bg-black text-white text-[11px] flex items-center justify-center rounded"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contact & Location with Nominatim Autocomplete + Leaflet Pin */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-extrabold uppercase text-black mb-1">
              Your Name
            </label>
            <input
              type="text"
              value={consumerName}
              onChange={(e) => onChangeField('consumerName', e.target.value)}
              placeholder="Full name"
              className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-black mb-1">
              Phone (Hidden until offer accepted)
            </label>
            <input
              type="text"
              value={consumerPhone}
              onChange={(e) => onChangeField('consumerPhone', e.target.value)}
              placeholder="+91 98..."
              className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-extrabold uppercase text-black mb-1">
              Preferred Repair Mode
            </label>
            <select
              value={repairMode}
              onChange={(e) => onChangeField('repairMode', e.target.value)}
              className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
            >
              <option value="drop_off">Drop-off at Provider / Cafe</option>
              <option value="home_visit">Home Visit</option>
              <option value="remote_guidance">Remote Guidance</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-black mb-1">Urgency</label>
            <select
              value={urgency}
              onChange={(e) => onChangeField('urgency', e.target.value)}
              className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
            >
              <option value="Standard">Standard (24–48h)</option>
              <option value="Urgent (Within 4h)">Urgent (Within 4h)</option>
              <option value="Weekend Drop-off">Weekend Repair Cafe</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label className="text-xs font-extrabold uppercase text-black">
              Pickup / Area Address (Rounded to ~1 km until acceptance)
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onUseCurrentLocation}
                className="text-[11px] font-extrabold underline flex items-center gap-1"
              >
                <LocateFixed className="w-3 h-3" /> Use my location
              </button>
              <button
                type="button"
                onClick={onGeocodeAddress}
                className="text-[11px] font-extrabold underline"
              >
                Pin address
              </button>
            </div>
          </div>
          <OsmAddressAutocomplete
            value={consumerAddress}
            onChange={(val) => onChangeField('consumerAddress', val)}
            onPlaceSelected={(place) => {
              onChangeField('consumerAddress', place.address);
              onChangeField('coords', { lat: place.lat, lng: place.lng });
            }}
          />
          <WizardLeafletPicker
            coords={coords}
            onCoordsChange={(next) => onChangeField('coords', next)}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={onNext}
        className="nb-btn w-full h-12 bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
      >
        <span>Rank Top 5 Local Verified Providers</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </motion.div>
  );
};
