'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronRight,
  HeartHandshake,
  HelpCircle,
  Loader2,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { AccessibleAlert } from './ui/AccessiblePrimitives';
import FormattedRagMessage from './FormattedRagMessage';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import type { RagCitation, RagQaResponse } from '@/lib/types';

interface FloatingPharmacyHelperProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  district: string;
  elderMode: boolean;
}

interface HelperMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: RagCitation[];
  isMedicalRedirect?: boolean;
  suggestedFollowUps?: string[];
}

const COMMON_FAQS = [
  '安康藥局幾點營業？',
  '哪家有無障礙入口？',
  '有哪些照護用品優惠？',
  '優惠券怎麼使用？',
  '血壓高可以自己停藥嗎？',
];

export default function FloatingPharmacyHelper({
  open,
  onOpenChange,
  district,
  elderMode,
}: FloatingPharmacyHelperProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFaqs, setShowFaqs] = useState(true);
  const [inputFocused, setInputFocused] = useState(false);
  const nextIdRef = useRef(1);
  const submittingRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<HelperMessage[]>([
    {
      id: 'welcome-0',
      role: 'assistant',
      text: '您好！可查詢營業時間、慢箋代領、無障礙設施與優惠券用法。',
    },
  ]);

  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, messages.length, loading, onOpenChange]);

  const submitQuestion = async (rawText: string) => {
    const trimmed = rawText.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
    if (!trimmed || loading || submittingRef.current) return;

    submittingRef.current = true;
    setError(null);
    setQuestion('');
    setShowFaqs(false);

    const userMsg: HelperMessage = {
      id: `u-${nextIdRef.current++}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg].slice(-50));
    setLoading(true);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/pharmacy/rag-qa',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: trimmed,
            district,
            audience: 'FAMILY',
          }),
        },
        25_000
      );
      const data = await parseJsonSafe<RagQaResponse & { error?: string }>(res);
      if (!res.ok || typeof data.answer !== 'string') {
        throw new Error(data.error || '藥局小幫手暫時忙碌中，請稍後再試');
      }

      const botMsg: HelperMessage = {
        id: `a-${nextIdRef.current++}`,
        role: 'assistant',
        text: data.answer,
        citations: data.citations ?? [],
        isMedicalRedirect: data.isMedicalRedirect,
        suggestedFollowUps: data.suggestedFollowUps ?? [],
      };
      setMessages((prev) => [...prev, botMsg].slice(-50));
    } catch (err) {
      setError(
        isAbortOrTimeoutError(err)
          ? '查詢等待較久已逾時，請確認網路後再試一次。'
          : err instanceof Error
            ? err.message
            : '查詢藥局小幫手時發生錯誤，請稍後再試。'
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <>
      {/* Clean Compact Circular Floating Helper Trigger */}
      {!open && (
        <div className="absolute bottom-[84px] md:bottom-[92px] right-3 md:right-6 z-40">
          <button
            type="button"
            data-testid="floating-pharmacy-helper-btn"
            onClick={() => onOpenChange(true)}
            aria-label="開啟藥局小幫手（非醫療諮詢）"
            title="藥局小幫手（非醫療諮詢）"
            className="h-12 w-12 rounded-full bg-[#2A9D8F]/95 hover:bg-[#21867A] text-white shadow-[0_6px_18px_rgba(42,157,143,0.34)] border-2 border-white/80 flex items-center justify-center active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A9D8F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFBF7]"
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Backdrop + High-Contrast Floating Chat Window */}
      <AnimatePresence>
        {open && (
          <>
            {/* Semi-transparent dark backdrop (click to dismiss) */}
            <motion.div
              key="pharmacy-helper-backdrop"
              data-testid="floating-pharmacy-helper-backdrop"
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => onOpenChange(false)}
              className="absolute inset-0 z-40 bg-[#2B2D42]/30 backdrop-blur-[1px]"
            />

            <motion.section
              key="pharmacy-helper-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="藥局服務與照護用品小幫手（非醫療諮詢）"
              data-testid="floating-pharmacy-helper-dialog"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute top-2 bottom-[74px] md:top-auto md:bottom-[88px] right-2.5 left-2.5 md:left-auto md:right-6 md:w-[420px] md:max-h-[78%] z-50 flex flex-col rounded-3xl border-2 border-[#2A9D8F]/40 bg-white shadow-2xl overflow-hidden"
            >
              {/* Saturated Solid Teal Header */}
              <div className="shrink-0 bg-[#2A9D8F] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-11 w-11 rounded-full bg-white flex items-center justify-center text-[#E07A38] shadow-sm shrink-0">
                    <HeartHandshake className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2
                      className={`font-bold text-white leading-snug truncate ${
                        elderMode ? 'text-lg' : 'text-base'
                      }`}
                    >
                      藥局服務與照護用品小幫手
                    </h2>
                    <p
                      className={`font-medium text-white/90 truncate mt-0.5 ${
                        elderMode ? 'text-sm' : 'text-xs'
                      }`}
                    >
                      目前查詢區域：{district} · 僅引用最新藥局資訊
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="floating-pharmacy-helper-close-btn"
                  aria-label="關閉藥局小幫手視窗"
                  onClick={() => onOpenChange(false)}
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white/20 hover:bg-white/30 active:bg-white/35 text-white flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Persistent Soft-Orange Non-Medical Disclaimer Strip (auto-collapses on mobile keyboard focus) */}
              <div
                className={`${
                  inputFocused ? 'hidden md:flex' : 'flex'
                } shrink-0 bg-[#FFF0E5] border-b border-[#F2D5BE] px-3.5 sm:px-4 py-2 items-center justify-between gap-2 font-bold text-[#B84E14] ${
                  elderMode ? 'text-sm' : 'text-xs'
                }`}
              >
                <span className="inline-flex items-start gap-1.5 min-w-0 flex-1 leading-snug">
                  <ShieldAlert className="h-4 w-4 text-[#E07A38] shrink-0 mt-0.5" />
                  <span className="break-words whitespace-normal">
                    非醫療諮詢｜不提供看病診斷或處方藥劑量調整
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowFaqs((v) => !v)}
                  className="min-h-[44px] px-2 -my-2 -mr-1 inline-flex items-center gap-1 text-[#1F7A6F] hover:text-[#155E55] font-bold shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A9D8F] rounded-lg"
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{showFaqs ? '收合問題' : '常見問題'}</span>
                </button>
              </div>

              {/* Scrollable Chat Transcript + Quick FAQ Card on Warm Gray Surface */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 py-4 space-y-3.5 bg-[#F3EFEA]">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      data-testid={`helper-msg-${m.role}`}
                      className={`max-w-[92%] rounded-2xl px-4 py-3 space-y-2.5 shadow-sm ${
                        m.role === 'user'
                          ? 'bg-[#E07A38] text-white rounded-br-md'
                          : 'bg-white border border-[#DFD6CC] text-[#2B2D42] rounded-bl-md'
                      }`}
                    >
                      {m.role === 'assistant' ? (
                        <FormattedRagMessage
                          text={m.text}
                          className={elderMode ? 'text-base' : 'text-sm'}
                        />
                      ) : (
                        <p
                          className={`leading-relaxed whitespace-pre-line break-words font-medium ${
                            elderMode ? 'text-base' : 'text-sm'
                          }`}
                        >
                          {m.text}
                        </p>
                      )}

                      {m.isMedicalRedirect && (
                        <p className="rounded-lg bg-[#FFF4EC] border border-[#F6D5BE] px-2.5 py-1.5 text-xs font-bold text-[#B84E14] flex items-center gap-1.5">
                          <ShieldAlert className="h-3.5 w-3.5 text-[#E07A38] shrink-0" />
                          <span>已轉介：請洽醫師或門市藥師</span>
                        </p>
                      )}

                      {m.role === 'assistant' &&
                        m.citations &&
                        m.citations.length > 0 && (
                          <div className="border-t border-[#E6DDD3] pt-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[#1F7A6F] inline-flex items-center gap-1">
                              <BookOpen className="h-3 w-3 shrink-0" />
                              <span>來源：</span>
                            </span>
                            {m.citations.map((c) => (
                              <span
                                key={c.docId}
                                className="rounded-lg bg-[#F3EFEA] border border-[#E2D9CF] px-2 py-0.5 text-xs font-semibold text-[#5B6874]"
                              >
                                {c.pharmacyName.split('（')[0]}
                                {c.isNewlyUploaded ? ' · 新' : ''}
                              </span>
                            ))}
                          </div>
                        )}

                      {m.role === 'assistant' &&
                        m.suggestedFollowUps &&
                        m.suggestedFollowUps.length > 0 && (
                          <div className="pt-1 flex flex-wrap gap-1.5">
                            {m.suggestedFollowUps.slice(0, 2).map((fq) => (
                              <button
                                key={fq}
                                type="button"
                                disabled={loading}
                                onClick={() => void submitQuestion(fq)}
                                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-full bg-white border border-[#D8CEC2] hover:border-[#E07A38] hover:bg-[#FFF4EC] px-3.5 py-1.5 text-xs font-bold text-[#2B2D42] transition-all active:scale-[0.98]"
                              >
                                <Sparkles className="h-3 w-3 shrink-0 text-[#2A9D8F]" />
                                <span>{fq}</span>
                              </button>
                            ))}
                          </div>
                        )}
                    </div>
                  </div>
                ))}

                {/* High-Contrast Common FAQs Card */}
                {showFaqs && (
                  <div
                    data-testid="floating-helper-faq-box"
                    className="rounded-2xl border border-[#E07A38]/40 bg-white p-3.5 space-y-2.5 shadow-sm"
                  >
                    <p
                      className={`font-bold text-[#B84E14] flex items-center gap-1.5 ${
                        elderMode ? 'text-sm' : 'text-xs'
                      }`}
                    >
                      <HelpCircle className="h-4 w-4 text-[#E07A38] shrink-0" />
                      <span>常見問題（點一下立即詢問）</span>
                    </p>
                    <div className="space-y-2">
                      {COMMON_FAQS.map((faq) => (
                        <button
                          key={faq}
                          type="button"
                          disabled={loading}
                          data-testid="floating-helper-faq-btn"
                          onClick={() => void submitQuestion(faq)}
                          className={`w-full flex items-center justify-between gap-2 text-left rounded-xl border border-[#D8CEC2] bg-white hover:border-[#E07A38] hover:bg-[#FFF4EC] active:bg-[#FFEAD9] px-3.5 py-2.5 font-bold text-[#2B2D42] leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
                            elderMode
                              ? 'min-h-[52px] text-base'
                              : 'min-h-[46px] text-xs sm:text-sm'
                          }`}
                        >
                          <span className="min-w-0 flex-1 break-words whitespace-normal">
                            {faq}
                          </span>
                          <ChevronRight
                            className="h-4 w-4 text-[#E07A38] shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {loading && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#DFD6CC] shadow-sm px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1F7A6F]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#2A9D8F]" />
                    <span>藥局小幫手正在翻閱最新藥局資訊...</span>
                  </div>
                )}

                {error && <AccessibleAlert tone="rose">{error}</AccessibleAlert>}
                <div ref={scrollEndRef} />
              </div>

              {/* Sticky Bottom Input Area */}
              <div className="shrink-0 bg-white border-t border-[#E2D9CF] p-3 space-y-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitQuestion(question);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    data-testid="floating-helper-input"
                    value={question}
                    onFocus={() => setInputFocused(true)}
                    onBlur={() => setInputFocused(false)}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="輸入想查的藥局時間、設施或用品..."
                    className={`flex-1 min-w-0 rounded-xl border-2 border-[#D4C9BD] bg-white focus:border-[#E07A38] focus:outline-none px-3.5 text-[#2B2D42] placeholder:text-[#7A7168] transition-colors ${
                      elderMode ? 'min-h-[50px] text-base' : 'min-h-[46px] text-sm'
                    }`}
                  />
                  <button
                    type="submit"
                    data-testid="floating-helper-submit-btn"
                    disabled={loading || !question.trim()}
                    aria-label="送出問題"
                    className={`px-4 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] active:bg-[#B85A1F] text-white font-bold shadow-sm inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:bg-[#E5DDD5] disabled:text-[#7A7168] disabled:shadow-none disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
                      elderMode
                        ? 'min-h-[50px] min-w-[74px] text-base'
                        : 'min-h-[46px] min-w-[68px] text-sm'
                    }`}
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span>問</span>
                  </button>
                </form>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
