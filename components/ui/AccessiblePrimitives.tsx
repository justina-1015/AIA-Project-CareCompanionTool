'use client';

import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * 活力暖陽橘高齡友善組件系統（WCAG AA / AAA 對比度標準 + Mobile-First 響應式呼吸感）
 * - Warm Sun Orange（活力暖陽橘）：#E07A38（主要 CTA，Hover #C9682A）
 * - Clear Mint Teal（清新薄荷青）：#2A9D8F（次要強調／完成／藥局，Hover #21867A）
 * - Cream White Canvas（奶油白畫布）：#FFFBF7 + 純白卡片 #FFFFFF + 暖灰框 #EFE6DD
 * - Deep Indigo Text（柔和深藍灰主文）：#2B2D42 + 輔文 #6B7280
 */

export interface AccessibleButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'blue' | 'orange' | 'secondary' | 'honey' | 'danger' | 'ghost';
  elderMode?: boolean;
  fullWidth?: boolean;
}

export function AccessibleButton({
  variant = 'blue',
  elderMode = false,
  fullWidth = false,
  className,
  children,
  ...props
}: AccessibleButtonProps) {
  const variantStyles: Record<
    NonNullable<AccessibleButtonProps['variant']>,
    string
  > = {
    blue: 'bg-[#2A9D8F] text-white hover:bg-[#21867A] active:bg-[#1B7066] shadow-sm',
    orange:
      'bg-[#E07A38] text-white hover:bg-[#C9682A] active:bg-[#B55920] shadow-sm',
    secondary:
      'bg-[#F5EDE4] text-[#2B2D42] hover:bg-[#ECE0D3] active:bg-[#E2D3C3]',
    honey:
      'bg-[#FFF9EB] text-[#9C5B12] border border-[#F2DFB3] hover:bg-[#FDF0CE]',
    danger: 'bg-[#C53030] text-white hover:bg-[#A62424]',
    ghost: 'bg-transparent text-[#2A9D8F] hover:bg-[#EBF8F6]',
  };

  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 whitespace-normal break-words text-center max-w-full select-none touch-manipulation [-webkit-tap-highlight-color:transparent]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFBF7]',
        'disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]',
        elderMode
          ? 'min-h-[52px] px-5 py-2.5 text-base leading-relaxed tracking-wide'
          : 'min-h-[46px] px-4 py-2 text-[15px] sm:text-base leading-snug',
        fullWidth && 'w-full',
        variantStyles[variant],
        className
      )}
    >
      {children}
    </button>
  );
}

export interface AccessibleCardProps {
  children: React.ReactNode;
  tone?: 'white' | 'mist' | 'apricot' | 'honey';
  className?: string;
}

export function AccessibleCard({
  children,
  tone = 'white',
  className,
}: AccessibleCardProps) {
  const toneStyles: Record<NonNullable<AccessibleCardProps['tone']>, string> = {
    white: 'bg-[#FFFFFF] border-[#EFE6DD]',
    mist: 'bg-[#EBF8F6] border-[#BBE5DF]',
    apricot: 'bg-[#FFF4EC] border-[#F6D5BE]',
    honey: 'bg-[#FFF9EB] border-[#F2DFB3]',
  };

  return (
    <section
      className={cn(
        'min-w-0 max-w-full break-words rounded-2xl border p-4 sm:p-5 shadow-sm',
        toneStyles[tone],
        className
      )}
    >
      {children}
    </section>
  );
}

export interface AccessibleAlertProps {
  tone: 'honey' | 'apricot' | 'mist' | 'rose';
  icon?: React.ReactNode;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

export function AccessibleAlert({
  tone,
  icon,
  title,
  children,
  action,
  onDismiss,
  dismissLabel = '關閉提示',
  className,
}: AccessibleAlertProps) {
  const styles: Record<AccessibleAlertProps['tone'], string> = {
    honey: 'bg-[#FFF9EB] border-[#F2DFB3] text-[#9C5B12]',
    apricot: 'bg-[#FFF4EC] border-[#F6D5BE] text-[#C05621]',
    mist: 'bg-[#EBF8F6] border-[#BBE5DF] text-[#1F7A6F]',
    rose: 'bg-[#FDF2F2] border-[#F5C6C6] text-[#C53030]',
  };

  return (
    <div
      role="status"
      className={cn(
        'min-w-0 max-w-full rounded-2xl border p-3.5 md:p-4 flex items-start justify-between gap-3',
        styles[tone],
        className
      )}
    >
      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && <div className="shrink-0 mt-0.5">{icon}</div>}
          <div className="space-y-1 min-w-0 text-sm sm:text-base leading-relaxed break-words whitespace-normal">
            {title && <p className="font-bold break-words whitespace-normal">{title}</p>}
            <div className="break-words whitespace-normal">{children}</div>
          </div>
        </div>
        {action && <div className="shrink-0 w-full sm:w-auto">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          title={dismissLabel}
          className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center shrink-0 opacity-80 hover:opacity-100 hover:bg-black/5 active:bg-black/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38]"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

export interface AccessibleBottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function AccessibleBottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
}: AccessibleBottomSheetProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const getFocusable = () => {
      const root = dialogRef.current;
      if (!root) return [] as HTMLElement[];
      return Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };

    const focusTimer = window.setTimeout(() => {
      const items = getFocusable();
      if (items.length > 0 && !dialogRef.current?.contains(document.activeElement)) {
        items[0].focus();
      }
    }, 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const items = getFocusable();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current?.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={dialogRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="absolute inset-0 z-50 flex items-end md:items-center justify-center bg-[#2B2D42]/40 backdrop-blur-[3px] p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ y: 36, opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="w-full md:max-w-2xl rounded-t-3xl md:rounded-2xl bg-[#FFFFFF] border-t md:border border-[#EFE6DD] flex flex-col max-h-[88%] overflow-hidden shadow-xl"
          >
            <div className="pt-3.5 pb-4 px-4 sm:px-5 md:px-6 border-b border-[#EFE6DD] shrink-0">
              <div className="w-10 h-1.5 bg-[#E2D6CA] rounded-full mx-auto mb-3 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg sm:text-xl font-bold text-[#2B2D42] break-words whitespace-normal leading-snug">
                    {title}
                  </h3>
                  {subtitle && (
                    <p className="text-sm text-[#6B7280] mt-1 leading-relaxed break-words whitespace-normal">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="關閉視窗"
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F5EDE4] hover:text-[#2B2D42] shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 md:p-6 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 space-y-5">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
