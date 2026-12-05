'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';
import QRCode from 'qrcode';
import { Link } from '../src/routing';
import { ArrowRight } from 'lucide-react';

export function HeroQrCard() {
  const locale = useLocale();
  const isHi = locale === 'hi';
  const [svgMarkup, setSvgMarkup] = React.useState<string>('');
  const [targetUrl, setTargetUrl] = React.useState<string>('');

  React.useEffect(() => {
    const publicBase =
      process.env.NEXT_PUBLIC_PUBLIC_ORIGIN ||
      (typeof window !== 'undefined' ? window.location.origin : 'https://raktsetu-six.vercel.app');
    const url = `${publicBase.replace(/\/$/, '')}/${locale}/sos`;
    setTargetUrl(url);

    QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      width: 148,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => setSvgMarkup(svg))
      .catch(() => undefined);
  }, [locale]);

  return (
    <div className="hidden lg:flex flex-col items-center rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-white p-4 shadow-xl w-52 shrink-0 text-center space-y-2.5">
      <div
        className="w-[148px] h-[148px] rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center overflow-hidden"
        aria-label={targetUrl ? `QR code for ${targetUrl}` : 'Scan QR to request blood'}
      >
        {svgMarkup ? (
          <div
            className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div className="text-[11px] text-slate-400">Loading QR...</div>
        )}
      </div>

      <span className="text-xs font-bold tracking-wide text-white">
        {isHi ? 'फ़ोन से स्कैन करें' : 'Scan to Request'}
      </span>

      <Link
        href="/sos"
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-100 hover:text-white transition-colors"
      >
        <span>{isHi ? 'यहीं खोलें' : 'Open here'}</span>
        <ArrowRight className="h-3 w-3" />
      </Link>
    </div>
  );
}
