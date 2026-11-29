import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type {
  BookingFinancialSummary,
  BookingRecord,
  CommissionRecord,
  FinancialLedgerRecord,
  PaymentRecord,
  RefundRecord,
  SettlementRecord,
} from '../../domain/entities';
import {
  BOOKING_STATUS_LABELS_AR,
  DISPUTE_STATUS_LABELS_AR,
  PAYMENT_STATUS_LABELS_AR,
  REFUND_STATUS_LABELS_AR,
  SETTLEMENT_STATUS_LABELS_AR,
} from '../../domain/stateMachines';
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  InputField,
  SelectField,
  type TableColumn,
} from '../design-system/components';
import { useAuth } from '../firebase/AuthContext';

type FinanceTab = 'payments' | 'ledger' | 'cancellation' | 'completion';

interface BookingFinanceBundle {
  booking: BookingRecord;
  summary: BookingFinancialSummary;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  commission: CommissionRecord | null;
  ledgerEntries: FinancialLedgerRecord[];
}

const LEDGER_ENTRY_LABELS_AR: Record<string, string> = {
  PAYMENT_IN: 'تحصيل إلكتروني وارد',
  GATEWAY_FEE: 'رسوم بوابة الدفع',
  COMMISSION_FEE: 'عمولة المنصة المستحقة',
  REFUND_OUT: 'استرداد صادر للعميل',
  COMMISSION_REVERSAL: 'عكس نسبي للعمولة',
  SETTLEMENT_PAYOUT: 'صرف تسوية للمورد',
  OFF_PLATFORM_DIRECT_RECORD: 'سداد مباشر للمورد خارج المنصة',
  REVERSAL_ENTRY: 'قيد عكسي تصحيحي',
  ADJUSTMENT_ENTRY: 'قيد تسوية مالية',
};

