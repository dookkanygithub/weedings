import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarHeart,
  CheckCircle2,
  FileText,
  Lock,
  Phone,
  ShieldAlert,
  Star,
  Unlock,
} from 'lucide-react';
import {
  CATEGORY_LABELS_AR,
  formatEgp,
  PLATFORM_DEFAULTS,
  RESPONSIBILITY_PARTY_LABELS,
  SUPPORTED_LOCATIONS,
} from '../../domain/constants';
import type {
  AddOnRecord,
  BookingAdjustmentRecord,
  BookingRecord,
  EventRecord,
  ListingRecord,
  NotificationRecord,
  PackageRecord,
  PackageVersionRecord,
  QuotationRecord,
  ResourceHoldRecord,
  ResourceRecord,
} from '../../domain/entities';
import {
  ADJUSTMENT_STATUS_LABELS_AR,
  BOOKING_STATUS_LABELS_AR,
  QUOTATION_STATUS_LABELS_AR,
} from '../../domain/stateMachines';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  InputField,
  LoadingSkeleton,
  SelectField,
} from '../design-system/components';
import { useAuth } from '../firebase/AuthContext';

interface EventDashboardPayload {
  event: EventRecord;
  summary: {
    bookingsCount: number;
    confirmedCount: number;
    pendingCount: number;
    adminReviewRequiredCount: number;
    totalBudgetEgp: number;
    totalPaidEgp: number;
    remainingBalanceEgp: number;
  };
  bookings: BookingRecord[];
}

interface SearchListingItem {
  listing: ListingRecord;
  businessTradeNameAr: string;
}

interface ListingDetailsForBooking {
  listing: ListingRecord;
  packages: {
    package: PackageRecord;
    currentVersion: PackageVersionRecord | null;
    addOns: { addOn: AddOnRecord }[];
  }[];
  resources: ResourceRecord[];
}

interface ContactGateResponse {
  revealed: boolean;
  bookingStatus: string;
  vendorPhoneMasked?: string;
  customerPhoneMasked?: string;
  vendorPhonePublic?: string | null;
  customerDisplayName?: string | null;
  customerPhoneNumber?: string | null;
  messageAr?: string;
}

const EVENT_TYPE_OPTIONS = [
  { value: 'WEDDING', label: 'حفل زفاف' },
  { value: 'ENGAGEMENT', label: 'حفل خطوبة' },
  { value: 'KATB_KETAB', label: 'عقد قران (كتب كتاب)' },
  { value: 'HENNA', label: 'ليلة حنة' },
  { value: 'OTHER', label: 'مناسبة أخرى' },
];

const ADJUSTMENT_TYPE_OPTIONS = [
  { value: 'EXTRA_GUESTS', label: 'تعديل عدد المعازيم' },
  { value: 'SCHEDULE_CHANGE', label: 'تغيير الموعد أو التوقيت' },
  { value: 'RESOURCE_CHANGE', label: 'تغيير المورد / القاعة' },
  { value: 'ADD_ON_ADDED', label: 'إضافة خدمة تكميلية' },
  { value: 'HOURS_EXTENSION', label: 'تمديد ساعات الفعالية' },
  { value: 'DISCOUNT', label: 'تخفيض متفق عليه' },
];

