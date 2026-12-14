import * as React from 'react';
import { RequestWizard } from '@/components/request-wizard';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Mobile Express SOS | RaktSetu (रक्तसेतु)',
  description:
    'Mobile-friendly step-by-step emergency blood request wizard with GPS auto-detection, live blood bank stock search, and instant FCM Push & Telegram donor alerts.',
};

export default function MobileSosPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center p-6 text-slate-500">
          <div className="animate-pulse">Loading emergency request wizard...</div>
        </div>
      }
    >
      <RequestWizard />
    </React.Suspense>
  );
}
