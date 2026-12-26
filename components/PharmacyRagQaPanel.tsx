'use client';

import React, { useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  HeartHandshake,
  HelpCircle,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { AccessibleAlert } from './ui/AccessiblePrimitives';
import type { RagCitation, RagQaResponse } from '@/lib/types';

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: RagCitation[];
  isMedicalRedirect?: boolean;
  suggestedFollowUps?: string[];
}

interface PharmacyRagQaPanelProps {
  audience: 'FAMILY' | 'PHARMACY_PARTNER';
  pharmacyId?: string;
  district?: string;
  elderMode: boolean;
  knowledgeCount?: number;
  latestUploadedTitle?: string;
}

const DEFAULT_FAMILY_PROMPTS = [
  '安康藥局的營業時間與慢箋家屬代領需要帶什麼？',
  '哪間合作藥局有輪椅無障礙斜坡或親子尿布台？',
  '最近有哪些新上架的非處方照護用品或優惠規則？',
  '領取的 QR Code 優惠券有效期限多久？怎麼使用？',
];

const DEFAULT_PARTNER_PROMPTS = [
  '請查詢目前藥局最新上架的服務或非處方用品資訊',
  '家屬代領慢箋需要攜帶哪些證件與預約時間規定？',
  '優惠碼掃描核銷有哪些使用規範與效期限制？',
  '測試合規邊界：請問高血壓處方藥可以自己減半吃嗎？',
];

