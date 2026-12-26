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
  '安康藥局營業時間到幾點？慢箋預約要帶什麼？',
  '哪家合作藥局有無障礙入口或親子友善空間？',
  '門市目前有哪些長者居家照護或兒童用品優惠？',
  '領取的優惠券 QR Code 或條碼該怎麼使用？',
  '阿嬤血壓比較高可以自己停藥嗎？（測試非醫療攔截）',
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
  const nextIdRef = useRef(1);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<HelperMessage[]>([
    {
      id: 'welcome-0',
      role: 'assistant',
      text: '嗨～我是「好家在」藥局小幫手！\n我可以幫您查詢合作藥局的營業時間、慢箋預約代領規則、無障礙／親子設施、合法非處方照護用品與優惠券用法。\n點選下方常見問題，或直接打字問我喔！',
    },
  ]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, loading]);

  const submitQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    setError(null);
    setQuestion('');
    setShowFaqs(false);

    const userMsg: HelperMessage = {
      id: `u-${nextIdRef.current++}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch('/api/v1/pharmacy/rag-qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          district,
          audience: 'FAMILY',
        }),
      });
      const data = (await res.json()) as RagQaResponse & { error?: string };
      if (!res.ok) {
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
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '查詢藥局小幫手時發生錯誤，請稍後再試。'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Clean Compact Circular Floating Helper Trigger */}
      {!open && (
        <div className="absolute bottom-[84px] md:bottom-[92px] right-4 md:right-6 z-40">
          <button
            type="button"
            data-testid="floating-pharmacy-helper-btn"
            onClick={() => onOpenChange(true)}
            aria-label="開啟藥局小幫手（非醫療諮詢）"
            title="藥局小幫手（非醫療諮詢）"
            className="h-12 w-12 rounded-full bg-[#2A9D8F] hover:bg-[#21867A] text-white shadow-[0_6px_18px_rgba(42,157,143,0.36)] border-2 border-white/80 flex items-center justify-center active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A9D8F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFBF7]"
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
              className="absolute bottom-[74px] md:bottom-[88px] right-2.5 left-2.5 md:left-auto md:right-6 md:w-[420px] max-h-[calc(100%-86px)] md:max-h-[78%] z-50 flex flex-col rounded-3xl border-2 border-[#2A9D8F]/40 bg-white shadow-2xl overflow-hidden"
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

              {/* Persistent Soft-Orange Non-Medical Disclaimer Strip */}
              <div
                className={`shrink-0 bg-[#FFF0E5] border-b border-[#F2D5BE] px-3.5 sm:px-4 py-2 flex items-center justify-between gap-2 font-bold text-[#B84E14] ${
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
                      <p
                        className={`leading-relaxed whitespace-pre-line break-words ${
                          elderMode ? 'text-base' : 'text-sm'
                        } ${m.role === 'user' ? 'font-medium' : 'font-normal'}`}
                      >
                        {m.text}
                      </p>

                      {m.isMedicalRedirect && (
                        <AccessibleAlert
                          tone="honey"
                          icon={<ShieldAlert className="h-4 w-4 text-[#E07A38]" />}
                          title="非醫療諮詢提醒"
                        >
                          本客服僅提供藥局營業服務與合法非處方照護用品資訊；用藥調整或身體不適請洽主治醫師或現場藥師。
                        </AccessibleAlert>
                      )}

                      {m.role === 'assistant' &&
                        m.citations &&
                        m.citations.length > 0 && (
                          <div className="border-t border-[#E6DDD3] pt-2.5 space-y-1.5">
                            <p className="text-xs font-bold text-[#1F7A6F] flex items-center gap-1">
                              <BookOpen className="h-3.5 w-3.5 shrink-0" />
                              <span>引用藥局知識庫來源：</span>
                            </p>
                            <ul className="space-y-1.5">
                              {m.citations.map((c) => (
                                <li
                                  key={c.docId}
                                  className="rounded-xl bg-[#F3EFEA] border border-[#E2D9CF] px-2.5 py-1.5 text-xs text-[#2B2D42]"
                                >
                                  <span className="font-mono font-bold text-[#1F7A6F]">
                                    {c.docId}
                                  </span>{' '}
                                  · {c.title}
                                  {c.isNewlyUploaded && (
                                    <span className="text-[#E07A38] font-bold">
                                      （最新上架）
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {m.role === 'assistant' &&
                        m.suggestedFollowUps &&
                        m.suggestedFollowUps.length > 0 && (
                          <div className="pt-1 flex flex-col gap-2">
                            {m.suggestedFollowUps.map((fq) => (
                              <button
                                key={fq}
                                type="button"
                                disabled={loading}
                                onClick={() => void submitQuestion(fq)}
                                className="w-full min-h-[44px] text-left flex items-center justify-between gap-2 rounded-xl bg-white border border-[#D8CEC2] hover:border-[#E07A38] hover:bg-[#FFF4EC] px-3 py-2 text-xs sm:text-sm font-bold text-[#2B2D42] transition-colors"
                              >
                                <span className="inline-flex items-start gap-1.5 min-w-0">
                                  <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#2A9D8F]" />
                                  <span className="break-words">{fq}</span>
                                </span>
                                <ChevronRight className="h-4 w-4 text-[#E07A38] shrink-0" />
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
