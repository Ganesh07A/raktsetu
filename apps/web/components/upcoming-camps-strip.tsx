'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';
import { Link } from '../src/routing';
import type { BloodCamp } from '@repo/shared';
import { MapPin, Calendar, ArrowRight } from 'lucide-react';

const FALLBACK_IMAGES = [
  '/images/camps/camp-delhi.jpg',
  '/images/camps/camp-hospital.jpg',
  '/images/camps/camp-campus.jpg',
];

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function UpcomingCampsStrip() {
  const locale = useLocale();
  const isHi = locale === 'hi';
  const [camps, setCamps] = React.useState<BloodCamp[]>([]);
  const [cityLabel, setCityLabel] = React.useState<string>('India');

  React.useEffect(() => {
    let active = true;

    async function loadCamps(lat?: number, lng?: number) {
      try {
        const qs =
          lat !== undefined && lng !== undefined
            ? `?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
            : '';
        const res = await fetch(`/api/v1/camps${qs}`);
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.camps)) {
          setCamps(data.camps.slice(0, 3));
          if (data.camps[0]?.city) {
            setCityLabel(data.camps[0].city);
          }
        }
      } catch {
        // Keep empty gracefully if API is offline
      }
    }

    loadCamps();

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          loadCamps(pos.coords.latitude, pos.coords.longitude);
        },
        () => undefined,
        { timeout: 3000 }
      );
    }

    return () => {
      active = false;
    };
  }, []);

  if (camps.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isHi ? 'आगामी रक्तदान शिविर' : 'Upcoming blood camps'}
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-0.5 text-xs font-medium text-rose-700">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
            {isHi ? `${cityLabel} के पास` : `Showing near ${cityLabel}`}
          </span>
        </div>

        <Link
          href="/camps"
          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors"
        >
          <span>{isHi ? 'सभी शिविर देखें' : 'View all camps'}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {camps.map((camp, idx) => {
          const imgSrc =
            camp.imageUrl && camp.imageUrl.endsWith('.jpg')
              ? camp.imageUrl
              : FALLBACK_IMAGES[idx % FALLBACK_IMAGES.length];

          return (
            <Link
              key={camp.id}
              href="/camps"
              className="group relative h-52 rounded-xl overflow-hidden shadow-sm border border-slate-200 block bg-slate-900"
            >
              <img
                src={imgSrc}
                alt={camp.name}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
              <div className="relative z-10 h-full p-4 flex flex-col justify-end text-white space-y-1.5">
                <h3 className="font-bold text-sm sm:text-base leading-snug line-clamp-2">
                  {camp.name}
                </h3>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-200">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                  <span className="truncate">{camp.address}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  <span>
                    {formatShortDate(camp.campDate)} &bull; {camp.startTime} – {camp.endTime}
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
