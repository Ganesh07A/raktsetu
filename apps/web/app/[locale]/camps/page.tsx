'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';
import type { BloodCamp } from '@repo/shared';
import { INDIA_STATES_DATA, getDistrictsForState } from '@repo/shared';
import { Button } from '@repo/ui/button';
import { Card, CardContent } from '@repo/ui/card';
import { Input } from '@repo/ui/input';
import { Badge } from '@repo/ui/badge';
import { MapView, type MapMarkerItem } from '../../../components/map-view';
import {
  MapPin,
  Calendar,
  Clock,
  Navigation,
  Bell,
  Plus,
  Building2,
  CheckCircle2,
  LocateFixed,
  X,
} from 'lucide-react';

const ORGANIZER_LABELS: Record<BloodCamp['organizerType'], { en: string; hi: string; badge: string }> = {
  govt: { en: 'Govt / SBTC', hi: 'सरकारी / SBTC', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  red_cross: { en: 'Red Cross', hi: 'रेड क्रॉस', badge: 'bg-red-50 text-red-700 border-red-200' },
  ngo: { en: 'NGO / Club', hi: 'एनजीओ / क्लब', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  college: { en: 'College / NSS', hi: 'कॉलेज / NSS', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  corporate: { en: 'Hospital / Corp', hi: 'अस्पताल / कॉर्पोरेट', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
};

export default function CampsPage() {
  const locale = useLocale();
  const isHi = locale === 'hi';

  const [camps, setCamps] = React.useState<BloodCamp[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [userCoords, setUserCoords] = React.useState<[number, number] | null>(null);
  const [radiusKm, setRadiusKm] = React.useState<number | null>(null);
  const [selectedState, setSelectedState] = React.useState('');
  const [selectedDistrict, setSelectedDistrict] = React.useState('');
  const [organizerType, setOrganizerType] = React.useState('');
  const [remindedIds, setRemindedIds] = React.useState<Record<string, string>>({});
  const [showCreateModal, setShowCreateModal] = React.useState(false);

  // Form state for registering a new blood camp
  const [formName, setFormName] = React.useState('');
  const [formOrganizer, setFormOrganizer] = React.useState('');
  const [formType, setFormType] = React.useState<BloodCamp['organizerType']>('ngo');
  const [formDate, setFormDate] = React.useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [formStart, setFormStart] = React.useState('09:00 AM');
  const [formEnd, setFormEnd] = React.useState('04:00 PM');
  const [formAddress, setFormAddress] = React.useState('');
  const [formCity, setFormCity] = React.useState('');
  const [formState, setFormState] = React.useState('Maharashtra');
  const [formDistrict, setFormDistrict] = React.useState('Pune');
  const [formBank, setFormBank] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const districts = React.useMemo(
    () => (selectedState ? getDistrictsForState(selectedState) : []),
    [selectedState]
  );

  const formDistricts = React.useMemo(
    () => (formState ? getDistrictsForState(formState) : []),
    [formState]
  );

  const fetchCamps = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (userCoords) {
        params.set('lat', String(userCoords[0]));
        params.set('lng', String(userCoords[1]));
        if (radiusKm) params.set('radiusKm', String(radiusKm));
      }
      if (selectedState) params.set('state', selectedState);
      if (selectedDistrict) params.set('district', selectedDistrict);
      if (organizerType) params.set('organizerType', organizerType);

      const res = await fetch(`/api/v1/camps?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCamps(Array.isArray(data.camps) ? data.camps : []);
      }
    } finally {
      setLoading(false);
    }
  }, [userCoords, radiusKm, selectedState, selectedDistrict, organizerType]);

  React.useEffect(() => {
    fetchCamps();
  }, [fetchCamps]);

  const detectLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords([pos.coords.latitude, pos.coords.longitude]);
        setRadiusKm((prev) => prev ?? 50);
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleRemind = async (campId: string) => {
    const donorId =
      typeof window !== 'undefined' ? localStorage.getItem('raktkhoj_donor_id') || undefined : undefined;
    const fcmToken =
      typeof window !== 'undefined' ? localStorage.getItem('raktkhoj_fcm_token') || undefined : undefined;

    try {
      const res = await fetch(`/api/v1/camps/${encodeURIComponent(campId)}/remind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donorId,
          fcmToken,
          language: isHi ? 'hi' : 'en',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const ch = data.channels || {};
        const label =
          ch.telegram === 'sent' && ch.fcm !== 'not_registered'
            ? isHi
              ? 'FCM + टेलीग्राम पर अनुस्मारक भेजा गया'
              : 'Reminder sent via FCM & Telegram'
            : ch.telegram === 'sent'
              ? isHi
                ? 'टेलीग्राम पर अनुस्मारक भेजा गया'
                : 'Reminder sent via Telegram'
              : ch.fcm !== 'not_registered'
                ? isHi
                  ? 'FCM पुश अनुस्मारक भेजा गया'
                  : 'Reminder sent via FCM Push'
                : isHi
                  ? 'अनुस्मारक सहेजा गया (FCM/टेलीग्राम चालू करें)'
                  : 'Saved! Enable FCM Push or Telegram in Dashboard for alerts';
        setRemindedIds((prev) => ({ ...prev, [campId]: label }));
      }
    } catch {
      // Ignore transient network error
    }
  };

  const handleCreateCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const lat = userCoords ? userCoords[0] : 18.5204;
      const lng = userCoords ? userCoords[1] : 73.8567;
      const res = await fetch('/api/v1/camps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName,
          organizerName: formOrganizer,
          organizerType: formType,
          campDate: formDate,
          startTime: formStart,
          endTime: formEnd,
          address: formAddress,
          city: formCity || formDistrict,
          district: formDistrict,
          state: formState,
          latitude: lat,
          longitude: lng,
          partnerBloodBank: formBank || null,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setSubmitError(errData.error || 'Could not register camp');
        return;
      }
      setShowCreateModal(false);
      setFormName('');
      setFormOrganizer('');
      setFormAddress('');
      setFormCity('');
      setFormBank('');
      await fetchCamps();
    } finally {
      setSubmitting(false);
    }
  };

  const mapCenter: [number, number] = userCoords
    ? userCoords
    : camps[0]
      ? [camps[0].latitude, camps[0].longitude]
      : [21.1458, 79.0882];

  const mapMarkers: MapMarkerItem[] = camps.map((camp) => ({
    id: camp.id,
    name: camp.name,
    latitude: camp.latitude,
    longitude: camp.longitude,
    type: 'camp',
    address: `${camp.address} (${camp.campDate} • ${camp.startTime}–${camp.endTime})`,
    phone: camp.contactPhone,
    distanceKm: camp.distanceKm ?? undefined,
    isVerified: camp.isVerified,
  }));

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {isHi ? 'रक्तदान शिविर खोजें' : 'Upcoming Blood Donation Camps'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isHi
              ? 'अपने आस-पास सरकारी, रेड क्रॉस, एनजीओ और कॉलेज रक्तदान शिविर देखें और अनुस्मारक सेट करें।'
              : 'Discover verified Govt, Red Cross, NGO & College blood drives near you and set FCM / Telegram reminders.'}
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="bg-rose-600 hover:bg-rose-700 text-white font-semibold gap-1.5 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{isHi ? 'शिविर पंजीकृत करें' : 'Register a Blood Camp'}</span>
        </Button>
      </div>

      {/* Filters Bar */}
      <Card className="border border-slate-200 bg-white">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={detectLocation}
            className="gap-1.5 text-xs font-semibold border-rose-200 text-rose-700 hover:bg-rose-50"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {userCoords
              ? isHi
                ? 'जीपीएस सक्रिय'
                : 'GPS Active'
              : isHi
                ? 'मेरा स्थान उपयोग करें'
                : 'Use My GPS'}
          </Button>

          {userCoords && (
            <div className="flex items-center gap-1">
              {[10, 25, 50, null].map((r) => (
                <button
                  key={String(r)}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    radiusKm === r
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {r ? `${r} km` : isHi ? 'सभी' : 'All'}
                </button>
              ))}
            </div>
          )}

          <select
            value={selectedState}
            onChange={(e) => {
              setSelectedState(e.target.value);
              setSelectedDistrict('');
            }}
            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
          >
            <option value="">{isHi ? 'सभी राज्य' : 'All States'}</option>
            {Object.keys(INDIA_STATES_DATA).map((stateName) => (
              <option key={stateName} value={stateName}>
                {stateName}
              </option>
            ))}
          </select>

          {selectedState && (
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">{isHi ? 'सभी जिले' : 'All Districts'}</option>
              {districts.map((distName) => (
                <option key={distName} value={distName}>
                  {distName}
                </option>
              ))}
            </select>
          )}

          <select
            value={organizerType}
            onChange={(e) => setOrganizerType(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
          >
            <option value="">{isHi ? 'सभी आयोजक' : 'All Organizers'}</option>
            {Object.entries(ORGANIZER_LABELS).map(([key, val]) => (
              <option key={key} value={key}>
                {isHi ? val.hi : val.en}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {/* Main Split View: Map + Camp Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <MapView
            center={mapCenter}
            zoom={userCoords ? 11 : 5}
            radiusKm={userCoords && radiusKm ? radiusKm : undefined}
            userLocation={userCoords}
            markers={mapMarkers}
            height="460px"
          />
        </div>

        <div className="lg:col-span-7 space-y-4">
          {loading ? (
            <div className="text-sm text-slate-500 py-8 text-center">
              {isHi ? 'शिविर लोड हो रहे हैं...' : 'Loading blood donation camps...'}
            </div>
          ) : camps.length === 0 ? (
            <Card className="border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                {isHi
                  ? 'चयनित फ़िल्टर के लिए कोई शिविर नहीं मिला।'
                  : 'No blood donation camps found for the selected filters.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedState('');
                  setSelectedDistrict('');
                  setOrganizerType('');
                  setRadiusKm(null);
                }}
              >
                {isHi ? 'फ़िल्टर साफ़ करें' : 'Clear Filters'}
              </Button>
            </Card>
          ) : (
            camps.map((camp) => {
              const orgMeta = ORGANIZER_LABELS[camp.organizerType] || ORGANIZER_LABELS.ngo;
              const reminderMsg = remindedIds[camp.id];

              return (
                <Card
                  key={camp.id}
                  className="border border-slate-200 bg-white hover:border-rose-300 transition-colors shadow-xs"
                >
                  <CardContent className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold ${orgMeta.badge}`}
                          >
                            {isHi ? orgMeta.hi : orgMeta.en}
                          </Badge>
                          {camp.occasion && (
                            <span className="text-[11px] font-medium text-slate-500">
                              {camp.occasion}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900">
                          {camp.name}
                        </h3>
                        <p className="text-xs font-medium text-slate-600">
                          {isHi ? 'आयोजक:' : 'Organized by:'} {camp.organizerName}
                        </p>
                      </div>

                      {camp.distanceKm !== null && camp.distanceKm !== undefined && (
                        <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full shrink-0">
                          {camp.distanceKm.toFixed(1)} km
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>
                          {camp.address}, {camp.city}, {camp.state}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
                          <span>{camp.campDate}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-slate-500 shrink-0" />
                          <span>
                            {camp.startTime} – {camp.endTime}
                          </span>
                        </div>
                      </div>
                    </div>

                    {camp.partnerBloodBank && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-1">
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          {isHi ? 'संबद्ध ब्लड बैंक:' : 'Partner Blood Bank:'}{' '}
                          <strong className="text-slate-700">{camp.partnerBloodBank}</strong>
                        </span>
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap items-center gap-2.5 border-t border-slate-100">
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${camp.latitude},${camp.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
                      >
                        <Navigation className="h-3.5 w-3.5 text-rose-600" />
                        <span>{isHi ? 'दिशा-निर्देश' : 'Get Directions'}</span>
                      </a>

                      <Button
                        type="button"
                        size="sm"
                        variant={reminderMsg ? 'outline' : 'default'}
                        onClick={() => handleRemind(camp.id)}
                        className={
                          reminderMsg
                            ? 'text-xs font-semibold border-emerald-200 text-emerald-700 bg-emerald-50 gap-1.5'
                            : 'text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white gap-1.5'
                        }
                      >
                        {reminderMsg ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{reminderMsg}</span>
                          </>
                        ) : (
                          <>
                            <Bell className="h-3.5 w-3.5" />
                            <span>{isHi ? 'अनुस्मारक भेजें' : 'Remind Me (FCM / Telegram)'}</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Register a Blood Camp Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {isHi ? 'नया रक्तदान शिविर जोड़ें' : 'Register a Blood Donation Camp'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCamp} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  {isHi ? 'शिविर का नाम' : 'Camp Name'}
                </label>
                <Input
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., NSS Annual Blood Donation Drive"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'आयोजक का नाम' : 'Organizer Name'}
                  </label>
                  <Input
                    required
                    value={formOrganizer}
                    onChange={(e) => setFormOrganizer(e.target.value)}
                    placeholder="e.g., Red Cross Society"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'आयोजक प्रकार' : 'Organizer Type'}
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as BloodCamp['organizerType'])}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                  >
                    {Object.entries(ORGANIZER_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {isHi ? v.hi : v.en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'दिनांक' : 'Date'}
                  </label>
                  <Input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'प्रारंभ' : 'Start'}
                  </label>
                  <Input
                    required
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'समाप्ति' : 'End'}
                  </label>
                  <Input
                    required
                    value={formEnd}
                    onChange={(e) => setFormEnd(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  {isHi ? 'स्थान / पता' : 'Venue Address'}
                </label>
                <Input
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Hall / Ground / Hospital name"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'राज्य' : 'State'}
                  </label>
                  <select
                    value={formState}
                    onChange={(e) => {
                      setFormState(e.target.value);
                      const d = getDistrictsForState(e.target.value)[0] || '';
                      setFormDistrict(d);
                    }}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
                  >
                    {Object.keys(INDIA_STATES_DATA).map((stateName) => (
                      <option key={stateName} value={stateName}>
                        {stateName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'जिला' : 'District'}
                  </label>
                  <select
                    value={formDistrict}
                    onChange={(e) => setFormDistrict(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
                  >
                    {formDistricts.map((distName) => (
                      <option key={distName} value={distName}>
                        {distName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isHi ? 'शहर' : 'City'}
                  </label>
                  <Input
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value)}
                    placeholder="City"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  {isHi ? 'संबद्ध ब्लड बैंक (वैकल्पिक)' : 'Partner Blood Bank (Optional)'}
                </label>
                <Input
                  value={formBank}
                  onChange={(e) => setFormBank(e.target.value)}
                  placeholder="e.g., AIIMS Blood Centre"
                />
              </div>

              {submitError && <p className="text-xs font-semibold text-rose-600">{submitError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateModal(false)}
                >
                  {isHi ? 'रद्द करें' : 'Cancel'}
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-rose-600 hover:bg-rose-700 text-white"
                >
                  {submitting
                    ? isHi
                      ? 'सहेजा जा रहा है...'
                      : 'Submitting...'
                    : isHi
                      ? 'शिविर प्रकाशित करें'
                      : 'Publish Camp'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
