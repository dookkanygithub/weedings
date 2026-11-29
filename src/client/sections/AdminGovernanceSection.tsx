import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import type { ProductDecisionRecord } from '../../domain/entities';
import { PRODUCT_DECISION_STATUS_LABELS_AR } from '../../domain/stateMachines';
import {
  Alert,
  Button,
  Card,
  DataTable,
  InputField,
  SelectField,
  type TableColumn,
} from '../design-system/components';
import { useAuth } from '../firebase/AuthContext';

export function AdminGovernanceSection() {
  const { firebaseUser, profile, getIdToken } = useAuth();

  const [decisions, setDecisions] = useState<ProductDecisionRecord[]>([]);
  const [tableState, setTableState] = useState<'loading' | 'populated' | 'empty' | 'error'>(
    'empty'
  );
  const [businessIdInput, setBusinessIdInput] = useState('biz_zagazig_royal');
  const [suspensionAction, setSuspensionAction] = useState<'SUSPEND' | 'REACTIVATE'>('SUSPEND');
  const [reasonAr, setReasonAr] = useState(
    'مخالفة شروط الالتزام التعاقدي في الزقازيق - تعليق مؤقت للمراجعة'
  );
  const [disputeBookingId, setDisputeBookingId] = useState('');
  const [disputeResolution, setDisputeResolution] = useState<'RESOLVED_VENDOR' | 'RESOLVED_CUSTOMER'>('RESOLVED_VENDOR');
  const [settlementBizId, setSettlementBizId] = useState('biz_zagazig_royal');
  const [settlementIdInput, setSettlementIdInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'warning' | 'info';
    title: string;
    description?: string;
  } | null>(null);

  const isAdminUser =
    profile?.primaryRole === 'ADMIN' || profile?.primaryRole === 'SUPER_ADMIN';

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const token = await getIdToken();
      if (!token) throw new Error('مطلوب تسجيل الدخول بحساب إداري.');
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(`${data.messageAr || data.error || 'تعذر التنفيذ'} (HTTP ${res.status})`);
      }
      return data;
    },
    [getIdToken]
  );

  const loadDecisions = useCallback(async () => {
    if (!firebaseUser || !isAdminUser) {
      setDecisions([]);
      setTableState('empty');
      return;
    }
    setTableState('loading');
    try {
      const data = await authFetch('/api/v1/admin/decisions');
      const list: ProductDecisionRecord[] = data.decisions || [];
      setDecisions(list);
      setTableState(list.length > 0 ? 'populated' : 'empty');
    } catch {
      setTableState('error');
    }
  }, [firebaseUser, isAdminUser, authFetch]);

  useEffect(() => {
    void loadDecisions();
  }, [loadDecisions]);

  const handleChangeDecisionStatus = async (
    decisionId: string,
    status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED'
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      await authFetch(`/api/v1/admin/decisions/${decisionId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewNotesAr: `تحديث الحالة عبر لوحة الحوكمة إلى ${status}`,
        }),
      });
      setFeedback({
        tone: 'success',
        title: `تم تحديث قرار المنتج إلى ${PRODUCT_DECISION_STATUS_LABELS_AR[status]}`,
        description: `القرار ${decisionId} أصبح بحالة ${status}.`,
      });
      await loadDecisions();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تحديث حالة القرار',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSuspendOrReactivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/v1/admin/businesses/${businessIdInput.trim()}/suspend`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: suspensionAction,
            reasonAr: reasonAr.trim(),
          }),
        }
      );
      setFeedback({
        tone: suspensionAction === 'SUSPEND' ? 'warning' : 'success',
        title:
          suspensionAction === 'SUSPEND'
            ? `تم تعليق النشاط ${businessIdInput} مع حماية الحجوزات المؤكدة`
            : `تمت إعادة تفعيل النشاط ${businessIdInput}`,
        description:
          suspensionAction === 'SUSPEND'
            ? `حجوزات مؤكدة محفوظة: ${res.preservedConfirmedCount ?? 0} · حجوزات متأثرة: ${(res.affectedBookings || []).length} · أقفال محررة: ${res.releasedHoldsCount ?? 0}`
            : 'يمكن للنشاط استقبال الحجوزات والظهور في البحث مجدداً.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تنفيذ إجراء التعليق الإداري',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSweepExpiredHolds = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/admin/holds/sweep-expired', { method: 'POST' });
      setFeedback({
        tone: 'info',
        title: 'تم تنفيذ مسح الأقفال المؤقتة المنتهية',
        description: `عدد الأقفال المحررة: ${res.sweptCount ?? 0}`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر مسح الأقفال المنتهية',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSweepCompletionWindows = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/admin/bookings/sweep-completion-window', {
        method: 'POST',
      });
      setFeedback({
        tone: 'info',
        title: 'تم فحص نوافذ تأكيد إتمام الخدمة (COMPLETION_CONFIRMATION_WINDOW)',
        description: `مكتمل تلقائياً: ${res.autoCompletedCount ?? 0} · محجوب بسبب نزاع مفتوح: ${(res.blockedByDisputeIds || []).length}`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تشغيل مسح نافذة الإتمام',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeBookingId.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await authFetch(`/api/v1/admin/disputes/${disputeBookingId.trim()}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          resolution: disputeResolution,
          notesAr: `قرار إداري بالفصل في النزاع (${disputeResolution})`,
        }),
      });
      setFeedback({
        tone: 'success',
        title: `تم الفصل في نزاع الحجز ${disputeBookingId}`,
        description: `النتيجة: ${disputeResolution}`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر الفصل في النزاع',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSettlement = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/admin/settlements', {
        method: 'POST',
        body: JSON.stringify({
          businessId: settlementBizId.trim(),
          periodStartCairo: '2026-01-01',
          periodEndCairo: '2027-12-31',
          idempotencyKey: `stl_ui_${Date.now()}`,
          notesAr: 'دفعة تسوية تجريبية منفصلة عن إتمام الخدمة',
        }),
      });
      setSettlementIdInput(res.settlement.id);
      setFeedback({
        tone: 'success',
        title: `تم إنشاء دفعة التسوية ${res.settlement.id}`,
        description: `صافي الصرف: ${res.settlement.totalNetEgp} EGP (${res.settlement.mode})`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء دفعة التسوية',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisburseSettlement = async (mode: 'SANDBOX' | 'LIVE') => {
    if (!settlementIdInput.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(
        `/api/v1/admin/settlements/${settlementIdInput.trim()}/disburse`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode,
            idempotencyKey: `disb_ui_${Date.now()}`,
          }),
        }
      );
      setFeedback({
        tone: 'success',
        title: `تم صرف دفعة التسوية ${res.settlement.id} في وضع ${mode}`,
        description: `تم تسجيل ${(res.ledgerEntries || []).length} قيد SETTLEMENT_PAYOUT بالدفتر المالي.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: `رفض صرف التسوية (${mode})`,
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: TableColumn<ProductDecisionRecord>[] = [
    {
      key: 'num',
      header: '#',
      numeric: true,
      render: (r) => <span>{r.decisionNumber ?? '—'}</span>,
    },
    {
      key: 'title',
      header: 'القرار التجاري (10 Decisions)',
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-semibold text-[#1C1917]">{r.titleAr}</div>
          <div className="text-[11px] font-mono text-[#57534E] dir-ltr text-right">
            {r.id} · {r.commercialFeatureKey || r.key}
          </div>
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'النطاق',
      render: (r) => <span className="font-mono text-xs">{r.scopeId}</span>,
    },
    {
      key: 'status',
      header: 'الحالة الحالية',
      render: (r) => {
        const status = r.status ?? 'APPROVED';
        const toneColor =
          status === 'APPROVED'
            ? 'text-[#0F4C3A]'
            : status === 'REJECTED'
              ? 'text-[#B91C1C]'
              : 'text-[#9A7B3E]';
        return (
          <span className={`font-bold text-xs ${toneColor}`}>
            {PRODUCT_DECISION_STATUS_LABELS_AR[status] ?? status} ({status})
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'بوابة التفعيل',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || r.status === 'APPROVED'}
            onClick={() => void handleChangeDecisionStatus(r.id, 'APPROVED')}
          >
            اعتماد
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || r.status === 'UNDER_REVIEW'}
            onClick={() => void handleChangeDecisionStatus(r.id, 'UNDER_REVIEW')}
          >
            مراجعة
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy || r.status === 'REJECTED'}
            onClick={() => void handleChangeDecisionStatus(r.id, 'REJECTED')}
          >
            رفض
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section id="admin-governance" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#9A7B3E]">
            04. الحوكمة، سجل قرارات المنتج (10)، وتعليق الأنشطة
          </p>
          <h2 className="font-display text-3xl font-bold text-[#1C1917]">
            سجل القرارات الإدارية وحماية العقود عند تعليق المورد
          </h2>
          <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
            لا تتفعل أي ميزة تجارية في الإنتاج إلا بعد اعتماد قرارها في{' '}
            <span className="font-mono">PRODUCT DECISIONS REGISTER</span>، كما يضمن تعليق أي
            نشاط الحفاظ على الحجوزات المؤكدة دون إلغاء تلقائي وإحالة الطلبات المعلقة لمراجعة الإدارة.
          </p>
        </div>

        {isAdminUser && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleSweepExpiredHolds()}
              isLoading={busy}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>تحرير الأقفال المنتهية</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleSweepCompletionWindows()}
              isLoading={busy}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>مسح نوافذ الإتمام</span>
            </Button>
          </div>
        )}
      </div>

      {feedback && (
        <Alert
          tone={feedback.tone}
          title={feedback.title}
          description={feedback.description}
        />
      )}

      {!firebaseUser || !isAdminUser ? (
        <Alert
          tone="info"
          title="لوحة مخصصة لمديري المنصة (ADMIN / SUPER_ADMIN)"
          description="سجّل الدخول بحساب مدير النظام لعرض وتعديل حالات سجل القرارات الـ 10 أو تعليق نشاط تجاري."
        />
      ) : (
        <div className="space-y-8">
          <Card className="space-y-4">
            <div className="flex items-center gap-2 text-lg font-bold text-[#1C1917]">
              <ShieldAlert className="w-5 h-5 text-[#0F4C3A]" aria-hidden="true" />
              <span>سجل القرارات التجارية العشرة (PRODUCT DECISIONS REGISTER)</span>
            </div>
            <DataTable
              columns={columns}
              rows={decisions}
              keyExtractor={(r) => r.id}
              state={tableState}
              onRetry={() => void loadDecisions()}
            />
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center gap-2 text-lg font-bold text-[#1C1917]">
              <Ban className="w-5 h-5 text-[#B91C1C]" aria-hidden="true" />
              <span>تعليق أو إعادة تفعيل نشاط تجاري (Vendor Suspension)</span>
            </div>
            <form onSubmit={handleSuspendOrReactivate} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3">
                <InputField
                  label="معرف النشاط التجاري (businessId)"
                  numeric
                  required
                  value={businessIdInput}
                  onChange={(e) => setBusinessIdInput(e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <SelectField
                  label="الإجراء"
                  value={suspensionAction}
                  onChange={(e) =>
                    setSuspensionAction(e.target.value as 'SUSPEND' | 'REACTIVATE')
                  }
                  options={[
                    { value: 'SUSPEND', label: 'تعليق (SUSPEND)' },
                    { value: 'REACTIVATE', label: 'إعادة تفعيل' },
                  ]}
                />
              </div>
              <div className="md:col-span-5">
                <InputField
                  label="السبب الإداري الموثق في AUDIT_LOG"
                  required
                  value={reasonAr}
                  onChange={(e) => setReasonAr(e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <Button
                  type="submit"
                  variant={suspensionAction === 'SUSPEND' ? 'danger' : 'primary'}
                  className="w-full"
                  isLoading={busy}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>تنفيذ</span>
                </Button>
              </div>
            </form>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="space-y-4">
              <div className="text-base font-bold text-[#1C1917]">
                الفصل الإداري في نزاع حجز (Dispute Resolution)
              </div>
              <form onSubmit={handleResolveDispute} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <InputField
                    label="معرف الحجز (bookingId)"
                    numeric
                    required
                    value={disputeBookingId}
                    onChange={(e) => setDisputeBookingId(e.target.value)}
                    placeholder="bkg_..."
                  />
                </div>
                <div className="sm:col-span-4">
                  <SelectField
                    label="قرار الفصل"
                    value={disputeResolution}
                    onChange={(e) => setDisputeResolution(e.target.value as typeof disputeResolution)}
                    options={[
                      { value: 'RESOLVED_VENDOR', label: 'لصالح المورد' },
                      { value: 'RESOLVED_CUSTOMER', label: 'لصالح العميل' },
                    ]}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" className="w-full" isLoading={busy}>
                    حسم النزاع
                  </Button>
                </div>
              </form>
            </Card>

            <Card className="space-y-4">
              <div className="text-base font-bold text-[#1C1917]">
                دفعات التسوية المنفصلة (SUPER_ADMIN · Sandbox Gate)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6">
                  <InputField
                    label="معرف النشاط التجاري"
                    numeric
                    value={settlementBizId}
                    onChange={(e) => setSettlementBizId(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-6">
                  <Button className="w-full" variant="outline" isLoading={busy} onClick={() => void handleCreateSettlement()}>
                    تجميع دفعة تسوية للمكتمل
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6">
                  <InputField
                    label="معرف دفعة التسوية (settlementId)"
                    numeric
                    value={settlementIdInput}
                    onChange={(e) => setSettlementIdInput(e.target.value)}
                    placeholder="stl_..."
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button
                    className="w-full"
                    size="sm"
                    disabled={!settlementIdInput.trim()}
                    isLoading={busy}
                    onClick={() => void handleDisburseSettlement('SANDBOX')}
                  >
                    صرف Sandbox
                  </Button>
                </div>
                <div className="sm:col-span-3">
                  <Button
                    className="w-full"
                    size="sm"
                    variant="danger"
                    disabled={!settlementIdInput.trim()}
                    isLoading={busy}
                    onClick={() => void handleDisburseSettlement('LIVE')}
                  >
                    اختبار LIVE (403)
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}