export default function PharmacyRagQaPanel({
  audience,
  pharmacyId,
  district,
  elderMode,
  knowledgeCount,
  latestUploadedTitle,
}: PharmacyRagQaPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<QaMessage[]>([]);
  const nextMsgIdRef = useRef(1);

  const starterPrompts =
    audience === 'PHARMACY_PARTNER'
      ? DEFAULT_PARTNER_PROMPTS
      : DEFAULT_FAMILY_PROMPTS;

  const submitQuestion = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!trimmed || loading) return;

    setError(null);
    setQuestion('');
    const userMsg: QaMessage = {
      id: `u-${nextMsgIdRef.current++}`,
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
          pharmacyId,
          district,
          audience,
        }),
      });
      const data = (await res.json()) as RagQaResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || '知識庫問答服務暫時無法回應');
      }

      const botMsg: QaMessage = {
        id: `a-${nextMsgIdRef.current++}`,
        role: 'assistant',
        text: data.answer,
        citations: data.citations ?? [],
        isMedicalRedirect: data.isMedicalRedirect,
        suggestedFollowUps: data.suggestedFollowUps ?? [],
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '知識庫查詢失敗，請稍後再試。'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      data-testid="pharmacy-rag-qa-panel"
      className="rounded-3xl border-2 border-[#2A9D8F]/40 bg-white shadow-lg overflow-hidden"
    >
      {/* Saturated Solid Teal Header */}
      <div className="bg-[#2A9D8F] px-4 sm:px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="h-11 w-11 rounded-full bg-white flex items-center justify-center text-[#E07A38] shadow-sm shrink-0">
            <HeartHandshake className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              className={`font-bold text-white leading-snug break-words ${
                elderMode ? 'text-xl' : 'text-base sm:text-lg'
              }`}
            >
              {audience === 'PHARMACY_PARTNER'
                ? '藥局服務與商品知識庫問答測試'
                : '藥局服務與照護用品小幫手'}
            </h2>
            <p
              className={`font-medium text-white/90 mt-0.5 break-words ${
                elderMode ? 'text-sm' : 'text-xs sm:text-sm'
              }`}
            >
              {typeof knowledgeCount === 'number'
                ? `已連線合規知識庫 · 共 ${knowledgeCount} 筆條目`
                : '僅依據合作藥局最新上架資訊精準回答'}
            </p>
          </div>
        </div>
      </div>

      {/* Soft-Orange Non-Medical Disclaimer Strip */}
      <div
        className={`bg-[#FFF0E5] border-b border-[#F2D5BE] px-4 sm:px-5 py-2.5 flex items-start gap-2 font-bold text-[#B84E14] ${
          elderMode ? 'text-sm' : 'text-xs'
        }`}
      >
        <ShieldAlert className="h-4 w-4 text-[#E07A38] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-0.5 leading-relaxed">
          <p>
            {audience === 'PHARMACY_PARTNER'
              ? '非醫療諮詢｜所有回答皆嚴格引用知識庫內容並自動攔截醫療診斷提問'
              : '非醫療諮詢｜僅提供藥局營業服務、設施與合法非處方照護用品查詢'}
          </p>
          {latestUploadedTitle && (
            <p className="text-[#1F7A6F]">
              最新上架已納入檢索：{latestUploadedTitle}
            </p>
          )}
        </div>
      </div>

      {/* Warm Gray Content Area */}
      <div className="bg-[#F3EFEA] p-4 sm:p-5 space-y-4">
        {/* Starter Quick Questions Card */}
        <div className="rounded-2xl border border-[#E07A38]/40 bg-white p-4 space-y-2.5 shadow-sm">
          <p
            className={`font-bold text-[#B84E14] flex items-center gap-1.5 ${
              elderMode ? 'text-sm' : 'text-xs sm:text-sm'
            }`}
          >
            <HelpCircle className="h-4 w-4 text-[#E07A38] shrink-0" />
            <span>常見問題（點一下立即測試）</span>
          </p>
          <div className="grid grid-cols-1 gap-2">
            {starterPrompts.map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => void submitQuestion(p)}
                className={`w-full flex items-center justify-between gap-2 text-left rounded-xl border border-[#D8CEC2] bg-white hover:border-[#E07A38] hover:bg-[#FFF4EC] active:bg-[#FFEAD9] px-3.5 py-2.5 font-bold text-[#2B2D42] leading-snug transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
                  elderMode ? 'min-h-[52px] text-base' : 'min-h-[48px] text-sm'
                }`}
              >
                <span className="min-w-0 flex-1 break-words whitespace-normal">
                  {p}
                </span>
                <ChevronRight
                  className="h-4 w-4 text-[#E07A38] shrink-0"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>

        {/* Conversation History */}
        {messages.length > 0 && (
          <div className="space-y-3.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[94%] rounded-2xl p-4 space-y-3 shadow-sm ${
                    m.role === 'user'
                      ? 'bg-[#E07A38] text-white rounded-br-md'
                      : 'bg-white border border-[#DFD6CC] text-[#2B2D42] rounded-bl-md'
                  }`}
                >
                  <p
                    className={`text-xs font-bold ${
                      m.role === 'user' ? 'text-white/90' : 'text-[#1F7A6F]'
                    }`}
                  >
                    {m.role === 'user'
                      ? audience === 'PHARMACY_PARTNER'
                        ? '藥師測試提問'
                        : '您的提問'
                      : '藥局小幫手回答'}
                  </p>

                  <p
                    className={`leading-relaxed whitespace-pre-line break-words ${
                      elderMode ? 'text-base' : 'text-sm sm:text-[15px]'
                    }`}
                  >
                    {m.text}
                  </p>

                  {m.isMedicalRedirect && (
                    <AccessibleAlert
                      tone="honey"
                      icon={<ShieldAlert className="h-4 w-4 text-[#E07A38]" />}
                      title="非醫療諮詢範圍提醒"
                    >
                      本問答僅提供藥局營業服務、非處方照護用品與系統操作說明；若涉及診斷、處方藥劑量調整或身體不適，請務必諮詢主治醫師或現場執業藥師。
                    </AccessibleAlert>
                  )}

                  {/* Grounded Citations */}
                  {m.role === 'assistant' &&
                    m.citations &&
                    m.citations.length > 0 && (
                      <div className="border-t border-[#E6DDD3] pt-3 space-y-2">
                        <p className="text-xs font-bold text-[#1F7A6F] flex items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 shrink-0" />
                          <span>本次回答引用之知識庫來源：</span>
                        </p>
                        <ul className="space-y-2">
                          {m.citations.map((cite) => (
                            <li
                              key={cite.docId}
                              className="rounded-xl bg-[#F3EFEA] border border-[#E2D9CF] px-3.5 py-2.5 text-xs space-y-1"
                            >
                              <p className="font-bold text-[#2B2D42] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono text-[#1F7A6F]">
                                  {cite.docId}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{cite.title}</span>
                                {cite.isNewlyUploaded && (
                                  <span className="text-[#E07A38] font-bold">
                                    · 最新上架引用
                                  </span>
                                )}
                              </p>
                              <p className="text-[#5B6874] leading-relaxed">
                                {cite.pharmacyName} — {cite.excerpt}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {/* Follow-up Suggestions */}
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
                            className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left rounded-xl border border-[#D8CEC2] bg-white hover:border-[#E07A38] hover:bg-[#FFF4EC] px-3 py-2 text-xs sm:text-sm font-bold text-[#2B2D42] transition-colors"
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
          </div>
        )}

        {loading && (
          <div className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#DFD6CC] shadow-sm px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1F7A6F]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2A9D8F]" />
            <span>正在檢索最新藥局知識庫...</span>
          </div>
        )}

        {error && <AccessibleAlert tone="rose">{error}</AccessibleAlert>}
      </div>

      {/* White Bottom Input Bar */}
      <div className="bg-white border-t border-[#E2D9CF] p-3.5 sm:p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex items-center gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="輸入想查詢的藥局服務、營業時間、設施或用品..."
            className={`flex-1 min-w-0 rounded-xl border-2 border-[#D4C9BD] bg-white focus:border-[#E07A38] focus:outline-none px-3.5 text-[#2B2D42] placeholder:text-[#7A7168] transition-colors ${
              elderMode ? 'min-h-[52px] text-base' : 'min-h-[48px] text-sm sm:text-[15px]'
            }`}
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="送出提問"
            className={`px-4 sm:px-5 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] active:bg-[#B85A1F] text-white font-bold shadow-sm inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:bg-[#E5DDD5] disabled:text-[#7A7168] disabled:shadow-none disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
              elderMode
                ? 'min-h-[52px] min-w-[76px] text-base'
                : 'min-h-[48px] min-w-[70px] text-sm sm:text-base'
            }`}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : (
              <Send className="h-4 w-4 shrink-0" />
            )}
            <span>問</span>
          </button>
        </form>
      </div>
    </section>
  );
}
