'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';
import QRCode from 'qrcode';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@repo/ui/dialog';
import { Button } from '@repo/ui/button';
import { Download, Loader2, Award, AlertCircle } from 'lucide-react';

export interface CertificateOfAppreciationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  donorName: string;
  donorId: string;
  bloodGroup: string;
  donationDate?: string | null;
  requestId: string;
  hospitalName?: string | null;
}

function formatCertificateDate(value?: string | null): string {
  const trimmed = value?.trim();
  const parsed = trimmed ? new Date(trimmed) : new Date();
  if (Number.isNaN(parsed.getTime())) {
    return 'Verified';
  }
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const MAX_DONOR_NAME_WIDTH = 630;
const MIN_DONOR_NAME_FONT_SIZE = 12;

function computeDonorNameFontSize(name: string): number {
  const len = name.trim().length;
  if (len <= 16) return 60;
  if (len <= 22) return 52;
  if (len <= 28) return 44;
  if (len <= 36) return 36;
  if (len <= 46) return 26;
  if (len <= 60) return 20;
  return 16;
}

function getPublicOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_PUBLIC_ORIGIN;
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/$/, '');
  }
  return 'https://raktsetu-six.vercel.app';
}

export function CertificateOfAppreciationModal({
  open,
  onOpenChange,
  donorName,
  donorId,
  bloodGroup,
  donationDate,
  requestId,
  hospitalName,
}: CertificateOfAppreciationModalProps) {
  const locale = useLocale();
  const isHi = locale === 'hi';
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const donorNameTextRef = React.useRef<SVGTextElement | null>(null);
  const [donorNameEl, setDonorNameEl] = React.useState<SVGTextElement | null>(null);
  const handleDonorNameTextRef = React.useCallback((node: SVGTextElement | null) => {
    donorNameTextRef.current = node;
    setDonorNameEl(node);
  }, []);
  const rawUid = React.useId();
  const uid = React.useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ''), [rawUid]);

  const [qrState, setQrState] = React.useState<{ url: string; dataUrl: string } | null>(null);
  const [donorNameFit, setDonorNameFit] = React.useState<{
    key: string;
    fontSize: number;
    needsTextLength: boolean;
  } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = React.useState(false);
  const [pdfError, setPdfError] = React.useState<string | null>(null);

  const displayDonorName = donorName.trim() || 'Blood Donor';
  const displayBloodGroup = bloodGroup.trim() || 'O+';
  const formattedDate = formatCertificateDate(donationDate);
  const baseDonorNameFontSize = computeDonorNameFontSize(displayDonorName);
  const donorNameFitKey = `${displayDonorName}::${baseDonorNameFontSize}`;
  const activeDonorNameFit =
    donorNameFit && donorNameFit.key === donorNameFitKey ? donorNameFit : null;
  const donorNameFontSize = activeDonorNameFit
    ? activeDonorNameFit.fontSize
    : baseDonorNameFontSize;
  const donorNameNeedsTextLength = activeDonorNameFit
    ? activeDonorNameFit.needsTextLength
    : false;

  React.useLayoutEffect(() => {
    if (!open) return;
    const textEl = donorNameTextRef.current;
    if (!textEl || typeof textEl.getComputedTextLength !== 'function') return;

    const measuredWidth = textEl.getComputedTextLength();
    if (!Number.isFinite(measuredWidth) || measuredWidth <= 0) return;

    if (measuredWidth > MAX_DONOR_NAME_WIDTH) {
      if (donorNameFontSize > MIN_DONOR_NAME_FONT_SIZE) {
        const proportionalSize = Math.floor(
          donorNameFontSize * (MAX_DONOR_NAME_WIDTH / measuredWidth)
        );
        const nextFontSize = Math.max(
          MIN_DONOR_NAME_FONT_SIZE,
          Math.min(donorNameFontSize - 1, proportionalSize)
        );
        setDonorNameFit({
          key: donorNameFitKey,
          fontSize: nextFontSize,
          needsTextLength: false,
        });
      } else if (!donorNameNeedsTextLength) {
        setDonorNameFit({
          key: donorNameFitKey,
          fontSize: MIN_DONOR_NAME_FONT_SIZE,
          needsTextLength: true,
        });
      }
    }
  }, [
    open,
    displayDonorName,
    baseDonorNameFontSize,
    donorNameFitKey,
    donorNameFontSize,
    donorNameNeedsTextLength,
    donorNameEl,
  ]);

  const verificationUrl = React.useMemo(() => {
    const publicOrigin = getPublicOrigin();
    return `${publicOrigin}/${locale}/request/${encodeURIComponent(requestId)}?verify=certificate&donor=${encodeURIComponent(donorId)}`;
  }, [locale, requestId, donorId]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;

    QRCode.toDataURL(verificationUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (active) {
          setQrState({ url: verificationUrl, dataUrl });
        }
      })
      .catch(() => {
        if (active) {
          setQrState(null);
        }
      });

    return () => {
      active = false;
    };
  }, [open, verificationUrl]);

  const qrDataUrl = qrState && qrState.url === verificationUrl ? qrState.dataUrl : '';

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setPdfError(null);
    }
    onOpenChange(nextOpen);
  };

  const handleDownloadPdf = async () => {
    if (!svgRef.current || !qrDataUrl || isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    setPdfError(null);

    let blobUrl: string | null = null;
    try {
      const clonedSvg = svgRef.current.cloneNode(true) as SVGSVGElement;
      clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clonedSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
      clonedSvg.setAttribute('width', '800');
      clonedSvg.setAttribute('height', '1132');

      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(clonedSvg);
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      blobUrl = URL.createObjectURL(blob);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(isHi ? 'प्रमाणपत्र छवि लोड करने में विफल।' : 'Failed to render certificate image.'));
        img.src = blobUrl as string;
      });
      if (typeof img.decode === 'function') {
        await img.decode();
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1240;
      canvas.height = 1754;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(isHi ? 'कैनवास संदर्भ उपलब्ध नहीं है।' : 'Canvas context is unavailable.');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const pngDataUrl = canvas.toDataURL('image/png');
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: [595.28, 841.89],
      });

      doc.addImage(pngDataUrl, 'PNG', 0, 0, 595.28, 841.89, undefined, 'FAST');

      const safeNameSlug =
        displayDonorName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'donor';
      const safeReqSlug = requestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-10) || 'raktkhoj';
      doc.save(`RaktSetu-Certificate-${safeNameSlug}-${safeReqSlug}.pdf`);
    } catch (error) {
      setPdfError(
        error instanceof Error
          ? error.message
          : isHi
            ? 'पीडीएफ बनाने में त्रुटि हुई। कृपया पुनः प्रयास करें।'
            : 'Unable to generate PDF certificate. Please try again.'
      );
    } finally {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
      setIsGeneratingPdf(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] flex flex-col gap-3 p-4 sm:p-6 overflow-hidden">
        <DialogHeader className="shrink-0 pr-6">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900">
            <Award className="h-5 w-5 text-red-600 shrink-0" />
            <span>{isHi ? 'प्रशंसा प्रमाणपत्र' : 'Certificate of Appreciation'}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {hospitalName
              ? isHi
                ? `${hospitalName} • रक्त समूह ${displayBloodGroup} • ${formattedDate}`
                : `${hospitalName} • Blood Group ${displayBloodGroup} • ${formattedDate}`
              : isHi
                ? `रक्त समूह ${displayBloodGroup} • ${formattedDate}`
                : `Blood Group ${displayBloodGroup} • ${formattedDate}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-slate-200 bg-slate-100 p-2 sm:p-4 flex items-start justify-center">
          <div className="w-full max-w-[460px] shadow-xl rounded-md overflow-hidden bg-white">
            <svg
              ref={svgRef}
              viewBox="0 0 800 1132"
              width="100%"
              height="auto"
              role="img"
              aria-label={`Certificate of Appreciation for ${displayDonorName}`}
              style={{ display: 'block', backgroundColor: '#ffffff' }}
            >
              <defs>
                {/* Top-left deep crimson gradients */}
                <linearGradient id={`${uid}-topRibbonDeep`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#69060d" />
                  <stop offset="55%" stopColor="#991b1b" />
                  <stop offset="100%" stopColor="#b91c1c" />
                </linearGradient>
                <linearGradient id={`${uid}-topRibbonBright`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#b91c1c" />
                  <stop offset="50%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#ef4444" />
                </linearGradient>

                {/* Soft blush radial accents */}
                <radialGradient id={`${uid}-blushTopRight`} cx="82%" cy="14%" r="48%">
                  <stop offset="0%" stopColor="#fee2e2" stopOpacity="0.85" />
                  <stop offset="55%" stopColor="#fef2f2" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${uid}-blushLowerLeft`} cx="12%" cy="84%" r="36%">
                  <stop offset="0%" stopColor="#fee2e2" stopOpacity="0.7" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </radialGradient>

                {/* Watermark blood drop */}
                <linearGradient id={`${uid}-watermarkDrop`} x1="25%" y1="10%" x2="80%" y2="95%">
                  <stop offset="0%" stopColor="#fdf2f2" />
                  <stop offset="55%" stopColor="#fce4e4" />
                  <stop offset="100%" stopColor="#f5c6c6" />
                </linearGradient>

                {/* Glossy 3D blood drop gradients */}
                <radialGradient id={`${uid}-glossyDrop`} cx="35%" cy="32%" r="68%">
                  <stop offset="0%" stopColor="#f87171" />
                  <stop offset="35%" stopColor="#dc2626" />
                  <stop offset="78%" stopColor="#991b1b" />
                  <stop offset="100%" stopColor="#69060d" />
                </radialGradient>
                <linearGradient id={`${uid}-badgeCrimson`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#b91c1c" />
                </linearGradient>

                {/* Bottom waves */}
                <linearGradient id={`${uid}-waveBack`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fecaca" />
                  <stop offset="50%" stopColor="#fee2e2" />
                  <stop offset="100%" stopColor="#fecaca" />
                </linearGradient>
                <linearGradient id={`${uid}-waveMid`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#b91c1c" />
                  <stop offset="50%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#ef4444" />
                </linearGradient>
                <linearGradient id={`${uid}-waveFront`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7f1d1d" />
                  <stop offset="45%" stopColor="#991b1b" />
                  <stop offset="100%" stopColor="#b91c1c" />
                </linearGradient>

                {/* Cupped hands gradient */}
                <linearGradient id={`${uid}-handGrad`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fca5a5" />
                  <stop offset="48%" stopColor="#ef4444" />
                  <stop offset="100%" stopColor="#b91c1c" />
                </linearGradient>
                <linearGradient id={`${uid}-handShadow`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#991b1b" />
                </linearGradient>
              </defs>

              {/* Base crisp white canvas */}
              <rect x="0" y="0" width="800" height="1132" fill="#ffffff" />

              {/* Soft blush ambient background glows */}
              <rect x="0" y="0" width="800" height="1132" fill={`url(#${uid}-blushTopRight)`} />
              <rect x="0" y="0" width="800" height="1132" fill={`url(#${uid}-blushLowerLeft)`} />

              {/* Right-side sweeping subtle blush organic curves */}
              <path
                d="M520,0 C600,90 730,115 800,210 L800,0 Z"
                fill="#fef2f2"
                opacity="0.85"
              />
              <path
                d="M655,175 C725,270 765,375 705,495 C675,555 745,620 800,660 L800,190 Z"
                fill="#fee2e2"
                opacity="0.45"
              />
              <path
                d="M0,745 C52,825 25,915 78,995 L0,1040 Z"
                fill="#fee2e2"
                opacity="0.55"
              />

              {/* Top-left layered deep crimson corner ribbon */}
              <path
                d="M0,0 L282,0 C205,48 115,62 65,126 C32,168 18,225 0,275 Z"
                fill={`url(#${uid}-topRibbonBright)`}
              />
              <path
                d="M0,0 L225,0 C152,38 82,58 44,118 C18,158 10,202 0,248 Z"
                fill={`url(#${uid}-topRibbonDeep)`}
              />
              <path
                d="M0,185 C34,115 95,48 212,0 L238,0 C118,54 44,126 0,212 Z"
                fill="#ef4444"
                opacity="0.32"
              />

              {/* Faint left-margin blood drop watermark */}
              <g opacity="0.62" transform="translate(76, 224)">
                <path
                  d="M0,-62 C18,-26 44,4 44,32 C44,58 24,78 0,78 C-24,78 -44,58 -44,32 C-44,4 -18,-26 0,-62 Z"
                  fill={`url(#${uid}-watermarkDrop)`}
                />
                <path
                  d="M-24,26 C-24,44 -14,58 0,62 C-10,55 -16,42 -16,28 C-16,16 -10,4 -4,-8 C-15,5 -24,16 -24,26 Z"
                  fill="#ffffff"
                  opacity="0.7"
                />
              </g>

              {/* Top-Left Brand Lockup */}
              <g>
                {/* Crimson circular badge with subtle blush ring */}
                <circle cx="128" cy="98" r="48" fill="#fee2e2" opacity="0.65" />
                <circle cx="128" cy="98" r="43" fill={`url(#${uid}-badgeCrimson)`} />
                {/* White blood drop inside badge */}
                <path
                  d="M128,70 C138,88 148,99 148,111 C148,122 139,130 128,130 C117,130 108,122 108,111 C108,99 118,88 128,70 Z"
                  fill="#ffffff"
                />
                <path
                  d="M119,108 C119,115 123,121 128,123 C124,120 122,114 122,109 C122,104 125,99 127,95 C122,99 119,104 119,108 Z"
                  fill="#fecaca"
                  opacity="0.75"
                />

                {/* RaktSetu + Devanagari */}
                <text
                  x="190"
                  y="93"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="31"
                  fontWeight="800"
                  letterSpacing="-0.5"
                >
                  <tspan fill="#1e293b">Rakt</tspan>
                  <tspan fill="#b91c1c">Khoj</tspan>
                </text>
                <text
                  x="191"
                  y="128"
                  fontFamily="'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', sans-serif"
                  fontSize="27"
                  fontWeight="700"
                  fill="#b91c1c"
                >
                  रक्तसेतु
                </text>

                {/* Vertical separator */}
                <line x1="364" y1="60" x2="364" y2="136" stroke="#1e293b" strokeWidth="1.5" />

                {/* 3-line tagline */}
                <text
                  x="382"
                  y="79"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="16.5"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  One request.
                </text>
                <text
                  x="382"
                  y="101"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="16.5"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  More ways to find
                </text>
                <text
                  x="382"
                  y="123"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="16.5"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  help nearby.
                </text>
              </g>

              {/* Top-Right Crimson ECG Heartbeat Line & Heart Outline */}
              <g>
                {/* Heart outline */}
                <path
                  d="M703,121 C680,104 665,90 665,72 C665,58 676,48 688,48 C696,48 701,53 703,58 C705,53 710,48 718,48 C730,48 741,58 741,72 C741,90 726,104 703,121 Z"
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* ECG heartbeat line */}
                <path
                  d="M526,104 L574,104 L582,95 L590,104 L604,104 L611,116 L621,70 L631,132 L641,92 L648,104 L742,104 L750,86 L758,120 L766,94 L773,104 L800,104"
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* Main Certificate Title */}
              <text
                x="400"
                y="236"
                textAnchor="middle"
                fontFamily="'Georgia', 'Times New Roman', serif"
                fontStyle="italic"
                fontSize="44"
                fontWeight="500"
                fill="#0f172a"
              >
                Certificate of
              </text>
              <text
                x="400"
                y="310"
                textAnchor="middle"
                fontFamily="'Georgia', 'Times New Roman', serif"
                fontSize="70"
                fontWeight="700"
                fill="#991b1b"
                letterSpacing="-0.5"
              >
                Appreciation
              </text>

              {/* Horizontal Rule with Flanking Dots & Centered Glossy Blood Drop */}
              <g>
                <line x1="108" y1="350" x2="354" y2="350" stroke="#dc2626" strokeWidth="1.2" opacity="0.85" />
                <circle cx="356" cy="350" r="3" fill="#b91c1c" />
                {/* Centered glossy blood drop */}
                <g transform="translate(400, 350)">
                  <path
                    d="M0,-21 C7,-9 14,1 14,9 C14,17 8,23 0,23 C-8,23 -14,17 -14,9 C-14,1 -7,-9 0,-21 Z"
                    fill={`url(#${uid}-glossyDrop)`}
                  />
                  <path
                    d="M-7,8 C-7,13 -4,17 0,18 C-3,16 -4,13 -4,9 C-4,5 -2,1 -1,-3 C-4,1 -7,4 -7,8 Z"
                    fill="#ffffff"
                    opacity="0.72"
                  />
                </g>
                <circle cx="444" cy="350" r="3" fill="#b91c1c" />
                <line x1="446" y1="350" x2="692" y2="350" stroke="#dc2626" strokeWidth="1.2" opacity="0.85" />
              </g>

              {/* Recipient Section */}
              <text
                x="400"
                y="404"
                textAnchor="middle"
                fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                fontSize="20"
                fontWeight="500"
                fill="#1e293b"
              >
                This certificate is proudly presented to
              </text>

              {/* Dynamic Donor Name */}
              <text
                ref={handleDonorNameTextRef}
                x="400"
                y="482"
                textAnchor="middle"
                fontFamily="'Segoe Script', 'Brush Script MT', 'Apple Chancery', 'Snell Roundhand', 'Georgia', cursive"
                fontStyle="italic"
                fontSize={donorNameFontSize}
                fontWeight="600"
                fill="#0f172a"
                textLength={donorNameNeedsTextLength ? MAX_DONOR_NAME_WIDTH : undefined}
                lengthAdjust={donorNameNeedsTextLength ? 'spacingAndGlyphs' : undefined}
              >
                {displayDonorName}
              </text>

              {/* Curved Tapered Crimson Underline Swoosh */}
              <path
                d="M78,522 C215,500 585,498 722,516 C585,506 215,508 78,522 Z"
                fill="#b91c1c"
              />

              {/* Appreciation Message */}
              <text
                x="400"
                y="564"
                textAnchor="middle"
                fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                fontSize="21"
                fontWeight="500"
                fill="#0f172a"
              >
                for your generous act of blood donation
              </text>
              <text
                x="400"
                y="595"
                textAnchor="middle"
                fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                fontSize="21"
                fontWeight="500"
                fill="#0f172a"
              >
                and for being a true hero in our community.
              </text>

              {/* Blush Info Pill (#fee2e2) */}
              <g>
                <rect x="76" y="632" width="648" height="56" rx="28" fill="#fee2e2" />
                {/* Glossy blood drop icon inside pill */}
                <g transform="translate(148, 660)">
                  <path
                    d="M0,-16 C6,-7 11,1 11,7 C11,13 6,18 0,18 C-6,18 -11,13 -11,7 C-11,1 -6,-7 0,-16 Z"
                    fill={`url(#${uid}-glossyDrop)`}
                  />
                  <path
                    d="M-5,6 C-5,10 -3,13 0,14 C-2,12 -3,10 -3,7 C-3,4 -2,1 -1,-2 C-3,1 -5,3 -5,6 Z"
                    fill="#ffffff"
                    opacity="0.72"
                  />
                </g>
                <text
                  x="420"
                  y="667"
                  textAnchor="middle"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="19.5"
                  fill="#0f172a"
                >
                  <tspan fontWeight="500">Blood Group: </tspan>
                  <tspan fontWeight="800">{displayBloodGroup}</tspan>
                  <tspan fill="#94a3b8" fontWeight="400">  |  </tspan>
                  <tspan fontWeight="500">Donation Date: </tspan>
                  <tspan fontWeight="800">{formattedDate}</tspan>
                </text>
              </g>

              {/* Quote Section */}
              <text
                x="400"
                y="746"
                textAnchor="middle"
                fontFamily="'Georgia', 'Times New Roman', serif"
                fontStyle="italic"
                fontSize="25.5"
                fontWeight="500"
                fill="#0f172a"
              >
                Your one act of kindness
              </text>
              <text
                x="400"
                y="782"
                textAnchor="middle"
                fontFamily="'Georgia', 'Times New Roman', serif"
                fontStyle="italic"
                fontSize="25.5"
              >
                <tspan fill="#0f172a" fontWeight="600">could mean </tspan>
                <tspan fill="#b91c1c" fontWeight="700">someone&rsquo;s lifetime.</tspan>
              </text>
              {/* Curved red swoosh underline under "someone's lifetime." */}
              <path
                d="M326,812 C425,794 548,788 648,794 C548,796 425,802 326,812 Z"
                fill="#b91c1c"
              />

              {/* 3-Column Footer */}
              <g>
                {/* Column 1: QR Box + Verify Certificate */}
                <rect
                  x="76"
                  y="822"
                  width="132"
                  height="132"
                  rx="12"
                  fill="#ffffff"
                  stroke="#b91c1c"
                  strokeWidth="2.4"
                />
                {qrDataUrl ? (
                  <image href={qrDataUrl} x="85" y="831" width="114" height="114" />
                ) : (
                  <rect x="85" y="831" width="114" height="114" rx="6" fill="#fef2f2" />
                )}
                <text
                  x="142"
                  y="974"
                  textAnchor="middle"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="15.5"
                  fontWeight="600"
                  fill="#1e293b"
                >
                  Verify Certificate
                </text>

                {/* Vertical divider between Col 1 & Col 2 */}
                <line x1="252" y1="842" x2="252" y2="954" stroke="#b91c1c" strokeWidth="1.4" />

                {/* Column 2: Together, we can build a healthier India. + Heart Divider */}
                <text
                  x="398"
                  y="882"
                  textAnchor="middle"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="18"
                  fontWeight="500"
                  fill="#0f172a"
                >
                  Together, we can
                </text>
                <text
                  x="398"
                  y="908"
                  textAnchor="middle"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="18"
                  fontWeight="500"
                  fill="#0f172a"
                >
                  build a healthier India.
                </text>
                <line x1="278" y1="946" x2="374" y2="946" stroke="#b91c1c" strokeWidth="1.4" />
                <path
                  d="M398,956 C390,950 385,945 385,939 C385,934 389,931 393,931 C396,931 397.5,933 398,935 C398.5,933 400,931 403,931 C407,931 411,934 411,939 C411,945 406,950 398,956 Z"
                  fill="#b91c1c"
                />
                <line x1="422" y1="946" x2="518" y2="946" stroke="#b91c1c" strokeWidth="1.4" />

                {/* Column 3: Blue-ink Handwritten Signature + Team RaktSetu */}
                <g transform="translate(550, 822)">
                  <path
                    d="M34,62 C20,56 16,38 30,26 C44,14 68,18 62,36 C56,52 24,58 18,74 C14,84 26,88 38,80 C52,70 64,54 70,48 C72,46 68,58 76,56 C82,54 88,44 94,46 C98,48 94,58 102,54 C110,50 118,36 126,34 C132,32 126,52 134,50 C142,48 152,32 162,22"
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M14,72 C58,64 114,54 166,44"
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  <path
                    d="M32,84 C74,74 118,64 156,58"
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </g>
                <line x1="546" y1="916" x2="726" y2="916" stroke="#991b1b" strokeWidth="1.4" />
                <text
                  x="636"
                  y="944"
                  textAnchor="middle"
                  fontFamily="'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
                  fontSize="18"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  Team RaktSetu
                </text>
              </g>

              {/* Pale Warm-Grey Indian Monument Skyline Silhouette */}
              <g fill="#e7e5e4" opacity="0.72">
                {/* Left Taj Mahal domes & minarets */}
                <rect x="200" y="1020" width="4" height="45" />
                <circle cx="202" cy="1018" r="3" />
                <path d="M214,1065 L214,1034 Q226,1018 238,1034 L238,1065 Z" />
                <path d="M238,1065 L238,1012 Q262,982 286,1012 L286,1065 Z" />
                <rect x="260" y="984" width="4" height="12" />
                <path d="M286,1065 L286,1034 Q298,1018 310,1034 L310,1065 Z" />
                <rect x="316" y="1020" width="4" height="45" />
                <circle cx="318" cy="1018" r="3" />

                {/* Qutub-style tower & archway */}
                <path d="M336,1065 L340,982 L352,982 L356,1065 Z" />
                <rect x="339" y="1008" width="14" height="3" />
                <rect x="338" y="1030" width="16" height="3" />

                {/* Right-side India Gate & domes */}
                <path d="M446,1065 L446,1014 L492,1014 L492,1065 L478,1065 L478,1034 Q469,1022 460,1034 L460,1065 Z" />
                <path d="M504,1065 L504,1024 Q526,996 548,1024 L548,1065 Z" />
                <rect x="524" y="998" width="4" height="10" />
                <path d="M558,1065 L562,984 L574,984 L578,1065 Z" />
                <path d="M590,1065 L590,1030 Q610,1010 630,1030 L630,1065 Z" />
                <rect x="642" y="1024" width="4" height="40" />
                <path d="M652,1065 L652,1036 Q668,1020 684,1036 L684,1065 Z" />
              </g>

              {/* Layered Bottom Crimson / Red / Blush Waves */}
              <path
                d="M0,992 C145,1045 295,1074 430,1068 C585,1062 710,1018 800,962 L800,1132 L0,1132 Z"
                fill={`url(#${uid}-waveBack)`}
                opacity="0.82"
              />
              <path
                d="M0,1036 C165,1012 315,1072 470,1084 C615,1095 725,1048 800,986 L800,1132 L0,1132 Z"
                fill={`url(#${uid}-waveMid)`}
              />
              <path
                d="M0,1066 C155,1032 320,1096 485,1104 C630,1110 725,1072 800,1022 L800,1132 L0,1132 Z"
                fill={`url(#${uid}-waveFront)`}
              />

              {/* Centered Cupped Hands Cradling Glossy Blood Drop with White Cross */}
              <g>
                {/* Left cupped hand */}
                <path
                  d="M366,1124 L366,1094 C346,1082 326,1064 316,1044 C314,1040 318,1037 322,1041 C332,1050 344,1060 356,1068 C342,1054 330,1040 326,1032 C324,1028 329,1025 333,1030 C344,1042 356,1054 368,1064 C358,1050 349,1038 346,1032 C344,1028 349,1026 353,1030 C364,1042 376,1056 385,1070 C390,1078 394,1088 394,1100 L394,1124 Z"
                  fill={`url(#${uid}-handGrad)`}
                  stroke="#991b1b"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                {/* Right cupped hand */}
                <path
                  d="M434,1124 L434,1094 C454,1082 474,1064 484,1044 C486,1040 482,1037 478,1041 C468,1050 456,1060 444,1068 C458,1054 470,1040 474,1032 C476,1028 471,1025 467,1030 C456,1042 444,1054 432,1064 C442,1050 451,1038 454,1032 C456,1028 451,1026 447,1030 C436,1042 424,1056 415,1070 C410,1078 406,1088 406,1100 L406,1124 Z"
                  fill={`url(#${uid}-handGrad)`}
                  stroke="#991b1b"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                {/* Subtle inner palm shading */}
                <path
                  d="M368,1094 C354,1084 342,1072 334,1060 C348,1072 364,1082 384,1090 L384,1112 L368,1112 Z"
                  fill={`url(#${uid}-handShadow)`}
                  opacity="0.35"
                />
                <path
                  d="M432,1094 C446,1084 458,1072 466,1060 C452,1072 436,1082 416,1090 L416,1112 L432,1112 Z"
                  fill={`url(#${uid}-handShadow)`}
                  opacity="0.35"
                />

                {/* Glossy Blood Drop with White + */}
                <g transform="translate(400, 1020)">
                  <path
                    d="M0,-44 C15,-18 28,2 28,18 C28,34 16,46 0,46 C-16,46 -28,34 -28,18 C-28,2 -15,-18 0,-44 Z"
                    fill={`url(#${uid}-glossyDrop)`}
                  />
                  {/* Specular highlight */}
                  <path
                    d="M-16,14 C-16,25 -9,34 0,36 C-7,32 -10,24 -10,15 C-10,7 -6,-2 -2,-10 C-9,-1 -16,6 -16,14 Z"
                    fill="#ffffff"
                    opacity="0.45"
                  />
                  {/* Crisp white cross + */}
                  <rect x="-4.5" y="1" width="9" height="26" rx="1.5" fill="#ffffff" />
                  <rect x="-13" y="9.5" width="26" height="9" rx="1.5" fill="#ffffff" />
                </g>
              </g>
            </svg>
          </div>
        </div>

        {pdfError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 shrink-0"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{pdfError}</span>
          </div>
        )}

        <DialogFooter className="shrink-0 gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            {isHi ? 'बंद करें' : 'Close'}
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={!qrDataUrl || isGeneratingPdf}
            onClick={handleDownloadPdf}
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isHi ? 'पीडीएफ बन रहा है…' : 'Generating PDF…'}</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                <span>{isHi ? 'पीडीएफ डाउनलोड करें' : 'Download PDF'}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
