import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Image as ImageIcon, MapPin, Search, ShieldAlert, Users } from 'lucide-react';
import {
  formatEgp,
  PLATFORM_DEFAULTS,
  PRICING_MODES,
  RESOURCE_TYPES,
  RESPONSIBILITY_PARTY_LABELS,
  SERVICE_CATEGORIES,
  SUPPORTED_LOCATIONS,
} from '../../domain/constants';
import type {
  AddOnRecord,
  BranchRecord,
  ListingRecord,
  MediaAssetRecord,
  PackageAddOnRecord,
  PackageRecord,
  PackageVersionRecord,
  ResourceRecord,
  ServiceRecord,
} from '../../domain/entities';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  LoadingSkeleton,
  SelectField,
} from '../design-system/components';

interface SearchResultItem {
  listing: ListingRecord;
  businessTradeNameAr: string;
  packagesCount: number;
  resourcesCount: number;
  availableResourcesCount: number;
  media: MediaAssetRecord[];
}

interface ListingDetailsPayload {
  listing: ListingRecord;
  business: {
    id: string;
    tradeNameAr: string;
    category: string;
    verificationStatus: string;
  } | null;
  branch: BranchRecord | null;
  services: ServiceRecord[];
  packages: {
    package: PackageRecord;
    currentVersion: PackageVersionRecord | null;
    addOns: { mapping: PackageAddOnRecord; addOn: AddOnRecord }[];
    media: MediaAssetRecord[];
  }[];
  resources: ResourceRecord[];
  media: MediaAssetRecord[];
}

interface ResourceAvailabilityPayload {
  resourceId: string;
  resourceNameAr: string;
  dateCairo: string;
  available: boolean;
  reasonCode: string;
  reasonAr: string;
  existingBookingsOnDate: number;
  remainingDailySlots: number;
}

const CATEGORY_MAP = Object.fromEntries(SERVICE_CATEGORIES.map((c) => [c.id, c.labelAr]));
const PRICING_MODE_MAP = Object.fromEntries(PRICING_MODES.map((m) => [m.id, m.labelAr]));
const RESOURCE_TYPE_MAP = Object.fromEntries(RESOURCE_TYPES.map((r) => [r.id, r.labelAr]));