export function FinancialAndCompletionSection() {
  const { firebaseUser, profile, memberships, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<FinanceTab>('payments');

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [manualBookingId, setManualBookingId] = useState('');
  const [bundle, setBundle] = useState<BookingFinanceBundle | null>(null);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    title: string;
    description?: string;
  } | null>(null);

  // Payment forms
  const [intentAmount, setIntentAmount] = useState('4500');
  const [intentMethod, setIntentMethod] = useState<'INSTAPAY' | 'VODAFONE_CASH' | 'CARD' | 'BANK_TRANSFER'>('INSTAPAY');
  const [intentMode, setIntentMode] = useState<'SANDBOX' | 'LIVE'>('SANDBOX');
  const [directAmount, setDirectAmount] = useState('2000');
  const [directMethod, setDirectMethod] = useState<'CASH_BRANCH' | 'BANK_TRANSFER' | 'INSTAPAY' | 'VODAFONE_CASH'>('CASH_BRANCH');
  const [directNotes, setDirectNotes] = useState('دفعة نقدية مسددة مباشرة بمقر القاعة في الزقازيق');

  // Reversal form
  const [reverseEntryId, setReverseEntryId] = useState('');
  const [reverseReason, setReverseReason] = useState('قيد عكسي تصحيحي لفارق تسوية موثق');

  // Cancellation / Reschedule / Refund forms
  const [cancelReasonCat, setCancelReasonCat] = useState<
    'CUSTOMER_CHANGE_MIND' | 'VENDOR_UNAVAILABLE' | 'FORCE_MAJEURE' | 'POLICY_BREACH'
  >('CUSTOMER_CHANGE_MIND');
  const [cancelReasonAr, setCancelReasonAr] = useState('طلب إلغاء وفق السياسة المجمدة في العقد');
  const [rescheduleDate, setRescheduleDate] = useState('2027-07-15');
  const [rescheduleReason, setRescheduleReason] = useState('تعديل موعد الحفل باتفاق العميل والقاعة');
  const [refundPaymentId, setRefundPaymentId] = useState('');
  const [refundAmount, setRefundAmount] = useState('1000');
  const [refundReason, setRefundReason] = useState('استرداد جزئي متفق عليه');

  // Completion & Dispute forms
  const [proofNotesAr, setProofNotesAr] = useState('تم تنفيذ الخدمة بالكامل وتسليم القاعة/التصوير وفق الاتفاق.');
  const [windowHoursOverride, setWindowHoursOverride] = useState('48');
  const [disputeReasonAr, setDisputeReasonAr] = useState('ملاحظة حول بند إضافي قبل إغلاق نافذة إثبات الإتمام.');

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const token = await getIdToken();
      if (!token) throw new Error('يجب تسجيل الدخول أولاً.');
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(`${data.messageAr || data.error || 'فشلت العملية'} (HTTP ${res.status})`);
      }
      return data;
    },
    [getIdToken]
  );

  const loadBookingsList = useCallback(async () => {
    if (!firebaseUser || !profile) {
      setBookings([]);
      setBundle(null);
      return;
    }
    try {
      const ownRes = await authFetch('/api/v1/bookings').catch(() => ({ bookings: [] }));
      const ownBookings: BookingRecord[] = ownRes.bookings || [];
      let bizBookings: BookingRecord[] = [];
      if (memberships.length > 0) {
        const bizRes = await authFetch(
          `/api/v1/bookings?businessId=${encodeURIComponent(memberships[0].businessId)}`
        ).catch(() => ({ bookings: [] }));
        bizBookings = bizRes.bookings || [];
      }
      const mergedMap = new Map<string, BookingRecord>();
      for (const b of [...ownBookings, ...bizBookings]) {
        mergedMap.set(b.id, b);
      }
      const merged = Array.from(mergedMap.values());
      setBookings(merged);
      if (merged.length > 0 && !selectedBookingId) {
        setSelectedBookingId(merged[0].id);
        setManualBookingId(merged[0].id);
      }
    } catch {
      // Silent fallback; user can also enter bookingId manually
    }
  }, [firebaseUser, profile, memberships, authFetch, selectedBookingId]);

  const loadFinanceBundle = useCallback(
    async (targetBookingId: string) => {
      if (!firebaseUser || !targetBookingId.trim()) return;
      setLoading(true);
      try {
        const [bookingRes, summaryRes] = await Promise.all([
          authFetch(`/api/v1/bookings/${encodeURIComponent(targetBookingId.trim())}`),
          authFetch(`/api/v1/bookings/${encodeURIComponent(targetBookingId.trim())}/finance-summary`),
        ]);
        const booking: BookingRecord = bookingRes.booking;
        setBundle({
          booking,
          summary: summaryRes.summary,
          payments: summaryRes.payments || [],
          refunds: summaryRes.refunds || [],
          commission: summaryRes.commission || null,
          ledgerEntries: summaryRes.ledgerEntries || [],
        });

        const capturedOnline = (summaryRes.payments || []).find(
          (p: PaymentRecord) =>
            p.status === 'CAPTURED' && p.settlementChannel !== 'DIRECT_OFF_PLATFORM'
        );
        if (capturedOnline) setRefundPaymentId(capturedOnline.id);
        if ((summaryRes.ledgerEntries || []).length > 0) {
          setReverseEntryId(summaryRes.ledgerEntries[0].id);
        }

        if (
          profile?.primaryRole === 'ADMIN' ||
          profile?.primaryRole === 'SUPER_ADMIN' ||
          memberships.some((m) => m.businessId === booking.businessId)
        ) {
          const stlRes = await authFetch(
            `/api/v1/businesses/${encodeURIComponent(booking.businessId)}/settlements`
          ).catch(() => ({ settlements: [] }));
          setSettlements(stlRes.settlements || []);
        }
      } catch (err) {
        setFeedback({
          tone: 'error',
          title: 'تعذر تحميل البيانات المالية للحجز',
          description: err instanceof Error ? err.message : 'خطأ غير متوقع',
        });
      } finally {
        setLoading(false);
      }
    },
    [firebaseUser, profile, memberships, authFetch]
  );

  useEffect(() => {
    void loadBookingsList();
  }, [loadBookingsList]);

  useEffect(() => {
    if (selectedBookingId) {
      void loadFinanceBundle(selectedBookingId);
    }
  }, [selectedBookingId, loadFinanceBundle]);

  const activeBookingId = bundle?.booking.id || selectedBookingId || manualBookingId;

  const runAction = async (
    label: string,
    fn: () => Promise<{ tone: 'success' | 'warning' | 'info'; title: string; description?: string }>
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await fn();
      setFeedback(outcome);
      if (activeBookingId) await loadFinanceBundle(activeBookingId);
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: `فشل: ${label}`,
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const paymentColumns: TableColumn<PaymentRecord>[] = [
    {
      key: 'id',
      header: 'الدفعة',
      render: (p) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs">{p.id}</div>
          <div className="text-[11px] text-[#57534E]">
            {p.settlementChannel === 'DIRECT_OFF_PLATFORM'
              ? 'مباشر للمورد خارج المنصة'
              : 'إلكتروني عبر المنصة (Sandbox)'}
          </div>
        </div>
      ),
    },
    { key: 'method', header: 'الوسيلة', render: (p) => <span className="text-xs font-semibold">{p.method}</span> },
    { key: 'amount', header: 'المبلغ (EGP)', numeric: true, render: (p) => <span>{p.amountEgp.toLocaleString('en-US')}</span> },
    {
      key: 'status',
      header: 'الحالة',
      render: (p) => (
        <span className="text-xs font-semibold text-[#0F4C3A]">
          {PAYMENT_STATUS_LABELS_AR[p.status] ?? p.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'محاكاة البوابة',
      render: (p) =>
        p.settlementChannel === 'DIRECT_OFF_PLATFORM' ? (
          <span className="text-xs text-[#57534E]">موثق مباشرة</span>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void runAction('عودة العميل من صفحة الدفع', async () => {
                  const res = await authFetch(`/api/v1/payments/${p.id}/client-return`, {
                    method: 'POST',
                  });
                  return {
                    tone: 'warning',
                    title: `تم رصد عودة العميل فقط (confirmed: ${String(res.confirmed)})`,
                    description: res.messageAr,
                  };
                })
              }
            >
              عودة العميل != تأكيد
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() =>
                void runAction('محاكاة Webhook موثق التوقيع', async () => {
                  const whId = `wh_${p.id}`;
                  const res = await authFetch(`/api/v1/payments/${p.id}/sandbox-simulate-webhook`, {
                    method: 'POST',
                    body: JSON.stringify({ webhookEventId: whId, eventStatus: 'CAPTURED' }),
                  });
                  return {
                    tone: res.idempotentReplay ? 'info' : 'success',
                    title: res.idempotentReplay
                      ? 'إعادة إرسال Webhook لم تكرر القيد (Idempotent Replay)'
                      : 'تم تأكيد التحصيل عبر Webhook موثق وتوليد قيود الدفتر',
                    description: `webhookEventId: ${whId} · عدد القيود: ${(res.ledgerEntries || []).length}`,
                  };
                })
              }
            >
              {p.status === 'CAPTURED' ? 'اختبار تكرار Webhook' : 'تأكيد عبر Webhook'}
            </Button>
          </div>
        ),
    },
  ];

  const ledgerColumns: TableColumn<FinancialLedgerRecord>[] = [
    { key: 'id', header: 'رقم القيد', render: (l) => <span className="font-mono text-xs">{l.id}</span> },
    {
      key: 'type',
      header: 'نوع الحركة',
      render: (l) => (
        <div className="space-y-0.5">
          <div className="text-xs font-semibold">{LEDGER_ENTRY_LABELS_AR[l.entryType] ?? l.entryType}</div>
          {l.reversesEntryId && (
            <div className="text-[11px] font-mono text-[#B91C1C]">يعكس القيد: {l.reversesEntryId}</div>
          )}
        </div>
      ),
    },
    {
      key: 'channel',
      header: 'المسار',
      render: (l) => (
        <span className="text-xs text-[#57534E]">
          {l.settlementChannel === 'DIRECT_OFF_PLATFORM' ? 'خارج المنصة' : 'عبر المنصة'}
        </span>
      ),
    },
    {
      key: 'direction',
      header: 'الاتجاه',
      render: (l) => (
        <span className={`text-xs font-bold ${l.direction === 'CREDIT' ? 'text-[#0F4C3A]' : 'text-[#B45309]'}`}>
          {l.direction === 'CREDIT' ? 'دائن (+)' : 'مدين (-)'}
        </span>
      ),
    },
    { key: 'amount', header: 'المبلغ (EGP)', numeric: true, render: (l) => <span>{l.amountEgp.toLocaleString('en-US')}</span> },
    { key: 'reason', header: 'البيان', render: (l) => <span className="text-xs text-[#57534E]">{l.reasonAr || '—'}</span> },
  ];

  const refundColumns: TableColumn<RefundRecord>[] = [
    { key: 'id', header: 'المرجع', render: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: 'type', header: 'النوع', render: (r) => <span className="text-xs font-semibold">{r.refundType === 'FULL' ? 'استرداد كلي' : 'استرداد جزئي'}</span> },
    { key: 'amount', header: 'المبلغ (EGP)', numeric: true, render: (r) => <span>{r.amountEgp.toLocaleString('en-US')}</span> },
    { key: 'status', header: 'الحالة', render: (r) => <span className="text-xs font-semibold">{REFUND_STATUS_LABELS_AR[r.status] ?? r.status}</span> },
    {
      key: 'action',
      header: 'المعالجة',
      render: (r) =>
        r.status === 'REQUESTED' || r.status === 'APPROVED' ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void runAction('تنفيذ الاسترداد في الدفتر', async () => {
                const res = await authFetch(`/api/v1/refunds/${r.id}/process`, {
                  method: 'POST',
                  body: JSON.stringify({
                    decision: 'PROCESSED',
                    idempotencyKey: `proc_${r.id}`,
                  }),
                });
                return {
                  tone: 'success',
                  title: `تم تنفيذ الاسترداد (${res.refund?.amountEgp} EGP) وعكس العمولة نسبياً`,
                };
              })
            }
          >
            تنفيذ الاسترداد
          </Button>
        ) : (
          <span className="text-xs text-[#57534E]">منتهٍ</span>
        ),
    },
  ];

  return (
    <section id="financial-ledger" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#9A7B3E]">
            05. الدفتر المالي المركزي، المدفوعات التجريبية، الإلغاء والتسويات
          </p>
          <h2 className="font-display text-3xl font-bold text-[#1C1917]">
            المدفوعات (Sandbox)، الدفتر المحاسبي غير القابل للتعديل، ونظام إثبات الإتمام
          </h2>
          <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
            فصل تام بين الدفع الإلكتروني عبر المنصة والدفع المباشر للمورد، دفتر قيود تاريخي
            (<span className="font-mono">Append-Only</span>)، تأكيد حصري عبر{' '}
            <span className="font-mono">Webhook</span> موقّع، سياسات إلغاء مجمدة، ونافذة تأكيد الإتمام المحمية ضد النزاعات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => activeBookingId && void loadFinanceBundle(activeBookingId)}
            isLoading={loading}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>تحديث الملخص المالي</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <Alert tone={feedback.tone} title={feedback.title} description={feedback.description} />
      )}

      {!firebaseUser ? (
        <Alert
          tone="info"
          title="بوابة المالية والتسويات تتطلب تسجيل الدخول"
          description="سجّل الدخول بحساب عميل أو مالك نشاط تجاري أو مشرف منصة لاختبار الدفتر المالي والمدفوعات التجريبية وإثبات الإتمام."
        />
      ) : (
        <div className="space-y-6">
          {/* Booking Selector Strip */}
          <Card className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <SelectField
                label="اختيار حجز قائم للمراجعة المالية"
                value={selectedBookingId}
                onChange={(e) => {
                  setSelectedBookingId(e.target.value);
                  setManualBookingId(e.target.value);
                }}
                options={
                  bookings.length > 0
                    ? bookings.map((b) => ({
                        value: b.id,
                        label: `${b.id} — ${BOOKING_STATUS_LABELS_AR[b.status] ?? b.status} (${b.totalEgp} EGP)`,
                      }))
                    : [{ value: '', label: 'لا توجد حجوزات مسجلة بعد — أدخل معرفاً يدوياً' }]
                }
              />
            </div>
            <div className="md:col-span-5">
              <InputField
                label="أو أدخل معرف الحجز (bookingId)"
                numeric
                value={manualBookingId}
                onChange={(e) => setManualBookingId(e.target.value)}
                placeholder="bkg_..."
              />
            </div>
            <div className="md:col-span-2">
              <Button
                className="w-full"
                variant="secondary"
                disabled={!manualBookingId.trim() || loading}
                onClick={() => {
                  setSelectedBookingId(manualBookingId.trim());
                  void loadFinanceBundle(manualBookingId.trim());
                }}
              >
                عرض الملف المالي
              </Button>
            </div>
          </Card>

          {!bundle ? (
            <EmptyState
              title="اختر حجزاً لعرض دفتره المالي وإدارة المدفوعات"
              description="بعد إنشاء حجز من لوحة مشروع الزفاف أو إدخال معرف الحجز هنا، ستظهر تفاصيل التحصيل الإلكتروني والدفع المباشر والقيود التاريخية."
            />
          ) : (
            <div className="space-y-6">
              {/* Financial Summary Strip (Single-level clean metrics) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  { label: 'إجمالي الاتفاق المجمد', val: `${bundle.summary.agreedTotalEgp.toLocaleString('en-US')} EGP` },
                  { label: 'محصل إلكترونياً (المنصة)', val: `${bundle.summary.collectedOnlineEgp.toLocaleString('en-US')} EGP` },
                  { label: 'مسدد مباشرة للمورد (خارج المنصة)', val: `${bundle.summary.paidDirectOffPlatformEgp.toLocaleString('en-US')} EGP` },
                  { label: 'العمولة + رسوم البوابة', val: `${(bundle.summary.commissionEgp + bundle.summary.gatewayFeeEgp).toLocaleString('en-US')} EGP` },
                  { label: 'صافي مستحق للمورد / المتبقي للعميل', val: `${bundle.summary.vendorNetReceivableEgp.toLocaleString('en-US')} / ${bundle.summary.remainingCustomerBalanceEgp.toLocaleString('en-US')} EGP` },
                ].map((metric) => (
                  <div key={metric.label} className="bg-white border border-[#E5E0D8] rounded-xl p-4 space-y-1">
                    <div className="text-xs text-[#57534E]">{metric.label}</div>
                    <div className="text-sm font-bold text-[#1C1917] tabular-nums">{metric.val}</div>
                  </div>
                ))}
              </div>

              {/* Navigation Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-[#E5E0D8] pb-3">
                {[
                  { id: 'payments' as const, label: 'المدفوعات (Sandbox & مباشر)', Icon: CreditCard },
                  { id: 'ledger' as const, label: 'الدفتر المركزي (Append-Only)', Icon: FileSpreadsheet },
                  { id: 'cancellation' as const, label: 'الإلغاء، الجدولة والاسترداد', Icon: CalendarClock },
                  { id: 'completion' as const, label: 'نافذة الإتمام، النزاعات والتسويات', Icon: ShieldCheck },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                      activeTab === id
                        ? 'bg-[#0F4C3A] text-white'
                        : 'bg-[#F3F1ED] text-[#1C1917] hover:bg-[#EAE6DF]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {activeTab === 'payments' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card className="space-y-4">
                      <div className="flex items-center gap-2 text-base font-bold">
                        <CreditCard className="w-5 h-5 text-[#0F4C3A]" aria-hidden="true" />
                        <span>إنشاء جلسة دفع تجريبية (Sandbox Payment Intent)</span>
                      </div>
                      <p className="text-xs text-[#57534E]">
                        لا تُجمع أو تُخزن أي بيانات بطاقات. محاولة إرسال وضع <span className="font-mono">LIVE</span> تُرفض برمجياً ما لم يُعتمد قرار التشغيل الفعلي.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <InputField
                          label="المبلغ (EGP)"
                          numeric
                          type="number"
                          value={intentAmount}
                          onChange={(e) => setIntentAmount(e.target.value)}
                        />
                        <SelectField
                          label="وسيلة الدفع"
                          value={intentMethod}
                          onChange={(e) => setIntentMethod(e.target.value as typeof intentMethod)}
                          options={[
                            { value: 'INSTAPAY', label: 'InstaPay' },
                            { value: 'VODAFONE_CASH', label: 'Vodafone Cash' },
                            { value: 'CARD', label: 'بطاقة (بوابة Sandbox)' },
                            { value: 'BANK_TRANSFER', label: 'تحويل بنكي' },
                          ]}
                        />
                        <SelectField
                          label="الوضع"
                          value={intentMode}
                          onChange={(e) => setIntentMode(e.target.value as 'SANDBOX' | 'LIVE')}
                          options={[
                            { value: 'SANDBOX', label: 'SANDBOX (تجريبي)' },
                            { value: 'LIVE', label: 'LIVE (محظور قبل القرار)' },
                          ]}
                        />
                      </div>
                      <Button
                        isLoading={busy}
                        onClick={() =>
                          void runAction('إنشاء نية دفع تجريبية', async () => {
                            const idem = `idem_pay_${Date.now()}`;
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/payments/sandbox-intent`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  amountEgp: Number(intentAmount),
                                  method: intentMethod,
                                  mode: intentMode,
                                  idempotencyKey: idem,
                                }),
                              }
                            );
                            return {
                              tone: 'success',
                              title: `تم إنشاء نية الدفع (${res.payment.id}) بحالة PENDING`,
                              description: res.sandboxInstructionsAr,
                            };
                          })
                        }
                      >
                        إنشاء نية دفع عبر البوابة التجريبية
                      </Button>
                    </Card>

                    <Card className="space-y-4">
                      <div className="flex items-center gap-2 text-base font-bold">
                        <Wallet className="w-5 h-5 text-[#9A7B3E]" aria-hidden="true" />
                        <span>توثيق سداد مباشر للمورد خارج المنصة</span>
                      </div>
                      <p className="text-xs text-[#57534E]">
                        يُخصم من رصيد العميل المتبقي ويُفصل محاسبياً عن المحصّل إلكترونياً فلا يدخل في تسويات المنصة أو عمولات البوابة.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <InputField
                          label="المبلغ المسدد مباشرة (EGP)"
                          numeric
                          type="number"
                          value={directAmount}
                          onChange={(e) => setDirectAmount(e.target.value)}
                        />
                        <SelectField
                          label="وسيلة السداد المباشر"
                          value={directMethod}
                          onChange={(e) => setDirectMethod(e.target.value as typeof directMethod)}
                          options={[
                            { value: 'CASH_BRANCH', label: 'نقدي بالفرع' },
                            { value: 'INSTAPAY', label: 'InstaPay مباشر للمورد' },
                            { value: 'VODAFONE_CASH', label: 'محفظة المورد' },
                            { value: 'BANK_TRANSFER', label: 'تحويل مباشر للمورد' },
                          ]}
                        />
                      </div>
                      <InputField
                        label="ملاحظة التوثيق المحاسبي"
                        value={directNotes}
                        onChange={(e) => setDirectNotes(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        isLoading={busy}
                        onClick={() =>
                          void runAction('توثيق سداد مباشر خارج المنصة', async () => {
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/payments/direct-record`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  amountEgp: Number(directAmount),
                                  method: directMethod,
                                  idempotencyKey: `off_${Date.now()}`,
                                  notesAr: directNotes,
                                }),
                              }
                            );
                            return {
                              tone: 'success',
                              title: `تم تسجيل السداد المباشر (${res.payment.amountEgp} EGP) خارج المنصة`,
                              description: `نوع القيد: ${res.ledgerEntry.entryType}`,
                            };
                          })
                        }
                      >
                        تسجيل الدفع المباشر (للمورد/الإدارة)
                      </Button>
                    </Card>
                  </div>

                  <Card className="space-y-3">
                    <h3 className="text-base font-bold">سجل الدفعات لهذا الحجز</h3>
                    <DataTable
                      columns={paymentColumns}
                      rows={bundle.payments}
                      keyExtractor={(p) => p.id}
                      state={bundle.payments.length > 0 ? 'populated' : 'empty'}
                    />
                  </Card>
                </div>
              )}

              {activeTab === 'ledger' && (
                <div className="space-y-6">
                  <Card className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold">حماية سجل FINANCIAL_LEDGER (Append-Only)</h3>
                        <p className="text-xs text-[#57534E]">
                          ممنوع تعديل أو حذف أي قيد مالي تاريخي. أي تصحيح يتم عبر قيد عكسي مرتبط برقم القيد الأصلي.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || bundle.ledgerEntries.length === 0}
                        onClick={() =>
                          void runAction('اختبار منع حذف قيد الدفتر المالي', async () => {
                            const targetId = bundle.ledgerEntries[0].id;
                            const token = await getIdToken();
                            const res = await fetch(`/api/v1/finance/ledger/${targetId}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            const data = await res.json();
                            return {
                              tone: res.status === 403 ? 'success' : 'warning',
                              title: `رد الحارس الأمني على محاولة DELETE: HTTP ${res.status}`,
                              description: data.messageAr,
                            };
                          })
                        }
                      >
                        <Ban className="w-4 h-4" aria-hidden="true" />
                        <span>اختبار منع الحذف (DELETE 403)</span>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-2 border-t border-[#E5E0D8]">
                      <div className="md:col-span-4">
                        <InputField
                          label="رقم القيد المراد عكسه (SUPER_ADMIN)"
                          numeric
                          value={reverseEntryId}
                          onChange={(e) => setReverseEntryId(e.target.value)}
                        />
                      </div>
                      <div className="md:col-span-5">
                        <InputField
                          label="سبب القيد العكسي الموثق"
                          value={reverseReason}
                          onChange={(e) => setReverseReason(e.target.value)}
                        />
                      </div>
                      <div className="md:col-span-3">
                        <Button
                          className="w-full"
                          variant="danger"
                          isLoading={busy}
                          disabled={!reverseEntryId.trim()}
                          onClick={() =>
                            void runAction('إصدار قيد عكسي في الدفتر', async () => {
                              const res = await authFetch(
                                `/api/v1/businesses/${bundle.booking.businessId}/finance/ledger/reverse`,
                                {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    originalEntryId: reverseEntryId.trim(),
                                    reasonAr: reverseReason,
                                    idempotencyKey: `rev_${Date.now()}`,
                                  }),
                                }
                              );
                              return {
                                tone: 'success',
                                title: `تم إنشاء القيد العكسي ${res.entry.id}`,
                                description: `يعكس القيد الأصلي ${res.entry.reversesEntryId}`,
                              };
                            })
                          }
                        >
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          <span>إنشاء قيد عكسي</span>
                        </Button>
                      </div>
                    </div>
                  </Card>

                  <DataTable
                    columns={ledgerColumns}
                    rows={bundle.ledgerEntries}
                    keyExtractor={(l) => l.id}
                    state={bundle.ledgerEntries.length > 0 ? 'populated' : 'empty'}
                  />
                </div>
              )}

              {activeTab === 'cancellation' && (
                <div className="space-y-6">
                  {bundle.booking.agreementSnapshot?.cancellationPolicy && (
                    <Alert
                      tone="info"
                      title={`السياسة المجمدة بالعقد (${bundle.booking.agreementSnapshot.cancellationPolicy.category})`}
                      description={bundle.booking.agreementSnapshot.cancellationPolicy.summaryAr}
                    />
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">إلغاء الحجز وفق السياسة</h3>
                      <SelectField
                        label="السبب والطرف المسؤول"
                        value={cancelReasonCat}
                        onChange={(e) => setCancelReasonCat(e.target.value as typeof cancelReasonCat)}
                        options={[
                          { value: 'CUSTOMER_CHANGE_MIND', label: 'تغيير رغبة العميل (حسب الشرائح الزمنية)' },
                          { value: 'VENDOR_UNAVAILABLE', label: 'تعذر المورد (استرداد كامل للعميل)' },
                          { value: 'FORCE_MAJEURE', label: 'قوة قاهرة' },
                          { value: 'POLICY_BREACH', label: 'مخالفة شروط الاتفاق' },
                        ]}
                      />
                      <InputField
                        label="بيان الإلغاء"
                        value={cancelReasonAr}
                        onChange={(e) => setCancelReasonAr(e.target.value)}
                      />
                      <Button
                        variant="danger"
                        isLoading={busy}
                        onClick={() =>
                          void runAction('إلغاء الحجز بالسياسة', async () => {
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/cancel`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  reasonCategory: cancelReasonCat,
                                  reasonAr: cancelReasonAr,
                                  idempotencyKey: `can_${Date.now()}`,
                                }),
                              }
                            );
                            return {
                              tone: 'warning',
                              title: `تم إلغاء الحجز بنسبة استرداد ${res.cancellationEvaluation.refundPercent}%`,
                              description: res.cancellationEvaluation.policyRuleAppliedAr,
                            };
                          })
                        }
                      >
                        تنفيذ الإلغاء وحساب الاسترداد
                      </Button>
                    </Card>

                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">إعادة الجدولة مع إعادة فحص التوافر</h3>
                      <InputField
                        label="التاريخ الجديد (Africa/Cairo)"
                        type="date"
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                      />
                      <InputField
                        label="سبب إعادة الجدولة"
                        value={rescheduleReason}
                        onChange={(e) => setRescheduleReason(e.target.value)}
                      />
                      <Button
                        variant="outline"
                        isLoading={busy}
                        onClick={() =>
                          void runAction('إعادة جدولة الحجز', async () => {
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/reschedule`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  newDateCairo: rescheduleDate,
                                  newStartTimeCairo: '19:00',
                                  reasonAr: rescheduleReason,
                                }),
                              }
                            );
                            return {
                              tone: 'success',
                              title: `تمت إعادة الجدولة إلى ${rescheduleDate} (عدد مرات التعديل: ${res.booking.rescheduleCount})`,
                            };
                          })
                        }
                      >
                        <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
                        <span>إعادة جدولة الموعد</span>
                      </Button>
                    </Card>

                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">طلب استرداد جزئي أو كلي</h3>
                      <InputField
                        label="معرف الدفعة الإلكترونية (paymentId)"
                        numeric
                        value={refundPaymentId}
                        onChange={(e) => setRefundPaymentId(e.target.value)}
                      />
                      <InputField
                        label="مبلغ الاسترداد (EGP)"
                        numeric
                        type="number"
                        value={refundAmount}
                        onChange={(e) => setRefundAmount(e.target.value)}
                      />
                      <InputField
                        label="سبب الاسترداد"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        isLoading={busy}
                        disabled={!refundPaymentId.trim()}
                        onClick={() =>
                          void runAction('تقديم طلب استرداد', async () => {
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/refunds`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  paymentId: refundPaymentId.trim(),
                                  amountEgp: Number(refundAmount),
                                  reasonAr: refundReason,
                                  idempotencyKey: `reqref_${Date.now()}`,
                                }),
                              }
                            );
                            return {
                              tone: 'info',
                              title: `تم إنشاء طلب استرداد (${res.refund.refundType}) بمبلغ ${res.refund.amountEgp} EGP`,
                            };
                          })
                        }
                      >
                        تقديم طلب الاسترداد
                      </Button>
                    </Card>
                  </div>

                  <Card className="space-y-3">
                    <h3 className="text-base font-bold">سجل الاستردادات (Refunds)</h3>
                    <DataTable
                      columns={refundColumns}
                      rows={bundle.refunds}
                      keyExtractor={(r) => r.id}
                      state={bundle.refunds.length > 0 ? 'populated' : 'empty'}
                    />
                  </Card>
                </div>
              )}

              {activeTab === 'completion' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">1. تسليم إثبات إتمام الخدمة (المورد)</h3>
                      <p className="text-xs text-[#57534E]">
                        يفتح نافذة تأكيد العميل (<span className="font-mono">COMPLETION_CONFIRMATION_WINDOW</span>) دون صرف تلقائي للتسوية.
                      </p>
                      <InputField
                        label="مدة النافذة بالساعات"
                        numeric
                        type="number"
                        value={windowHoursOverride}
                        onChange={(e) => setWindowHoursOverride(e.target.value)}
                      />
                      <InputField
                        label="ملاحظات وإثبات التنفيذ"
                        value={proofNotesAr}
                        onChange={(e) => setProofNotesAr(e.target.value)}
                      />
                      <Button
                        isLoading={busy}
                        onClick={() =>
                          void runAction('تسليم إثبات الإتمام', async () => {
                            const res = await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/completion/vendor-submit`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  proofNotesAr,
                                  windowHoursOverride: Number(windowHoursOverride),
                                }),
                              }
                            );
                            return {
                              tone: 'success',
                              title: 'تم فتح نافذة تأكيد الإتمام للعميل',
                              description: `تغلق النافذة في: ${res.booking.completionProof?.windowClosesAt}`,
                            };
                          })
                        }
                      >
                        تقديم إثبات الإتمام
                      </Button>
                    </Card>

                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">2. تأكيد العميل للإتمام</h3>
                      <p className="text-xs text-[#57534E]">
                        حالة النافذة الحالية:{' '}
                        <span className="font-mono font-bold">
                          {bundle.booking.completionProof?.status ?? 'NOT_SUBMITTED'}
                        </span>
                      </p>
                      <p className="text-xs text-[#57534E]">
                        حالة النزاع:{' '}
                        <span className="font-bold">
                          {DISPUTE_STATUS_LABELS_AR[bundle.booking.disputeStatus ?? 'NONE']}
                        </span>
                      </p>
                      <Button
                        variant="primary"
                        isLoading={busy}
                        onClick={() =>
                          void runAction('تأكيد إتمام الخدمة', async () => {
                            await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/completion/customer-confirm`,
                              {
                                method: 'POST',
                                body: JSON.stringify({ notesAr: 'تم استلام الخدمة بحالة ممتازة.' }),
                              }
                            );
                            return {
                              tone: 'success',
                              title: 'تم تأكيد الإتمام (COMPLETED) وفتح باب التقييم الموثق دون صرف تسوية تلقائي',
                            };
                          })
                        }
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>تأكيد استلام الخدمة (العميل)</span>
                      </Button>
                    </Card>

                    <Card className="space-y-3">
                      <h3 className="text-base font-bold">3. فتح شكوى / نزاع (يوقف الإتمام التلقائي)</h3>
                      <InputField
                        label="سبب الشكوى / النزاع"
                        value={disputeReasonAr}
                        onChange={(e) => setDisputeReasonAr(e.target.value)}
                      />
                      <Button
                        variant="danger"
                        isLoading={busy}
                        onClick={() =>
                          void runAction('فتح نزاع على الحجز', async () => {
                            await authFetch(
                              `/api/v1/bookings/${bundle.booking.id}/disputes`,
                              {
                                method: 'POST',
                                body: JSON.stringify({ reasonAr: disputeReasonAr }),
                              }
                            );
                            return {
                              tone: 'warning',
                              title: 'تم تجميد الحجز في حالة نزاع (DISPUTED)',
                              description: 'لن يُغلق الحجز تلقائياً عند انتهاء نافذة التأكيد حتى تفصل الإدارة في النزاع.',
                            };
                          })
                        }
                      >
                        <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                        <span>فتح نزاع وتجميد الإتمام التلقائي</span>
                      </Button>
                    </Card>
                  </div>

                  <Card className="space-y-3">
                    <h3 className="text-base font-bold">دفعات التسوية للنشاط (منفصلة عن الإتمام)</h3>
                    <DataTable
                      columns={[
                        { key: 'id', header: 'الدفعة', render: (s) => <span className="font-mono text-xs">{s.id}</span> },
                        { key: 'period', header: 'الفترة', render: (s) => <span className="font-mono text-xs">{s.periodStartCairo} ← {s.periodEndCairo}</span> },
                        { key: 'net', header: 'الصافي (EGP)', numeric: true, render: (s) => <span>{s.totalNetEgp.toLocaleString('en-US')}</span> },
                        { key: 'status', header: 'الحالة', render: (s) => <span className="text-xs font-bold">{SETTLEMENT_STATUS_LABELS_AR[s.status] ?? s.status}</span> },
                      ]}
                      rows={settlements}
                      keyExtractor={(s) => s.id}
                      state={settlements.length > 0 ? 'populated' : 'empty'}
                    />
                  </Card>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
