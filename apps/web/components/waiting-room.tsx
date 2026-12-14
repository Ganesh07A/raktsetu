'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useRouter } from '../src/routing';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@repo/ui/card';
import { Badge } from '@repo/ui/badge';
import { Button } from '@repo/ui/button';
import Link from 'next/link';
import {
  Clock,
  CheckCircle2,
  PhoneCall,
  AlertCircle,
  HeartHandshake,
  XCircle,
  Loader2,
  Building2,
  PlusCircle,
  ShieldCheck,
  MapPin,
} from 'lucide-react';
import type { BloodRequest, AcceptedDonorContact, DonorNotificationSummary } from '@repo/shared';

const API_BASE = typeof window !== 'undefined' ? '' : (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3002');

type WaitingRoomNotification = Pick<DonorNotificationSummary, 'id' | 'status' | 'sentAt' | 'respondedAt'>;

export interface WaitingRoomProps {
  requestId: string;
  requestCloseToken?: string | null;
  initialData?: {
    request: BloodRequest;
    notifications: WaitingRoomNotification[];
    acceptedDonors: AcceptedDonorContact[];
  };
}

export function WaitingRoom({ requestId, requestCloseToken, requestViewToken, initialData }: WaitingRoomProps & { requestViewToken?: string | null }) {
  const locale = useLocale();
  const isHi = locale === 'hi';
  const router = useRouter();
  const searchParams = useSearchParams();
  const isCertificateVerification = searchParams?.get('verify') === 'certificate';

  const [request, setRequest] = React.useState<BloodRequest | null>(initialData?.request || null);
  const [notifications, setNotifications] = React.useState<WaitingRoomNotification[]>(initialData?.notifications || []);
  const [acceptedDonors, setAcceptedDonors] = React.useState<AcceptedDonorContact[]>(initialData?.acceptedDonors || []);
  const [loading, setLoading] = React.useState(!initialData);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [closing, setClosing] = React.useState(false);
  const [closeError, setCloseError] = React.useState<string | null>(null);
  const [isNotFound, setIsNotFound] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let interval: ReturnType<typeof setInterval> | undefined;

    const poll = async () => {
      try {
        const token =
          requestViewToken ||
          (typeof window !== 'undefined'
            ? sessionStorage.getItem(`raktkhoj_view_token_${requestId}`)
            : null);
        const reqHeaders: Record<string, string> = {};
        if (token) reqHeaders['Authorization'] = `Bearer ${token}`;
        const response = await fetch(`${API_BASE}/api/v1/requests/${encodeURIComponent(requestId)}`, {
          headers: reqHeaders,
          cache: 'no-store',
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 404) {
            if (interval) clearInterval(interval);
            if (!active) return;
            setIsNotFound(true);
            setLoading(false);
            setLoadError(data.error || (isHi ? 'यह आपातकालीन अनुरोध नहीं मिला।' : 'Emergency blood request not found.'));
            return;
          }
          throw new Error(data.error || 'Unable to load request status.');
        }

        if (!active) return;
        setRequest(data.request || null);
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setAcceptedDonors(Array.isArray(data.acceptedDonors) ? data.acceptedDonors : []);
        setLoadError(null);
        setLoading(false);

        const status = data.request?.status;
        if (['fulfilled', 'cancelled', 'expired'].includes(status)) {
          if (interval) clearInterval(interval);
        }
      } catch (error) {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to refresh request status.');
        setLoading(false);
      }
    };

    void poll();
    interval = setInterval(() => { void poll(); }, 3000);

    return () => {
      active = false;
      if (interval) clearInterval(interval);
    };
  }, [requestId]);

  const prevDonorsCountRef = React.useRef(initialData?.acceptedDonors?.length || 0);

  React.useEffect(() => {
    if (acceptedDonors.length > prevDonorsCountRef.current) {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(587.33, ctx.currentTime);
          osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
          osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.3);
          gain.gain.setValueAtTime(0.4, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.8);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.8);
        }
      } catch (e) {
        console.warn('Audio playback error:', e);
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([200, 100, 200, 100, 400]);
      }
    }
    prevDonorsCountRef.current = acceptedDonors.length;
  }, [acceptedDonors.length]);

  const isRequestFulfilled = request?.status === 'fulfilled';
  const hasAcceptedDonors = acceptedDonors.length > 0;
  const isFulfilled = isRequestFulfilled || hasAcceptedDonors;
  const isCertificateVerified =
    isCertificateVerification && request?.status === 'fulfilled' && acceptedDonors.length === 0;
  const hasBankStock = request?.status === 'bank_found';
  const isCancelled = request?.status === 'cancelled';
  const isExpired = request?.status === 'expired';
  const isClosed = isCancelled || isExpired;
  const showMatchedBankCard = Boolean(request?.matchedBankName) && !isClosed && !isCertificateVerified;
  const pushSent = notifications.some((item) =>
    ['sent', 'delivered', 'read', 'accepted'].includes(item.status)
  );
  const allFailed = notifications.length > 0 && notifications.every((item) => item.status === 'failed');

  const effectiveCloseToken =
    requestCloseToken ||
    (typeof window !== 'undefined'
      ? sessionStorage.getItem(`raktkhoj_close_token_${requestId}`)
      : null);

  const handleCloseSearch = async () => {
    if (!effectiveCloseToken || closing || isClosed) return;
    setClosing(true);
    setCloseError(null);
    try {
      const response = isRequestFulfilled
        ? await fetch(`${API_BASE}/api/v1/requests/${encodeURIComponent(requestId)}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'cancelled',
              requestCloseToken: effectiveCloseToken,
            }),
          })
        : await fetch(`${API_BASE}/api/v1/requests/${encodeURIComponent(requestId)}/close`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestCloseToken: effectiveCloseToken }),
          });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to close this search.');
      setRequest((current) => current ? { ...current, status: 'cancelled', fulfillmentSource: null } : current);
      router.push('/');
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : 'Unable to close this search.');
    } finally {
      setClosing(false);
    }
  };

  const handleMarkFulfilled = async () => {
    if (!effectiveCloseToken || closing || isRequestFulfilled || isClosed) return;
    setClosing(true);
    setCloseError(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/requests/${encodeURIComponent(requestId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'fulfilled',
          fulfillmentSource: hasAcceptedDonors ? 'donor' : 'blood_bank',
          requestCloseToken: effectiveCloseToken,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to mark request as fulfilled.');
      setRequest((current) =>
        current
          ? { ...current, status: 'fulfilled', fulfillmentSource: hasAcceptedDonors ? 'donor' : 'blood_bank' }
          : current
      );
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : 'Unable to mark request as fulfilled.');
    } finally {
      setClosing(false);
    }
  };

  if (loading && !request) {
    return (
      <div className="mx-auto max-w-3xl p-6 text-center">
        <Loader2 className="mx-auto h-9 w-9 animate-spin text-red-600" />
        <p className="mt-3 text-sm font-semibold text-slate-700">
          {isHi ? 'लाइव अनुरोध स्थिति लोड हो रही है…' : 'Loading live request status…'}
        </p>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
        <div className="rounded-2xl border border-red-200 bg-red-50/80 p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 mb-3">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            {isHi ? 'अनुरोध नहीं मिला या समाप्त हो चुका है' : 'Emergency Request Not Found'}
          </h2>
          <p role="alert" className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
            {loadError ||
              (isHi
                ? 'यह आपातकालीन रक्त अनुरोध मौजूद नहीं है, समाप्त हो चुका है या गलत आईडी दर्ज की गई है।'
                : 'This blood request does not exist, has expired, or the ID was entered incorrectly.')}
          </p>
          <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href={`/${locale}/request`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-700 shadow-sm transition w-full sm:w-auto"
            >
              <PlusCircle className="h-4 w-4" />
              <span>{isHi ? 'नया आपातकालीन अनुरोध बनाएं' : 'Create New Emergency Request'}</span>
            </Link>
          </div>
        </div>

        {/* National Emergency Helplines (H-07) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-3">
            {isHi ? 'तत्काल राष्ट्रीय आपातकालीन हेल्पलाइन' : 'Immediate National Emergency Helplines'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href="tel:108"
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 transition group"
            >
              <div>
                <div className="text-xs text-slate-500 font-medium">{isHi ? 'एम्बुलेंस और आपातकालीन चिकित्सा' : 'Ambulance & Emergency Medical'}</div>
                <div className="text-base font-extrabold text-slate-900 group-hover:text-rose-600">108</div>
              </div>
              <PhoneCall className="h-4 w-4 text-slate-400 group-hover:text-rose-600" />
            </a>

            <a
              href="tel:104"
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 transition group"
            >
              <div>
                <div className="text-xs text-slate-500 font-medium">{isHi ? 'राष्ट्रीय रक्त हेल्पलाइन / स्वास्थ्य सूचना' : 'National Blood Bank Helpline'}</div>
                <div className="text-base font-extrabold text-slate-900 group-hover:text-rose-600">104</div>
              </div>
              <PhoneCall className="h-4 w-4 text-slate-400 group-hover:text-rose-600" />
            </a>

            <a
              href="tel:1910"
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 transition group"
            >
              <div>
                <div className="text-xs text-slate-500 font-medium">{isHi ? 'नाको रक्त संचरण सेवा' : 'NACO Blood Transfusion Helpline'}</div>
                <div className="text-base font-extrabold text-slate-900 group-hover:text-rose-600">1910</div>
              </div>
              <PhoneCall className="h-4 w-4 text-slate-400 group-hover:text-rose-600" />
            </a>

            <a
              href="tel:112"
              className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 transition group"
            >
              <div>
                <div className="text-xs text-slate-500 font-medium">{isHi ? 'अखिल भारतीय आपातकालीन नंबर' : 'All-India Unified Emergency'}</div>
                <div className="text-base font-extrabold text-slate-900 group-hover:text-rose-600">112</div>
              </div>
              <PhoneCall className="h-4 w-4 text-slate-400 group-hover:text-rose-600" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      {acceptedDonors.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-slate-200 border-l-4 border-l-emerald-500 bg-white p-5 shadow-xs animate-in fade-in duration-300">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <HeartHandshake className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {isHi ? 'रक्तदाता ने अनुरोध स्वीकार किया' : 'Donor Response Received'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isHi ? 'संपर्क विवरण नीचे उपलब्ध हैं' : 'Contact details unlocked below'}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
              {acceptedDonors.length} {isHi ? 'उपलब्ध' : 'accepted'}
            </Badge>
          </div>
          {acceptedDonors.map((donor) => {
            const cleanPhone = donor.phone.replace(/[^0-9]/g, '');
            return (
              <div
                key={donor.donorId}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm sm:text-base font-bold text-slate-900">{donor.name}</p>
                    <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700 font-bold text-xs">
                      {donor.bloodGroup}
                    </Badge>
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      {donor.distanceKm !== null && donor.distanceKm !== undefined
                        ? `${donor.distanceKm.toFixed(1)} km away from patient`
                        : (isHi ? 'दूरी उपलब्ध नहीं' : 'Distance unavailable')}
                    </span>
                  </p>
                  <p className="text-sm font-semibold text-slate-800 font-mono tracking-wide">{donor.phone}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`tel:${donor.phone}`}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition"
                  >
                    <PhoneCall className="h-4 w-4" />
                    {isHi ? 'कॉल करें' : 'Call Donor'}
                  </a>
                  {cleanPhone && (
                    <a
                      href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                        isHi
                          ? 'नमस्ते, RaktSetu पर रक्त दान अनुरोध स्वीकार करने के लिए धन्यवाद।'
                          : 'Hello, thank you for accepting our blood donation request on RaktSetu.'
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
      {/* Matched Blood Bank Card (Primary or Fallback) */}
      {showMatchedBankCard && request.matchedBankName && (
        <section className="space-y-3 rounded-2xl border border-slate-200 border-l-4 border-l-sky-600 bg-white p-5 shadow-xs animate-in fade-in duration-300">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {hasBankStock
                    ? (isHi ? 'निकटतम ब्लड बैंक में स्टॉक उपलब्ध' : 'Blood Bank Stock Available')
                    : request.status === 'donors_notified'
                      ? (isHi ? 'वैकल्पिक ब्लड बैंक (रक्तदाताओं को अलर्ट जारी)' : 'Matched Blood Bank Fallback')
                      : (isHi ? 'संदर्भित ब्लड बैंक' : 'Matched Blood Bank')}
                </h2>
                {request.status === 'donors_notified' && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isHi
                      ? 'पास के रक्तदाताओं को अलर्ट भेजे गए हैं। इस बीच आप इस ब्लड बैंक से भी संपर्क कर सकते हैं।'
                      : 'Donor alerts are active. You can also contact this blood bank directly.'}
                  </p>
                )}
              </div>
            </div>
            <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700 text-[11px] font-semibold shrink-0">
              {request.matchedBankVerificationStatus === 'source_reported'
                ? (isHi ? 'eRaktKosh रिपोर्टेड' : 'eRaktKosh Reported')
                : (request.matchedBankVerificationStatus || 'Verified')}
            </Badge>
          </div>
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-sm sm:text-base font-bold text-slate-900">{request.matchedBankName}</p>
              {request.matchedBankAddress && (
                <p className="flex items-start gap-1.5 text-xs text-slate-600 font-medium">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{request.matchedBankAddress}</span>
                </p>
              )}
              {request.matchedBankDistanceKm !== null && request.matchedBankDistanceKm !== undefined && (
                <p className="text-xs text-slate-500 font-medium pl-5">
                  {request.matchedBankDistanceKm.toFixed(1)} km away from hospital
                </p>
              )}
              {request.matchedBankPhone && (
                <p className="text-sm font-semibold text-slate-800 font-mono tracking-wide pl-5">
                  {request.matchedBankPhone}
                </p>
              )}
            </div>
            {request.matchedBankPhone && (
              <a
                href={`tel:${request.matchedBankPhone}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition shrink-0"
              >
                <PhoneCall className="h-4 w-4" />
                {isHi ? 'कॉल करें' : 'Call Blood Bank'}
              </a>
            )}
          </div>
        </section>
      )}

      {isCertificateVerified ? (
        <Card className="border-2 border-emerald-500 bg-emerald-50/70 shadow-md">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <Badge variant="success" className="gap-1 font-bold">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{isHi ? 'सत्यापित प्रमाणपत्र' : 'Verified Certificate'}</span>
              </Badge>
              <span className="text-[11px] text-slate-500 font-mono">#{requestId}</span>
            </div>
            <CardTitle className="pt-2 text-xl text-emerald-950">
              {isHi ? 'प्रमाणपत्र सत्यापित — रक्तदान अनुरोध पूर्ण' : 'Certificate Verified — Donation Request Fulfilled'}
            </CardTitle>
            <CardDescription className="text-emerald-900/80">
              {isHi
                ? 'यह रक्तसेतु प्रशंसा प्रमाणपत्र एक पूर्ण हो चुके आपातकालीन रक्त अनुरोध से जुड़ा है।'
                : 'This RaktSetu Certificate of Appreciation corresponds to a fulfilled emergency blood request.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-white p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'आवश्यक रक्त समूह' : 'Blood Group'}
                </p>
                <p className="mt-0.5 text-base font-black text-red-700">{request.bloodGroupNeeded}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'यूनिट' : 'Units'}
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {request.unitsNeeded} {isHi ? 'यूनिट' : 'unit(s)'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'अस्पताल' : 'Hospital'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">{request.hospitalName}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'स्थिति व दिनांक' : 'Status & Date'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-emerald-800">
                  {isHi ? 'पूर्ण' : 'Fulfilled'}
                  {(() => {
                    const d = request.createdAt ? new Date(request.createdAt) : null;
                    if (!d || Number.isNaN(d.getTime())) return '';
                    return ` • ${d.toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}`;
                  })()}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <p>
                {isHi
                  ? 'गोपनीयता सुरक्षा के लिए रोगी और रक्तदाता का व्यक्तिगत संपर्क विवरण सार्वजनिक सत्यापन में प्रदर्शित नहीं किया जाता।'
                  : 'For privacy protection, personal patient and donor contact details are omitted from public certificate verification.'}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className={isFulfilled ? 'border-slate-200 bg-white' : isClosed ? 'border-slate-200 bg-slate-50' : 'border-red-200'}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <Badge variant={isFulfilled || hasBankStock ? 'success' : isClosed ? 'secondary' : 'outline'}>
                {hasBankStock
                  ? (isHi ? 'ब्लड बैंक स्टॉक उपलब्ध' : 'Blood bank stock found')
                  : isRequestFulfilled
                    ? (isHi ? 'अनुरोध पूर्ण हुआ' : 'Request fulfilled')
                    : hasAcceptedDonors
                      ? (isHi ? 'दाता ने अनुरोध स्वीकार किया' : 'Donor accepted')
                      : isCancelled
                        ? (isHi ? 'अनुरोध रद्द' : 'Search cancelled')
                        : isExpired
                          ? (isHi ? 'अनुरोध समाप्त' : 'Request expired')
                          : (isHi ? 'प्रतिक्रिया की प्रतीक्षा' : 'Waiting for responses')}
              </Badge>
              <span className="text-[11px] text-slate-500 font-mono">#{requestId}</span>
            </div>
            <CardTitle className="pt-2 text-xl">{request.patientName} · {request.bloodGroupNeeded}</CardTitle>
            <CardDescription>
              {request.hospitalName} · {request.unitsNeeded} {isHi ? 'यूनिट' : 'unit(s)'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {hasBankStock ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'चुने गए दायरे में ब्लड बैंक स्टॉक मिला। इसलिए रक्तदाता पुश अलर्ट भेजने की आवश्यकता नहीं पड़ी।' : 'Blood bank stock was found for this request, so no donor push alerts were needed.'}</p>
              </div>
            ) : isFulfilled ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'एक या अधिक रक्तदाताओं ने अनुरोध स्वीकार किया है। नीचे उनके संपर्क विवरण उपलब्ध हैं।' : 'One or more registered donors accepted this request. Their contact details are shown below.'}</p>
              </div>
            ) : isCancelled ? (
              <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'यह खोज बंद कर दी गई है। अब इस अनुरोध के लिए नए अलर्ट नहीं भेजे जाएंगे।' : 'This search was cancelled by the requester. No further alerts will be sent for this request.'}</p>
              </div>
            ) : isExpired ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'इस अनुरोध की समय-सीमा समाप्त हो चुकी है। कृपया नया आपातकालीन अनुरोध बनाएं।' : 'This emergency request has expired. Please create a new request or call emergency helplines.'}</p>
              </div>
            ) : pushSent ? (
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'आपके क्षेत्र के योग्य और सूचना-सक्षम रक्तदाताओं को अलर्ट भेजे गए हैं। हम उनके उत्तर की प्रतीक्षा कर रहे हैं।' : 'Push notifications have been sent to eligible nearby donors who enabled alerts. We are waiting for their responses.'}</p>
              </div>
            ) : allFailed ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'अलर्ट डिलीवर नहीं हो सके। कृपया बाद में पुनः प्रयास करें या अस्पताल से संपर्क करें।' : 'The push alerts could not be delivered. Please try again later or contact the blood bank directly.'}</p>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{isHi ? 'इस क्षेत्र में सक्रिय सूचना-सदस्यता वाले संगत रक्तदाता नहीं मिले।' : 'No compatible nearby donors with an active push subscription were found for this request.'}</p>
              </div>
            )}
            {loadError && <p role="alert" className="text-xs text-red-700">{loadError}</p>}
          </CardContent>
        </Card>
      )}

      {!isClosed && effectiveCloseToken && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col sm:flex-row gap-2.5">
            {hasAcceptedDonors && !isRequestFulfilled && (
              <Button
                type="button"
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                disabled={closing}
                onClick={handleMarkFulfilled}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {closing
                    ? (isHi ? 'अपडेट हो रहा है…' : 'Updating…')
                    : (isHi ? 'दाता मिल गया — पूर्ण चिह्नित करें' : 'Donor Found — Mark Fulfilled')}
                </span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="flex-1 border-slate-300 text-slate-700 hover:bg-slate-50"
              disabled={closing}
              onClick={handleCloseSearch}
            >
              <XCircle className="h-4 w-4" />
              <span>
                {closing
                  ? (isHi ? 'खोज बंद हो रही है…' : 'Closing search…')
                  : (isHi ? 'खोज बंद / रद्द करें' : 'Close / Cancel Search')}
              </span>
            </Button>
          </div>
          {closeError && <p role="alert" className="text-xs text-red-700">{closeError}</p>}
        </div>
      )}
    </div>
  );
}