export function MarketplaceSearchSection({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const [category, setCategory] = useState('');
  const [cityId, setCityId] = useState<string>(PLATFORM_DEFAULTS.defaultCityId);
  const [districtAr, setDistrictAr] = useState('');
  const [minPriceEgp, setMinPriceEgp] = useState('');
  const [maxPriceEgp, setMaxPriceEgp] = useState('');
  const [q, setQ] = useState('');
  const [dateCairo, setDateCairo] = useState('');
  const [guestCount, setGuestCount] = useState('');

  const [state, setState] = useState<'loading' | 'populated' | 'empty' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [items, setItems] = useState<SearchResultItem[]>([]);

  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [details, setDetails] = useState<ListingDetailsPayload | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const [availCheckDate, setAvailCheckDate] = useState('2026-12-20');
  const [availCheckTime, setAvailCheckTime] = useState('18:00');
  const [availCheckGuests, setAvailCheckGuests] = useState('200');
  const [resourceResults, setResourceResults] = useState<Record<string, ResourceAvailabilityPayload>>({});
  const [checkingResourceId, setCheckingResourceId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const availableCities = SUPPORTED_LOCATIONS[0]?.cities ?? [];
  const availableDistricts = useMemo(() => {
    const found = availableCities.find((c) => c.id === cityId);
    return found?.districts ?? [];
  }, [availableCities, cityId]);

  const executeSearch = useCallback(async () => {
    setState('loading');
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      params.set('governorateId', PLATFORM_DEFAULTS.defaultGovernorateId);
      if (category) params.set('category', category);
      if (cityId) params.set('cityId', cityId);
      if (districtAr) params.set('districtAr', districtAr);
      if (minPriceEgp.trim()) params.set('minPriceEgp', minPriceEgp.trim());
      if (maxPriceEgp.trim()) params.set('maxPriceEgp', maxPriceEgp.trim());
      if (q.trim()) params.set('q', q.trim());
      if (dateCairo.trim()) params.set('dateCairo', dateCairo.trim());
      if (guestCount.trim()) params.set('guestCount', guestCount.trim());

      const res = await fetch(`/api/v1/search?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.messageAr || 'تعذر تنفيذ البحث.');
      }
      const list = (json.items || []) as SearchResultItem[];
      setItems(list);
      setState(list.length === 0 ? 'empty' : 'populated');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم.');
      setState('error');
    }
  }, [category, cityId, districtAr, minPriceEgp, maxPriceEgp, q, dateCairo, guestCount]);

  useEffect(() => {
    void executeSearch();
  }, [executeSearch, refreshSignal]);

  const resetFilters = () => {
    setCategory('');
    setCityId('');
    setDistrictAr('');
    setMinPriceEgp('');
    setMaxPriceEgp('');
    setQ('');
    setDateCairo('');
    setGuestCount('');
  };

  const openListingDetails = async (listingId: string) => {
    setSelectedListingId(listingId);
    setDetailsLoading(true);
    setDetailsError(null);
    setResourceResults({});
    try {
      const res = await fetch(`/api/v1/listings/${encodeURIComponent(listingId)}/details`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.messageAr || 'تعذر تحميل تفاصيل العرض.');
      }
      setDetails(json as ListingDetailsPayload);
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : 'حدث خطأ أثناء جلب التفاصيل.');
      setDetails(null);
    } finally {
      setDetailsLoading(false);
    }
  };

  const checkSingleResource = async (resourceId: string) => {
    setCheckingResourceId(resourceId);
    try {
      const params = new URLSearchParams();
      params.set('dateCairo', availCheckDate);
      if (availCheckTime) params.set('startTime', availCheckTime);
      if (availCheckGuests) params.set('guestCount', availCheckGuests);
      const res = await fetch(
        `/api/v1/resources/${encodeURIComponent(resourceId)}/availability?${params.toString()}`
      );
      const json = await res.json();
      if (res.ok) {
        setResourceResults((prev) => ({
          ...prev,
          [resourceId]: json as ResourceAvailabilityPayload,
        }));
      }
    } finally {
      setCheckingResourceId(null);
    }
  };

  const scrollToWorkspace = () => {
    const el = document.getElementById('vendor-catalog');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section id="marketplace-search" className="space-y-8">
      <div className="space-y-2 border-b border-[#E5E0D8] pb-6">
        <p className="text-xs font-semibold text-[#9A7B3E]">
          01. البحث والاستعراض المنظم (الزقازيق · محافظة الشرقية)
        </p>
        <h2 className="font-display text-3xl font-bold text-[#1C1917]">
          استعراض خدمات الأفراح والتحقق المبدئي من التوافر
        </h2>
        <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
          ابحث بالفئة (مع التمييز الصريح بين المصور الفوتوغرافي والتغطية الإعلامية)، المدينة أو
          المركز، الحي، نطاق السعر بالجنيه المصري <span className="font-mono">EGP</span>، وتاريخ
          المناسبة بتوقيت <span className="font-mono">Africa/Cairo</span>.
        </p>
      </div>

      {/* Filter Bar */}
      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <InputField
              label="كلمة البحث"
              placeholder="مثال: قاعة، مصور، بث مباشر، القومية..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />

            <SelectField
              label="فئة الخدمة"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={[
                { value: '', label: 'جميع الفئات' },
                ...SERVICE_CATEGORIES.map((c) => ({ value: c.id, label: c.labelAr })),
              ]}
            />

            <SelectField
              label="المدينة / المركز"
              value={cityId}
              onChange={(e) => {
                setCityId(e.target.value);
                setDistrictAr('');
              }}
              options={[
                { value: '', label: 'كل مدن الشرقية' },
                ...availableCities.map((c) => ({ value: c.id, label: c.nameAr })),
              ]}
            />

            <SelectField
              label="الحي / المنطقة"
              value={districtAr}
              onChange={(e) => setDistrictAr(e.target.value)}
              options={[
                { value: '', label: 'كل الأحياء' },
                ...availableDistricts.map((d) => ({ value: d, label: d })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <InputField
              label="الحد الأدنى للسعر (EGP)"
              type="number"
              min={0}
              numeric
              placeholder="0"
              value={minPriceEgp}
              onChange={(e) => setMinPriceEgp(e.target.value)}
            />
            <InputField
              label="الحد الأقصى للسعر (EGP)"
              type="number"
              min={0}
              numeric
              placeholder="100000"
              value={maxPriceEgp}
              onChange={(e) => setMaxPriceEgp(e.target.value)}
            />
            <InputField
              label="تاريخ المناسبة (Africa/Cairo)"
              type="date"
              numeric
              value={dateCairo}
              onChange={(e) => setDateCairo(e.target.value)}
            />
            <InputField
              label="عدد الضيوف المتوقع"
              type="number"
              min={1}
              numeric
              placeholder="250"
              value={guestCount}
              onChange={(e) => setGuestCount(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button type="submit" className="flex-1">
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>تصفية النتائج</span>
              </Button>
              <Button type="button" variant="outline" onClick={resetFilters}>
                مسح
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {/* Search Results */}
      {state === 'loading' && <LoadingSkeleton rows={4} />}

      {state === 'error' && (
        <ErrorState
          title="تعذر جلب نتائج البحث"
          description={errorMsg}
          onRetry={() => void executeSearch()}
        />
      )}

      {state === 'empty' && (
        <EmptyState
          title="لا توجد عروض مطابقة لمعايير البحث الحالية"
          description="تعتمد المنصة على البيانات الفعلية المنشورة من مقدمي الخدمات ولا تعرض بيانات وهمية. يمكنك تعديل معايير التصفية أو إضافة نشاط وعرض حقيقي من مساحة إدارة الكتالوج."
          actionLabel="الانتقال إلى مساحة إدارة الكتالوج"
          onAction={scrollToWorkspace}
        />
      )}

      {state === 'populated' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => {
            const coverUrl = item.listing.coverMediaUrl || item.media[0]?.publicUrl;
            const imgFailed = failedImages[item.listing.id];
            return (
              <Card key={item.listing.id} padding="p-0" className="overflow-hidden flex flex-col">
                <div className="h-44 bg-[#F3F1ED] border-b border-[#E5E0D8] flex items-center justify-center overflow-hidden">
                  {coverUrl && !imgFailed ? (
                    <img
                      src={coverUrl}
                      alt={item.listing.titleAr}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.listing.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-[#78716C] text-xs">
                      <ImageIcon className="w-6 h-6" aria-hidden="true" />
                      <span>لا توجد صورة غلاف مرفوعة</span>
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#9A7B3E]">
                      <span>{CATEGORY_MAP[item.listing.category] ?? item.listing.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#57534E]">{item.businessTradeNameAr}</span>
                    </div>

                    <h3 className="text-lg font-bold text-[#1C1917] leading-snug">
                      {item.listing.titleAr}
                    </h3>

                    {item.listing.summaryAr && (
                      <p className="text-xs text-[#57534E] leading-relaxed line-clamp-2">
                        {item.listing.summaryAr}
                      </p>
                    )}

                    <div className="flex items-center gap-1.5 text-xs text-[#57534E] pt-1">
                      <MapPin className="w-3.5 h-3.5 text-[#0F4C3A] shrink-0" aria-hidden="true" />
                      <span>{item.listing.districtAr}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {item.packagesCount} باقة · {item.availableResourcesCount}/{item.resourcesCount} مورد متاح
                      </span>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#E5E0D8] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-[#57534E]">
                        {item.listing.pricingMode
                          ? PRICING_MODE_MAP[item.listing.pricingMode]
                          : 'يبدأ من'}
                      </div>
                      <div className="text-base font-bold text-[#0F4C3A] tabular-nums">
                        {item.listing.pricingMode === 'ON_REQUEST'
                          ? 'حسب الطلب'
                          : item.listing.pricingMode === 'RANGE' && item.listing.maxPriceEgp
                            ? `${formatEgp(item.listing.startingPriceEgp)} - ${formatEgp(item.listing.maxPriceEgp)}`
                            : formatEgp(item.listing.startingPriceEgp)}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant={selectedListingId === item.listing.id ? 'secondary' : 'primary'}
                      onClick={() => void openListingDetails(item.listing.id)}
                    >
                      التفاصيل والتوافر
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selected Listing Detailed Inspector */}
      {selectedListingId && (
        <Card className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E0D8] pb-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#0F4C3A]">معاينة العرض الكاملة</div>
              <h3 className="font-display text-2xl font-bold text-[#1C1917]">
                {details?.listing.titleAr ?? 'جاري التحميل...'}
              </h3>
              {details?.branch && (
                <div className="text-xs text-[#57534E]">
                  الفرع: {details.branch.nameAr} · {details.branch.districtAr} · {details.branch.addressAr}
                </div>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedListingId(null);
                setDetails(null);
              }}
            >
              إغلاق المعاينة
            </Button>
          </div>

          {detailsLoading && <LoadingSkeleton rows={4} />}
          {detailsError && (
            <ErrorState
              title="تعذر تحميل تفاصيل العرض"
              description={detailsError}
              onRetry={() => void openListingDetails(selectedListingId)}
            />
          )}

          {details && !detailsLoading && (
            <div className="space-y-8">
              {/* Media Gallery */}
              {details.media.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-[#1C1917]">معرض الصور والفيديو الموثق</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {details.media.map((m) => (
                      <div
                        key={m.id}
                        className="border border-[#E5E0D8] rounded-lg overflow-hidden bg-[#F3F1ED]"
                      >
                        {m.mediaKind === 'IMAGE' ? (
                          <img
                            src={m.publicUrl}
                            alt={m.captionAr || details.listing.titleAr}
                            referrerPolicy="no-referrer"
                            className="w-full h-32 object-cover"
                          />
                        ) : (
                          <video src={m.publicUrl} controls className="w-full h-32 object-cover" />
                        )}
                        {m.captionAr && (
                          <div className="p-2 text-[11px] text-[#57534E] bg-white">{m.captionAr}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Services */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-[#1C1917]">
                  الخدمات الفردية ({details.services.length})
                </h4>
                {details.services.length === 0 ? (
                  <p className="text-xs text-[#57534E]">لم تُضف خدمات فردية مستقلة بعد.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {details.services.map((s) => (
                      <div
                        key={s.id}
                        className="p-3.5 border border-[#E5E0D8] rounded-lg bg-[#FAF9F7] flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="text-sm font-semibold text-[#1C1917]">{s.nameAr}</div>
                          <div className="text-xs text-[#57534E]">{s.descriptionAr}</div>
                        </div>
                        <div className="text-left shrink-0">
                          <div className="text-xs text-[#57534E]">
                            {PRICING_MODE_MAP[s.pricingMode]}
                          </div>
                          <div className="text-sm font-bold text-[#0F4C3A] tabular-nums">
                            {s.pricingMode === 'ON_REQUEST' ? 'حسب الطلب' : formatEgp(s.basePriceEgp)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Packages & Add-ons Accountability */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-[#1C1917]">
                  الباقات والإصدارات الفعالة والإضافات ({details.packages.length})
                </h4>
                {details.packages.length === 0 ? (
                  <p className="text-xs text-[#57534E]">لا توجد باقات مضافة لهذا العرض حتى الآن.</p>
                ) : (
                  <div className="space-y-4">
                    {details.packages.map(({ package: pkg, currentVersion, addOns }) => (
                      <div
                        key={pkg.id}
                        className="p-4 border border-[#E5E0D8] rounded-xl bg-[#FAF9F7] space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-xs font-mono text-[#9A7B3E]">
                              إصدار رقم v{pkg.currentVersionNumber} · {CATEGORY_MAP[pkg.category]}
                            </div>
                            <div className="text-base font-bold text-[#1C1917]">{pkg.nameAr}</div>
                          </div>
                          {currentVersion && (
                            <div className="text-left">
                              <div className="text-xs text-[#57534E]">
                                {PRICING_MODE_MAP[currentVersion.pricingMode]} · عربون{' '}
                                <span className="tabular-nums">{currentVersion.depositPercent}%</span>
                              </div>
                              <div className="text-base font-bold text-[#0F4C3A] tabular-nums">
                                {currentVersion.pricingMode === 'ON_REQUEST'
                                  ? 'حسب الطلب'
                                  : currentVersion.pricingMode === 'RANGE' &&
                                      currentVersion.priceMaxEgp
                                    ? `${formatEgp(currentVersion.priceEgp)} - ${formatEgp(currentVersion.priceMaxEgp)}`
                                    : formatEgp(currentVersion.priceEgp)}
                              </div>
                            </div>
                          )}
                        </div>

                        {currentVersion && (
                          <div className="text-xs text-[#57534E] space-y-1.5 border-t border-[#E5E0D8] pt-3">
                            <div className="tabular-nums">
                              السعة المشمولة: {currentVersion.includedCapacity} · المدة:{' '}
                              {currentVersion.durationMinutes} دقيقة
                            </div>
                            <div>
                              المخرجات: {currentVersion.deliverablesAr.join(' · ')}
                            </div>
                            <div>الشروط: {currentVersion.termsAr}</div>
                          </div>
                        )}

                        {addOns.length > 0 && (
                          <div className="border-t border-[#E5E0D8] pt-3 space-y-2">
                            <div className="text-xs font-bold text-[#1C1917] flex items-center gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5 text-[#9A7B3E]" aria-hidden="true" />
                              <span>الإضافات المتاحة وسلسلة المسؤولية القانونية أمام العميل:</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {addOns.map(({ mapping, addOn }) => (
                                <div
                                  key={mapping.id}
                                  className="p-2.5 bg-white border border-[#E5E0D8] rounded-lg text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between font-semibold text-[#1C1917]">
                                    <span>{addOn.nameAr}</span>
                                    <span className="tabular-nums text-[#0F4C3A]">
                                      {formatEgp(mapping.overridePriceEgp ?? addOn.priceEgp)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#57534E]">
                                    البائع: {RESPONSIBILITY_PARTY_LABELS[addOn.sellerParty]} ({addOn.sellerNameAr})
                                  </div>
                                  <div className="text-[11px] text-[#57534E]">
                                    المنفّذ الفعلي: {RESPONSIBILITY_PARTY_LABELS[addOn.executorParty]} ({addOn.executorNameAr})
                                  </div>
                                  <div className="text-[11px] font-semibold text-[#0F4C3A]">
                                    المسؤول أمام العميل: {RESPONSIBILITY_PARTY_LABELS[addOn.liablePartyToCustomer]} ({addOn.liablePartyNameAr})
                                    {addOn.isVenueManaged ? ' · مُدارة عبر القاعة' : ''}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Independent Resources & Real-Time Availability Check */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                      <span>الموارد القابلة للحجز المستقل ({details.resources.length})</span>
                    </h4>
                    <p className="text-xs text-[#57534E]">
                      لكل مورد (قاعة رئيسية، قاعة فرعية، مصور، فريق...) جدوله وسعته واستقلاليته في
                      التوافر بتوقيت القاهرة.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <InputField
                      label="التاريخ"
                      type="date"
                      numeric
                      value={availCheckDate}
                      onChange={(e) => setAvailCheckDate(e.target.value)}
                    />
                    <InputField
                      label="الوقت"
                      type="time"
                      numeric
                      value={availCheckTime}
                      onChange={(e) => setAvailCheckTime(e.target.value)}
                    />
                    <InputField
                      label="الضيوف"
                      type="number"
                      min={1}
                      numeric
                      value={availCheckGuests}
                      onChange={(e) => setAvailCheckGuests(e.target.value)}
                    />
                  </div>
                </div>

                {details.resources.length === 0 ? (
                  <p className="text-xs text-[#57534E]">لا توجد موارد مربوطة بهذا العرض بعد.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {details.resources.map((resItem) => {
                      const check = resourceResults[resItem.id];
                      return (
                        <div
                          key={resItem.id}
                          className="p-4 border border-[#E5E0D8] rounded-xl bg-[#FAF9F7] space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-[#9A7B3E] font-semibold">
                                {RESOURCE_TYPE_MAP[resItem.resourceType] ?? resItem.resourceType}
                              </div>
                              <div className="text-sm font-bold text-[#1C1917]">{resItem.nameAr}</div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={checkingResourceId === resItem.id}
                              onClick={() => void checkSingleResource(resItem.id)}
                            >
                              فحص التوافر
                            </Button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] tabular-nums">
                            <Users className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              السعة: {resItem.minCapacity}-{resItem.maxCapacity}
                            </span>
                            <span>·</span>
                            <span>مدة الحجز: {resItem.bookingDurationMinutes} د</span>
                            <span>·</span>
                            <span>تجهيز/فاصل: {resItem.preparationTimeMinutes}/{resItem.bufferTimeMinutes} د</span>
                            <span>·</span>
                            <span>
                              {resItem.allowMultipleBookingsPerDay
                                ? `حتى ${resItem.maxBookingsPerDay} حجوزات/يوم`
                                : 'حجز واحد يومياً'}
                            </span>
                          </div>

                          {check && (
                            <Alert
                              tone={check.available ? 'success' : 'warning'}
                              title={check.available ? 'متاح للحجز' : 'غير متاح في الموعد المحدد'}
                              description={`${check.reasonAr} (الحجوزات القائمة: ${check.existingBookingsOnDate} · الخانات المتبقية: ${check.remainingDailySlots})`}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