export function WeddingDashboardSection() {
  const { firebaseUser, getIdToken } = useAuth();

  const [events, setEvents] = useState<EventRecord[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [dashboard, setDashboard] = useState<EventDashboardPayload | null>(null);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'warning' | 'info';
    title: string;
    description?: string;
  } | null>(null);

  // Create Event form
  const [eventTitleAr, setEventTitleAr] = useState('فرح الزقازيق الكبير');
  const [eventType, setEventType] = useState('WEDDING');
  const [eventDateCairo, setEventDateCairo] = useState('2026-12-22');
  const [eventGuests, setEventGuests] = useState('250');

  // Direct booking & atomic hold state
  const [listings, setListings] = useState<SearchListingItem[]>([]);
  const [selectedListingId, setSelectedListingId] = useState('');
  const [listingDetails, setListingDetails] = useState<ListingDetailsForBooking | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [selectedResourceId, setSelectedResourceId] = useState('');
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  const [bookingDateCairo, setBookingDateCairo] = useState('2026-12-22');
  const [startTimeCairo, setStartTimeCairo] = useState('18:00');
  const [bookingGuestCount, setBookingGuestCount] = useState('200');
  const [activeHold, setActiveHold] = useState<ResourceHoldRecord | null>(null);

  // Quotation request & vendor reply state
  const [quoteNotesAr, setQuoteNotesAr] = useState(
    'طلب عرض سعر مخصص يشمل ديكور إضافي وتصوير خارجي بالزقازيق'
  );
  const [vendorQuotePrice, setVendorQuotePrice] = useState('22000');
  const [vendorQuoteNotes, setVendorQuoteNotes] = useState('عرض سعر شامل التجهيز الكامل');

  // Booking inspection / adjustments / contact / review state
  const [inspectedBookingId, setInspectedBookingId] = useState<string | null>(null);
  const [bookingAdjustments, setBookingAdjustments] = useState<
    Record<string, BookingAdjustmentRecord[]>
  >({});
  const [adjType, setAdjType] = useState('EXTRA_GUESTS');
  const [adjDeltaEgp, setAdjDeltaEgp] = useState('2500');
  const [adjNewDate, setAdjNewDate] = useState('');
  const [adjReasonAr, setAdjReasonAr] = useState('إضافة 40 ضيف إضافي بناءً على طلب العروسين');

  const [contactResults, setContactResults] = useState<Record<string, ContactGateResponse>>({});
  const [reviewRating, setReviewRating] = useState('5');
  const [reviewCommentAr, setReviewCommentAr] = useState(
    'خدمة ممتازة والتزام تام بمواعيد الزقازيق والاتفاق المجمد.'
  );
  const [actionBusy, setActionBusy] = useState(false);

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const token = await getIdToken();
      if (!token) {
        throw new Error('يجب تسجيل الدخول أولاً لتنفيذ هذا الإجراء.');
      }
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          `${data.messageAr || data.error || 'تعذر تنفيذ الطلب'} (HTTP ${res.status})`
        );
      }
      return data;
    },
    [getIdToken]
  );

  const loadCatalogListings = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/search?governorateId=gov_sharqia');
      const data = await res.json();
      const items: SearchListingItem[] = data.items || [];
      setListings(items);
      if (items.length > 0 && !selectedListingId) {
        setSelectedListingId(items[0].listing.id);
      }
    } catch {
      // ignore public search preload failures
    }
  }, [selectedListingId]);

  const loadSelectedListingDetails = useCallback(async (listingId: string) => {
    if (!listingId) {
      setListingDetails(null);
      return;
    }
    try {
      const res = await fetch(`/api/v1/listings/${listingId}/details`);
      if (!res.ok) return;
      const data: ListingDetailsForBooking = await res.json();
      setListingDetails(data);
      setSelectedPackageId(data.packages?.[0]?.package.id ?? '');
      setSelectedResourceId(data.resources?.[0]?.id ?? '');
      setSelectedAddOnIds([]);
    } catch {
      // ignore
    }
  }, []);

  const refreshUserWorkspace = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingDashboard(true);
    try {
      const [eventsData, quotesData, notifData] = await Promise.all([
        authFetch('/api/v1/events'),
        authFetch('/api/v1/quotations'),
        authFetch('/api/v1/notifications'),
      ]);
      const loadedEvents: EventRecord[] = eventsData.events || [];
      setEvents(loadedEvents);
      setQuotations(quotesData.quotations || []);
      setNotifications(notifData.notifications || []);
      setUnreadNotifications(notifData.unreadCount || 0);

      const activeId =
        selectedEventId && loadedEvents.some((e) => e.id === selectedEventId)
          ? selectedEventId
          : (loadedEvents[0]?.id ?? '');
      if (activeId) {
        setSelectedEventId(activeId);
        const dash = await authFetch(`/api/v1/events/${activeId}/dashboard`);
        setDashboard(dash);
      } else {
        setDashboard(null);
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تحميل لوحة مشروع الزفاف',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setLoadingDashboard(false);
    }
  }, [firebaseUser, authFetch, selectedEventId]);

  useEffect(() => {
    void loadCatalogListings();
  }, [loadCatalogListings]);

  useEffect(() => {
    if (selectedListingId) {
      void loadSelectedListingDetails(selectedListingId);
    }
  }, [selectedListingId, loadSelectedListingDetails]);

  useEffect(() => {
    if (firebaseUser) {
      void refreshUserWorkspace();
    } else {
      setEvents([]);
      setDashboard(null);
      setQuotations([]);
      setNotifications([]);
    }
  }, [firebaseUser, refreshUserWorkspace]);

  const handleSelectEvent = async (eventId: string) => {
    setSelectedEventId(eventId);
    if (!eventId) {
      setDashboard(null);
      return;
    }
    setLoadingDashboard(true);
    try {
      const dash = await authFetch(`/api/v1/events/${eventId}/dashboard`);
      setDashboard(dash);
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تحميل تفاصيل المناسبة',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setLoadingDashboard(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/events', {
        method: 'POST',
        body: JSON.stringify({
          titleAr: eventTitleAr.trim(),
          eventType,
          eventDateCairo,
          governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
          cityId: PLATFORM_DEFAULTS.defaultCityId,
          estimatedGuests: Number(eventGuests) || 200,
        }),
      });
      setSelectedEventId(res.event.id);
      setFeedback({
        tone: 'success',
        title: 'تم إنشاء مشروع المناسبة (EVENT)',
        description: `تم ربط المناسبة "${res.event.titleAr}" ويمكنك الآن ربط عدة حجوزات مستقلة بها.`,
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء المناسبة',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcquireHold = async () => {
    if (!selectedResourceId) {
      setFeedback({
        tone: 'warning',
        title: 'اختر مورداً أولاً',
        description: 'يتطلب القفل المؤقت الذري اختيار قاعة أو مصور أو فريق متاح.',
      });
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/holds', {
        method: 'POST',
        body: JSON.stringify({
          resourceId: selectedResourceId,
          dateCairo: bookingDateCairo,
          startTimeCairo,
          ttlMinutes: 15,
          guestCount: Number(bookingGuestCount) || undefined,
          idempotencyKey: `hold_${selectedResourceId}_${bookingDateCairo}_${Date.now()}`,
        }),
      });
      setActiveHold(res.hold);
      setFeedback({
        tone: 'success',
        title: 'تم حجز الموعد مؤقتاً عبر قفل ذري (RESOURCE_HOLD)',
        description: `رقم القفل: ${res.hold.id} · ينتهي في ${res.hold.expiresAt}`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'فشل القفل المؤقت الذري',
        description: err instanceof Error ? err.message : 'تضارب في الموعد',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleReleaseHold = async () => {
    if (!activeHold) return;
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/holds/${activeHold.id}/release`, { method: 'POST' });
      setActiveHold(null);
      setFeedback({
        tone: 'info',
        title: 'تم تحرير القفل المؤقت',
        description: 'الموعد متاح الآن للحجز مجدداً.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تحرير القفل',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDirectBooking = async () => {
    if (!selectedEventId || !selectedPackageId || !listingDetails) {
      setFeedback({
        tone: 'warning',
        title: 'بيانات ناقصة للحجز المباشر',
        description: 'يرجى تحديد المناسبة (EVENT) والعرض والباقة المعتمدة.',
      });
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/bookings/direct', {
        method: 'POST',
        body: JSON.stringify({
          eventId: selectedEventId,
          listingId: listingDetails.listing.id,
          packageId: selectedPackageId,
          resourceId: selectedResourceId || undefined,
          holdId: activeHold?.id,
          dateCairo: bookingDateCairo,
          startTimeCairo,
          guestCount: Number(bookingGuestCount) || undefined,
          selectedAddOns: selectedAddOnIds.map((addOnId) => ({ addOnId, quantity: 1 })),
          idempotencyKey: `direct_${selectedEventId}_${selectedPackageId}_${Date.now()}`,
        }),
      });
      setActiveHold(null);
      setFeedback({
        tone: 'success',
        title: 'تم إنشاء الحجز المباشر مع تجميد نسخة الاتفاق (Snapshot)',
        description: `رقم الحجز: ${res.booking.id} · الإجمالي: ${formatEgp(res.booking.totalEgp)}`,
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إتمام الحجز المباشر',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestQuotation = async () => {
    if (!selectedEventId || !listingDetails) {
      setFeedback({
        tone: 'warning',
        title: 'اختر مناسبة وعرضاً أولاً',
      });
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/quotations', {
        method: 'POST',
        body: JSON.stringify({
          eventId: selectedEventId,
          businessId: listingDetails.listing.businessId,
          listingId: listingDetails.listing.id,
          resourceId: selectedResourceId || undefined,
          dateCairo: bookingDateCairo,
          startTimeCairo,
          guestCount: Number(bookingGuestCount) || undefined,
          requestedNotesAr: quoteNotesAr.trim(),
        }),
      });
      setFeedback({
        tone: 'success',
        title: 'تم إرسال طلب عرض السعر المخصص (QUOTATION)',
        description: `رقم الطلب: ${res.quotation.id} · الحالة: ${QUOTATION_STATUS_LABELS_AR[res.quotation.status as keyof typeof QUOTATION_STATUS_LABELS_AR] ?? res.quotation.status}`,
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إرسال طلب عرض السعر',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleVendorReplyQuote = async (quotationId: string) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/quotations/${quotationId}/quote`, {
        method: 'PATCH',
        body: JSON.stringify({
          quotedTotalEgp: Number(vendorQuotePrice) || 15000,
          validUntilCairo: '2026-12-30T23:59:59+02:00',
          notesAr: vendorQuoteNotes,
        }),
      });
      setFeedback({
        tone: 'success',
        title: 'تم إرسال عرض السعر للعميل (SENT)',
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تسعير الطلب',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcceptQuotation = async (quotationId: string) => {
    if (!selectedEventId) return;
    setActionBusy(true);
    try {
      const res = await authFetch(`/api/v1/quotations/${quotationId}/accept`, {
        method: 'POST',
        body: JSON.stringify({
          eventId: selectedEventId,
          idempotencyKey: `quote_accept_${quotationId}_${Date.now()}`,
        }),
      });
      setFeedback({
        tone: 'success',
        title: 'تم قبول عرض السعر وتحويله إلى حجز مستقل',
        description: `رقم الحجز الناتج: ${res.booking.id} · الإجمالي: ${formatEgp(res.booking.totalEgp)}`,
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر قبول عرض السعر',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleTransitionBooking = async (bookingId: string, status: string, reasonAr: string) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/bookings/${bookingId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reasonAr }),
      });
      setFeedback({
        tone: 'success',
        title: `تم تحديث حالة الحجز إلى ${BOOKING_STATUS_LABELS_AR[status as keyof typeof BOOKING_STATUS_LABELS_AR] ?? status}`,
      });
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'رفض انتقال الحالة (State Machine)',
        description: err instanceof Error ? err.message : 'انتقال غير مسموح',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleTestSnapshotImmutable = async (bookingId: string) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/bookings/${bookingId}/snapshot`, {
        method: 'PATCH',
        body: JSON.stringify({ pricing: { totalEgp: 1 } }),
      });
    } catch (err) {
      setFeedback({
        tone: 'info',
        title: 'حماية نسخة الاتفاق المجمدة تعمل بنجاح',
        description: err instanceof Error ? err.message : '403 IMMUTABLE_AGREEMENT_SNAPSHOT',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const loadAdjustments = async (bookingId: string) => {
    try {
      const res = await authFetch(`/api/v1/bookings/${bookingId}/adjustments`);
      setBookingAdjustments((prev) => ({ ...prev, [bookingId]: res.adjustments || [] }));
    } catch {
      // ignore
    }
  };

  const handleCreateAdjustment = async (bookingId: string) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/bookings/${bookingId}/adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          adjustmentType: adjType,
          amountDeltaEgp: Number(adjDeltaEgp) || 0,
          reasonAr: adjReasonAr.trim(),
          proposedChanges: adjNewDate ? { newEventDateCairo: adjNewDate } : undefined,
        }),
      });
      setFeedback({
        tone: 'success',
        title: 'تم تسجيل طلب تعديل الحجز (BOOKING_ADJUSTMENT)',
        description: 'بانتظار موافقة الطرف الآخر وتحديث التوافر عند الاعتماد.',
      });
      await loadAdjustments(bookingId);
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر طلب التعديل',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRespondAdjustment = async (
    bookingId: string,
    adjustmentId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/bookings/${bookingId}/adjustments/${adjustmentId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setFeedback({
        tone: decision === 'APPROVED' ? 'success' : 'info',
        title:
          decision === 'APPROVED'
            ? 'تم اعتماد التعديل وتحديث الحجز مع بقاء الـ Snapshot مجمداً'
            : 'تم رفض طلب التعديل',
      });
      await loadAdjustments(bookingId);
      await refreshUserWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر البت في طلب التعديل',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleCheckContactGate = async (bookingId: string) => {
    setActionBusy(true);
    try {
      const res: ContactGateResponse = await authFetch(`/api/v1/bookings/${bookingId}/contact`);
      setContactResults((prev) => ({ ...prev, [bookingId]: res }));
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر فحص بوابة التواصل',
        description: err instanceof Error ? err.message : 'خطأ غير متوقع',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitReview = async (bookingId: string) => {
    setActionBusy(true);
    try {
      await authFetch(`/api/v1/bookings/${bookingId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          rating: Number(reviewRating) || 5,
          commentAr: reviewCommentAr.trim(),
        }),
      });
      setFeedback({
        tone: 'success',
        title: 'تم نشر التقييم الموثق بعد إتمام الحجز',
      });
    } catch (err) {
      setFeedback({
        tone: 'warning',
        title: 'بوابة التقييمات رفضت الطلب',
        description: err instanceof Error ? err.message : 'مطلوب حالة COMPLETED',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    try {
      await authFetch(`/api/v1/notifications/${notificationId}/read`, { method: 'PATCH' });
      await refreshUserWorkspace();
    } catch {
      // ignore
    }
  };

  const selectedPackageObj = listingDetails?.packages.find(
    (p) => p.package.id === selectedPackageId
  );

  return (
    <section id="wedding-dashboard" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#9A7B3E]">
            03. الحجز الذري · مشروع الزفاف (EVENT) · التعديلات · والتقييمات
          </p>
          <h2 className="font-display text-3xl font-bold text-[#1C1917]">
            لوحة مشروع الزفاف والحجوزات المستقلة
          </h2>
          <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
            اجمع قاعة الزفاف والمصور والتغطية الإعلامية تحت مناسبة واحدة (<span className="font-mono">EVENT</span>) مع
            حفظ عقد مستقل ونسخة اتفاق مجمدة (<span className="font-mono">agreementSnapshot</span>) لكل
            حجز، ودعم الأقفال المؤقتة الذرية، وعروض الأسعار المخصصة، وتعديلات الحجز بموافقة الطرفين.
          </p>
        </div>

        {firebaseUser && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refreshUserWorkspace()}
            isLoading={loadingDashboard}
          >
            تحديث لوحة المناسبة
          </Button>
        )}
      </div>

      {feedback && (
        <Alert
          tone={feedback.tone}
          title={feedback.title}
          description={feedback.description}
        />
      )}

      {!firebaseUser ? (
        <EmptyState
          title="سجّل الدخول لإدارة مناسبتك وحجوزاتك"
          description="يتطلب إنشاء مشروع الزفاف (EVENT)، القفل المؤقت الذري، الحجز المباشر، وطلبات عروض الأسعار مصادقة موثقة عبر Firebase Authentication."
        />
      ) : (
        <div className="space-y-8">
          {/* Step A: Event Creation & Selection + KPI Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Card className="lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
                <CalendarHeart className="w-5 h-5 text-[#0F4C3A]" aria-hidden="true" />
                <span>إنشاء مناسبة جديدة (EVENT)</span>
              </div>
              <form onSubmit={handleCreateEvent} className="space-y-3">
                <InputField
                  label="اسم المناسبة"
                  required
                  value={eventTitleAr}
                  onChange={(e) => setEventTitleAr(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <SelectField
                    label="نوع المناسبة"
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    options={EVENT_TYPE_OPTIONS}
                  />
                  <InputField
                    label="عدد الضيوف التقديري"
                    type="number"
                    numeric
                    value={eventGuests}
                    onChange={(e) => setEventGuests(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    label="تاريخ المناسبة (القاهرة)"
                    type="date"
                    numeric
                    value={eventDateCairo}
                    onChange={(e) => setEventDateCairo(e.target.value)}
                  />
                  <SelectField
                    label="المناسبة النشطة حالياً"
                    value={selectedEventId}
                    onChange={(e) => void handleSelectEvent(e.target.value)}
                    options={
                      events.length > 0
                        ? events.map((ev) => ({
                            value: ev.id,
                            label: `${ev.titleAr} (${ev.eventDateCairo.slice(0, 10)})`,
                          }))
                        : [{ value: '', label: 'لا توجد مناسبات بعد' }]
                    }
                  />
                </div>
                <Button type="submit" isLoading={actionBusy}>
                  إنشاء مشروع زفاف جديد
                </Button>
              </form>
            </Card>

            {/* My Wedding Dashboard KPI Strip */}
            <Card className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold text-[#1C1917]">
                    ملخص لوحة الزفاف (My Wedding Dashboard)
                  </h3>
                  <p className="text-xs text-[#57534E]">
                    {dashboard
                      ? `${dashboard.event.titleAr} · ${SUPPORTED_LOCATIONS[0]?.cities.find((c) => c.id === dashboard.event.cityId)?.nameAr ?? dashboard.event.cityId}`
                      : 'اختر أو أنشئ مناسبة لعرض الميزانية المجمعة'}
                  </p>
                </div>
                {dashboard && dashboard.summary.adminReviewRequiredCount > 0 && (
                  <span className="text-xs font-bold text-[#B91C1C]">
                    يوجد {dashboard.summary.adminReviewRequiredCount} حجز يتطلب مراجعة إدارية
                  </span>
                )}
              </div>

              {loadingDashboard ? (
                <LoadingSkeleton rows={3} />
              ) : dashboard ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl border border-[#E5E0D8] bg-[#FAF9F7] space-y-1">
                    <div className="text-xs text-[#57534E]">إجمالي الميزانية</div>
                    <div className="text-lg font-bold text-[#1C1917] tabular-nums">
                      {formatEgp(dashboard.summary.totalBudgetEgp)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-[#E5E0D8] bg-[#FAF9F7] space-y-1">
                    <div className="text-xs text-[#57534E]">المدفوع فعلياً</div>
                    <div className="text-lg font-bold text-[#0F4C3A] tabular-nums">
                      {formatEgp(dashboard.summary.totalPaidEgp)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-[#E5E0D8] bg-[#FAF9F7] space-y-1">
                    <div className="text-xs text-[#57534E]">المتبقي للسداد</div>
                    <div className="text-lg font-bold text-[#9A7B3E] tabular-nums">
                      {formatEgp(dashboard.summary.remainingBalanceEgp)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-[#E5E0D8] bg-[#FAF9F7] space-y-1">
                    <div className="text-xs text-[#57534E]">الحجوزات المرتبطة</div>
                    <div className="text-lg font-bold text-[#1C1917] tabular-nums">
                      {dashboard.summary.bookingsCount} ({dashboard.summary.confirmedCount} مؤكد)
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState
                  title="لم يتم اختيار مناسبة بعد"
                  description="أنشئ مناسبة على اليمين لبدء تجميع حجوزات القاعة والمصور والتغطية الإعلامية."
                />
              )}
            </Card>
          </div>

          {/* Step B: Two Booking Paths (Direct Package + Atomic Hold vs Custom Quotation) */}
          <Card className="space-y-6">
            <div className="border-b border-[#E5E0D8] pb-4">
              <h3 className="text-lg font-bold text-[#1C1917]">
                مسارا الحجز: الحجز المباشر مع القفل المؤقت الذري أو طلب عرض سعر مخصص
              </h3>
              <p className="text-xs text-[#57534E] mt-1">
                الحجز المباشر يعتمد السعر المجمد من إصدار الباقة دون إنشاء عروض أسعار وهمية، بينما مسار
                <span className="font-mono"> QUOTATION </span>
                يمر بموافقة مقدم الخدمة ثم تحويل العميل إلى حجز مستقل.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <SelectField
                label="العرض الخدمي"
                value={selectedListingId}
                onChange={(e) => setSelectedListingId(e.target.value)}
                options={
                  listings.length > 0
                    ? listings.map((item) => ({
                        value: item.listing.id,
                        label: `${item.listing.titleAr} (${CATEGORY_LABELS_AR[item.listing.category] ?? item.listing.category})`,
                      }))
                    : [{ value: '', label: 'لا توجد عروض منشورة' }]
                }
              />
              <SelectField
                label="الباقة المعتمدة"
                value={selectedPackageId}
                onChange={(e) => setSelectedPackageId(e.target.value)}
                options={
                  listingDetails?.packages.length
                    ? listingDetails.packages.map((p) => ({
                        value: p.package.id,
                        label: `${p.package.nameAr} · ${p.currentVersion ? formatEgp(p.currentVersion.priceEgp) : '—'}`,
                      }))
                    : [{ value: '', label: 'لا توجد باقات' }]
                }
              />
              <SelectField
                label="المورد المستقل (Resource)"
                value={selectedResourceId}
                onChange={(e) => setSelectedResourceId(e.target.value)}
                options={
                  listingDetails?.resources.length
                    ? listingDetails.resources.map((r) => ({
                        value: r.id,
                        label: `${r.nameAr} (سعة ${r.maxCapacity})`,
                      }))
                    : [{ value: '', label: 'بدون مورد محدد' }]
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <InputField
                  label="التاريخ"
                  type="date"
                  numeric
                  value={bookingDateCairo}
                  onChange={(e) => setBookingDateCairo(e.target.value)}
                />
                <InputField
                  label="الوقت"
                  type="time"
                  numeric
                  value={startTimeCairo}
                  onChange={(e) => setStartTimeCairo(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <InputField
                label="عدد الضيوف الفعلي"
                type="number"
                numeric
                value={bookingGuestCount}
                onChange={(e) => setBookingGuestCount(e.target.value)}
              />
              <div className="md:col-span-2 space-y-2">
                {selectedPackageObj && selectedPackageObj.addOns.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#1C1917]">
                      إضافات الباقة (مع توثيق البائع والمنفذ والمسؤول أمام العميل):
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {selectedPackageObj.addOns.map(({ addOn }) => {
                        const checked = selectedAddOnIds.includes(addOn.id);
                        return (
                          <label
                            key={addOn.id}
                            className="flex items-center gap-2 px-3 py-2 border border-[#E5E0D8] rounded-lg bg-[#FAF9F7] text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedAddOnIds((prev) =>
                                  e.target.checked
                                    ? [...prev, addOn.id]
                                    : prev.filter((x) => x !== addOn.id)
                                )
                              }
                            />
                            <span className="font-semibold">{addOn.nameAr}</span>
                            <span className="tabular-nums text-[#0F4C3A]">
                              ({formatEgp(addOn.priceEgp)})
                            </span>
                            <span className="text-[#57534E]">
                              · المسؤول: {RESPONSIBILITY_PARTY_LABELS[addOn.liablePartyToCustomer]}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {activeHold && (
              <Alert
                tone="info"
                title={`قفل مؤقت ذري نشط: ${activeHold.id}`}
                description={`المورد ${activeHold.resourceId} محجوز مؤقتاً حتى ${activeHold.expiresAt} (${activeHold.status}).`}
                action={
                  <Button variant="outline" size="sm" onClick={() => void handleReleaseHold()}>
                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تحرير القفل</span>
                  </Button>
                }
              />
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E5E0D8]">
              <Button
                variant="outline"
                onClick={() => void handleAcquireHold()}
                isLoading={actionBusy}
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>تجميد الموعد مؤقتاً (15 دقيقة)</span>
              </Button>
              <Button
                variant="primary"
                onClick={() => void handleDirectBooking()}
                isLoading={actionBusy}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>تأكيد الحجز المباشر من الباقة</span>
              </Button>
            </div>

            {/* Custom Quotation Request Bar */}
            <div className="pt-4 border-t border-[#E5E0D8] grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-9">
                <InputField
                  label="أو اطلب عرض سعر مخصص (QUOTATION) بمواصفات خاصة"
                  value={quoteNotesAr}
                  onChange={(e) => setQuoteNotesAr(e.target.value)}
                />
              </div>
              <div className="lg:col-span-3">
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => void handleRequestQuotation()}
                  isLoading={actionBusy}
                >
                  إرسال طلب عرض سعر
                </Button>
              </div>
            </div>
          </Card>

          {/* Step C: Quotations List */}
          {quotations.length > 0 && (
            <Card className="space-y-4">
              <h3 className="text-lg font-bold text-[#1C1917]">
                عروض الأسعار المخصصة ({quotations.length})
              </h3>
              <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8] rounded-xl">
                {quotations.map((q) => (
                  <div
                    key={q.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4 bg-white first:rounded-t-xl last:rounded-b-xl"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#1C1917]">
                        <span className="font-mono">{q.id}</span>
                        <span>·</span>
                        <span className="text-[#0F4C3A]">
                          {QUOTATION_STATUS_LABELS_AR[q.status] ?? q.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#57534E]">
                        {q.requestedNotesAr || q.notesAr}
                        {q.quotedTotalEgp > 0 && ` · السعر المقدم: ${formatEgp(q.quotedTotalEgp)}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {q.status === 'REQUESTED' && (
                        <>
                          <input
                            type="number"
                            aria-label="السعر المخصص"
                            value={vendorQuotePrice}
                            onChange={(e) => setVendorQuotePrice(e.target.value)}
                            className="w-28 min-h-[38px] px-2.5 border border-[#E5E0D8] rounded-lg text-xs tabular-nums font-mono"
                          />
                          <input
                            type="text"
                            aria-label="ملاحظات التسعير"
                            value={vendorQuoteNotes}
                            onChange={(e) => setVendorQuoteNotes(e.target.value)}
                            className="w-44 min-h-[38px] px-2.5 border border-[#E5E0D8] rounded-lg text-xs"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleVendorReplyQuote(q.id)}
                          >
                            تسعير كمقدم خدمة
                          </Button>
                        </>
                      )}
                      {q.status === 'SENT' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleAcceptQuotation(q.id)}
                        >
                          قبول العرض وتحويله لحجز
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Step D: Independent Bookings Under Selected Event */}
          {dashboard && dashboard.bookings.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-xl font-bold text-[#1C1917]">
                عقود الحجز المستقلة المرتبطة بالمناسبة ({dashboard.bookings.length})
              </h3>
              <div className="space-y-4">
                {dashboard.bookings.map((b) => {
                  const isExpanded = inspectedBookingId === b.id;
                  const adjs = bookingAdjustments[b.id] || [];
                  const contactInfo = contactResults[b.id];
                  return (
                    <Card key={b.id} className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#1C1917]">
                            <span className="font-mono">{b.id}</span>
                            <span>·</span>
                            <span className="text-[#0F4C3A]">
                              {BOOKING_STATUS_LABELS_AR[b.status] ?? b.status}
                            </span>
                            <span>·</span>
                            <span className="text-xs text-[#57534E]">
                              المصدر: {b.bookingSource ?? 'LEGACY_DIRECT'}
                            </span>
                          </div>
                          <div className="text-xs text-[#57534E] flex flex-wrap gap-3">
                            <span>التاريخ: {b.eventDateCairo.slice(0, 10)}</span>
                            <span className="tabular-nums font-semibold text-[#1C1917]">
                              الإجمالي الحالي: {formatEgp(b.totalEgp)}
                            </span>
                            <span className="tabular-nums">
                              العربون المطلوب: {formatEgp(b.depositRequiredEgp)}
                            </span>
                            {b.suspensionReviewReason && (
                              <span className="text-[#B91C1C] font-semibold">
                                تنبيه إيقاف: {b.suspensionReviewReason}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const next = isExpanded ? null : b.id;
                              setInspectedBookingId(next);
                              if (next) void loadAdjustments(b.id);
                            }}
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isExpanded ? 'إخفاء العقد والتعديلات' : 'العقد والتعديلات'}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleCheckContactGate(b.id)}
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>فحص بوابة التواصل</span>
                          </Button>
                          {(b.status === 'PENDING_VENDOR' || b.status === 'AWAITING_DEPOSIT') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                void handleTransitionBooking(
                                  b.id,
                                  'CONFIRMED',
                                  'تأكيد الحجز وسداد العربون'
                                )
                              }
                            >
                              تأكيد الحجز
                            </Button>
                          )}
                          {b.status === 'CONFIRMED' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                void handleTransitionBooking(
                                  b.id,
                                  'COMPLETED',
                                  'تم تنفيذ الخدمة بنجاح'
                                )
                              }
                            >
                              إتمام الخدمة (COMPLETED)
                            </Button>
                          )}
                        </div>
                      </div>

                      {contactInfo && (
                        <Alert
                          tone={contactInfo.revealed ? 'success' : 'warning'}
                          title={
                            contactInfo.revealed
                              ? 'بيانات التواصل المباشر متاحة بعد التأكيد'
                              : 'بيانات التواصل محجوبة وفق حوكمة المنصة'
                          }
                          description={
                            contactInfo.revealed
                              ? `هاتف النشاط: ${contactInfo.vendorPhonePublic ?? 'غير مسجل'} · هاتف العميل: ${contactInfo.customerPhoneNumber ?? 'غير مسجل'}`
                              : `${contactInfo.messageAr} (قناع مقدم الخدمة: ${contactInfo.vendorPhoneMasked})`
                          }
                        />
                      )}

                      {isExpanded && (
                        <div className="pt-4 border-t border-[#E5E0D8] space-y-5">
                          {/* Frozen Snapshot */}
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-sm font-bold text-[#1C1917] flex items-center gap-2">
                                <ShieldAlert className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                                <span>نسخة الاتفاق المجمدة (Immutable Agreement Snapshot)</span>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleTestSnapshotImmutable(b.id)}
                              >
                                اختبار منع التعديل المباشر (403)
                              </Button>
                            </div>
                            <pre className="p-3 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg text-xs font-mono dir-ltr text-left overflow-x-auto max-h-60">
                              {JSON.stringify(b.agreementSnapshot ?? { note: 'Legacy direct booking' }, null, 2)}
                            </pre>
                          </div>

                          {/* BOOKING_ADJUSTMENT Mutual Workflow */}
                          <div className="space-y-3 pt-3 border-t border-[#E5E0D8]">
                            <h4 className="text-sm font-bold text-[#1C1917]">
                              تعديلات الحجز بعد الإنشاء (BOOKING_ADJUSTMENT بموافقة الطرفين)
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                              <SelectField
                                label="نوع التعديل"
                                value={adjType}
                                onChange={(e) => setAdjType(e.target.value)}
                                options={ADJUSTMENT_TYPE_OPTIONS}
                              />
                              <InputField
                                label="الأثر المالي (EGP)"
                                type="number"
                                numeric
                                value={adjDeltaEgp}
                                onChange={(e) => setAdjDeltaEgp(e.target.value)}
                              />
                              <InputField
                                label="تاريخ جديد (اختياري)"
                                type="date"
                                numeric
                                value={adjNewDate}
                                onChange={(e) => setAdjNewDate(e.target.value)}
                              />
                              <Button
                                size="sm"
                                onClick={() => void handleCreateAdjustment(b.id)}
                                isLoading={actionBusy}
                              >
                                طلب تعديل
                              </Button>
                            </div>
                            <InputField
                              label="سبب التعديل"
                              value={adjReasonAr}
                              onChange={(e) => setAdjReasonAr(e.target.value)}
                            />

                            {adjs.length > 0 && (
                              <div className="space-y-2">
                                {adjs.map((adj) => (
                                  <div
                                    key={adj.id}
                                    className="p-3 border border-[#E5E0D8] rounded-lg bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-3 text-xs"
                                  >
                                    <div>
                                      <span className="font-bold">{adj.adjustmentType}</span>
                                      <span> · </span>
                                      <span className="tabular-nums font-mono">
                                        {adj.amountDeltaEgp >= 0 ? `+${adj.amountDeltaEgp}` : adj.amountDeltaEgp} EGP
                                      </span>
                                      <span> · </span>
                                      <span className="font-semibold text-[#0F4C3A]">
                                        {ADJUSTMENT_STATUS_LABELS_AR[adj.status] ?? adj.status}
                                      </span>
                                      <div className="text-[#57534E] mt-0.5">{adj.reasonAr}</div>
                                    </div>
                                    {(adj.status === 'PENDING_VENDOR' || adj.status === 'PENDING_CUSTOMER') && (
                                      <div className="flex items-center gap-2">
                                        <Button
                                          size="sm"
                                          variant="primary"
                                          onClick={() =>
                                            void handleRespondAdjustment(b.id, adj.id, 'APPROVED')
                                          }
                                        >
                                          اعتماد التعديل
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="danger"
                                          onClick={() =>
                                            void handleRespondAdjustment(b.id, adj.id, 'REJECTED')
                                          }
                                        >
                                          رفض
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Post-Completion Review Gate */}
                          <div className="space-y-3 pt-3 border-t border-[#E5E0D8]">
                            <h4 className="text-sm font-bold text-[#1C1917] flex items-center gap-2">
                              <Star className="w-4 h-4 text-[#9A7B3E]" aria-hidden="true" />
                              <span>بوابة التقييم بعد الإتمام (Post-Completion Review Gate)</span>
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                              <div className="md:col-span-2">
                                <InputField
                                  label="التقييم (1-5)"
                                  type="number"
                                  min={1}
                                  max={5}
                                  numeric
                                  value={reviewRating}
                                  onChange={(e) => setReviewRating(e.target.value)}
                                />
                              </div>
                              <div className="md:col-span-7">
                                <InputField
                                  label="تعليق العميل"
                                  value={reviewCommentAr}
                                  onChange={(e) => setReviewCommentAr(e.target.value)}
                                />
                              </div>
                              <div className="md:col-span-3">
                                <Button
                                  variant="outline"
                                  className="w-full"
                                  onClick={() => void handleSubmitReview(b.id)}
                                  isLoading={actionBusy}
                                >
                                  إرسال التقييم
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step E: Notifications Inbox */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-lg font-bold text-[#1C1917]">
                <Bell className="w-5 h-5 text-[#0F4C3A]" aria-hidden="true" />
                <span>صندوق الإشعارات (In-App + Email-Ready)</span>
              </div>
              <span className="text-xs font-semibold text-[#57534E] tabular-nums">
                غير مقروء: {unreadNotifications}
              </span>
            </div>

            {notifications.length === 0 ? (
              <EmptyState
                title="لا توجد إشعارات حالياً"
                description="عند إنشاء حجز أو تعديل أو انتهاء قفل مؤقت أو تعليق نشاط ستظهر الإشعارات الفورية هنا."
              />
            ) : (
              <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8] rounded-xl">
                {notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex flex-wrap items-start justify-between gap-3 ${
                      n.isRead ? 'bg-white' : 'bg-[#FAF9F7]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-[#1C1917]">
                        {n.titleAr}
                        {!n.isRead && (
                          <span className="mr-2 text-xs text-[#0F4C3A]">· جديد</span>
                        )}
                      </div>
                      <p className="text-xs text-[#57534E]">{n.bodyAr}</p>
                      <div className="text-[11px] font-mono text-[#78716C] dir-ltr text-right">
                        {n.channel} · {n.eventType || 'LIFECYCLE'} · {n.createdAt}
                      </div>
                    </div>
                    {!n.isRead && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleMarkNotificationRead(n.id)}
                      >
                        تحديد كمقروء
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
