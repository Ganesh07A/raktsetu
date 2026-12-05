'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';
import { Link } from '../src/routing';
import { Button } from '@repo/ui/button';
import { Card } from '@repo/ui/card';
import { CheckCircle2, XCircle, ArrowRight, RotateCcw } from 'lucide-react';

interface Question {
  id: string;
  en: string;
  hi: string;
  expected: boolean;
}

const QUESTIONS: Question[] = [
  {
    id: 'age',
    en: 'Are you between 18 and 65 years old?',
    hi: 'क्या आपकी आयु 18 से 65 वर्ष के बीच है?',
    expected: true,
  },
  {
    id: 'weight',
    en: 'Is your body weight at least 45 kg?',
    hi: 'क्या आपका वजन कम से कम 45 किलोग्राम है?',
    expected: true,
  },
  {
    id: 'cooldown',
    en: 'Has it been at least 90 days (3 months) since your last blood donation?',
    hi: 'क्या आपके पिछले रक्तदान को कम से कम 90 दिन (3 महीने) हो चुके हैं?',
    expected: true,
  },
  {
    id: 'health',
    en: 'Are you feeling healthy today (no fever, cold, or recent tattoo in 6 months)?',
    hi: 'क्या आप आज स्वस्थ महसूस कर रहे हैं (कोई बुखार, जुकाम या 6 महीने में टैटू नहीं)?',
    expected: true,
  },
];

export function EligibilityCheckCard() {
  const locale = useLocale();
  const isHi = locale === 'hi';
  const [started, setStarted] = React.useState(false);
  const [answers, setAnswers] = React.useState<Record<string, boolean | null>>({});

  const answeredCount = QUESTIONS.filter((q) => answers[q.id] !== undefined && answers[q.id] !== null).length;
  const passedCount = QUESTIONS.filter((q) => answers[q.id] === q.expected).length;
  const hasFailed = QUESTIONS.some((q) => answers[q.id] !== undefined && answers[q.id] !== null && answers[q.id] !== q.expected);

  const percentage =
    answeredCount === 0
      ? 0
      : hasFailed
        ? Math.max(0, Math.round((passedCount / QUESTIONS.length) * 100))
        : Math.round((passedCount / QUESTIONS.length) * 100);

  const allPassed = answeredCount === QUESTIONS.length && !hasFailed;

  const resetCheck = () => {
    setAnswers({});
    setStarted(false);
  };

  return (
    <Card className="border border-slate-200 bg-white rounded-2xl p-6 sm:p-8 shadow-xs">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-8 space-y-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold tracking-wider uppercase text-red-600">
              {isHi ? 'पात्रता जांचें' : 'CHECK ELIGIBILITY'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {isHi ? 'क्या आप रक्तदान कर सकते हैं?' : 'Can you donate blood?'}
            </h2>
            <p className="text-sm text-slate-600 max-w-xl leading-relaxed">
              {isHi
                ? 'रक्तदान एक सरल और जीवन रक्षक कार्य है — लेकिन हर कोई हर समय पात्र नहीं होता। अपनी पात्रता जांचने के लिए एक छोटा प्रश्नोत्तरी पूरा करें।'
                : 'Donating blood is a simple, safe and life-saving act — but not everyone may be eligible. Answer a short questionnaire to get a general sense of your eligibility.'}
            </p>
          </div>

          {!started ? (
            <Button
              type="button"
              onClick={() => setStarted(true)}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold px-5 h-10 rounded-lg shadow-xs"
            >
              {isHi ? 'त्वरित जांच शुरू करें' : 'Start the quick check'}
            </Button>
          ) : (
            <div className="space-y-3 pt-1">
              {QUESTIONS.map((q) => {
                const val = answers[q.id];
                return (
                  <div
                    key={q.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <span className="text-xs sm:text-sm font-medium text-slate-800">
                      {isHi ? q.hi : q.en}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: true }))}
                        className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                          val === true
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {isHi ? 'हाँ' : 'Yes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: false }))}
                        className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                          val === false
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {isHi ? 'नहीं' : 'No'}
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {allPassed && (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {isHi
                        ? 'आप रक्तदान के लिए पात्र हैं!'
                        : 'You look eligible to donate blood!'}
                    </span>
                    <Link
                      href="/camps"
                      className="inline-flex items-center gap-1 underline font-bold ml-1"
                    >
                      {isHi ? 'नजदीकी शिविर देखें' : 'Find a camp'}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                )}

                {hasFailed && (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                    <XCircle className="h-4 w-4 text-amber-600" />
                    <span>
                      {isHi
                        ? 'कृपया रक्तदान से पहले नजदीकी ब्लड बैंक डॉक्टर से परामर्श करें।'
                        : 'Please consult a blood bank medical officer before donating.'}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={resetCheck}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isHi ? 'रीसेट करें' : 'Reset'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Clean Silhouette + Readiness Percentage */}
        <div className="md:col-span-4 flex items-center justify-center md:justify-end gap-5">
          <svg
            width="64"
            height="128"
            viewBox="0 0 64 128"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle
              cx="32"
              cy="18"
              r="12"
              className={allPassed ? 'fill-emerald-200' : 'fill-slate-200'}
            />
            <path
              d="M14 44C14 37.3726 19.3726 32 26 32H38C44.6274 32 50 37.3726 50 44V74C50 77.3137 47.3137 80 44 80H42V118C42 121.314 39.3137 124 36 124H28C24.6863 124 22 121.314 22 118V80H20C16.6863 80 14 77.3137 14 74V44Z"
              className={allPassed ? 'fill-emerald-200' : 'fill-slate-200'}
            />
          </svg>
          <div className="text-left">
            <div
              className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${
                allPassed
                  ? 'text-emerald-600'
                  : hasFailed
                    ? 'text-amber-600'
                    : 'text-blue-600'
              }`}
            >
              {percentage.toFixed(1)}%
            </div>
            <p className="text-xs font-medium text-slate-500">
              {isHi ? 'पात्रता स्कोर' : 'Health percentage'}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
