import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CalendarCheck2, History, Layers, PackagePlus, Trash2, UploadCloud } from 'lucide-react';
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
  InputField,
  LoadingSkeleton,
  SelectField,
} from '../design-system/components';
import { useAuth } from '../firebase/AuthContext';

type WorkspaceTab = 'BRANCHES_LISTINGS' | 'SERVICES_PACKAGES' | 'ADDONS' | 'RESOURCES' | 'MEDIA';

export function VendorCatalogWorkspace({ onCatalogChanged }: { onCatalogChanged?: () => void }) {
  const { firebaseUser, activeBusinessId, setActiveBusinessId, getIdToken, refreshBackendProfile } =
    useAuth();

  const [tab, setTab] = useState<WorkspaceTab>('BRANCHES_LISTINGS');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; title: string; desc?: string } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Create Business Form
  const [bizLegalName, setBizLegalName] = useState('');
  const [bizTradeNameAr, setBizTradeNameAr] = useState('');
  const [bizCategory, setBizCategory] = useState('WEDDING_HALL');
  const [bizCityId, setBizCityId] = useState('city_zagazig');

  // Business Catalog State
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [packages, setPackages] = useState<
    { package: PackageRecord; currentVersion: PackageVersionRecord | null }[]
  >([]);
  const [addOns, setAddOns] = useState<AddOnRecord[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRecord[]>([]);
  const [packageVersionsModal, setPackageVersionsModal] = useState<{
    packageName: string;
    versions: PackageVersionRecord[];
  } | null>(null);

  // Branch Form
  const [brNameAr, setBrNameAr] = useState('');
  const [brDistrictAr, setBrDistrictAr] = useState('القومية');
  const [brAddressAr, setBrAddressAr] = useState('');
  const [brPhone, setBrPhone] = useState('01012345678');

  // Listing Form
  const [lstBranchId, setLstBranchId] = useState('');
  const [lstTitleAr, setLstTitleAr] = useState('');
  const [lstSummaryAr, setLstSummaryAr] = useState('');
  const [lstCategory, setLstCategory] = useState('WEDDING_HALL');
  const [lstDistrictAr, setLstDistrictAr] = useState('القومية');
  const [lstPricingMode, setLstPricingMode] = useState('STARTING_FROM');
  const [lstPriceEgp, setLstPriceEgp] = useState('25000');

  // Service Form
  const [srvListingId, setSrvListingId] = useState('');
  const [srvCategory, setSrvCategory] = useState('PHOTOGRAPHER');
  const [srvNameAr, setSrvNameAr] = useState('');
  const [srvDescAr, setSrvDescAr] = useState('');
  const [srvPriceEgp, setSrvPriceEgp] = useState('4500');
  const [srvUnitType, setSrvUnitType] = useState<'PER_EVENT' | 'PER_HOUR' | 'PER_GUEST'>('PER_EVENT');

  // Package Form
  const [pkgListingId, setPkgListingId] = useState('');
  const [pkgCategory, setPkgCategory] = useState('WEDDING_HALL');
  const [pkgNameAr, setPkgNameAr] = useState('');
  const [pkgPricingMode, setPkgPricingMode] = useState('FIXED');
  const [pkgPriceEgp, setPkgPriceEgp] = useState('35000');
  const [pkgPriceMaxEgp, setPkgPriceMaxEgp] = useState('');
  const [pkgDepositPercent, setPkgDepositPercent] = useState('25');
  const [pkgCapacity, setPkgCapacity] = useState('250');
  const [pkgDurationMinutes, setPkgDurationMinutes] = useState('240');
  const [pkgDeliverablesText, setPkgDeliverablesText] = useState('الكوشة الأساسية، الإضاءة، التصوير المبدئي');
  const [pkgTermsAr, setPkgTermsAr] = useState('يلتزم العميل بسداد العربون لتأكيد الحجز بتوقيت القاهرة.');
  const [pkgCameraCount, setPkgCameraCount] = useState('2');
  const [pkgDroneIncluded, setPkgDroneIncluded] = useState(false);

  // Add-on Form (Explicit seller/executor/liable party)
  const [adnNameAr, setAdnNameAr] = useState('');
  const [adnPriceEgp, setAdnPriceEgp] = useState('3500');
  const [adnIsVenueManaged, setAdnIsVenueManaged] = useState(true);
  const [adnSellerParty, setAdnSellerParty] = useState<'VENUE' | 'VENDOR'>('VENUE');
  const [adnSellerNameAr, setAdnSellerNameAr] = useState('');
  const [adnExecutorParty, setAdnExecutorParty] = useState<'VENUE' | 'VENDOR' | 'EXTERNAL_PARTNER'>('EXTERNAL_PARTNER');
  const [adnExecutorNameAr, setAdnExecutorNameAr] = useState('');
  const [adnLiableParty, setAdnLiableParty] = useState<'VENUE' | 'VENDOR'>('VENUE');
  const [adnLiableNameAr, setAdnLiableNameAr] = useState('');
  const [attachPkgId, setAttachPkgId] = useState('');
  const [attachAddOnId, setAttachAddOnId] = useState('');

  // Resource Form
  const [resBranchId, setResBranchId] = useState('');
  const [resListingId, setResListingId] = useState('');
  const [resNameAr, setResNameAr] = useState('');
  const [resType, setResType] = useState('MAIN_HALL');
  const [resMinCap, setResMinCap] = useState('50');
  const [resMaxCap, setResMaxCap] = useState('300');
  const [resDurationMin, setResDurationMin] = useState('240');
  const [resPrepMin, setResPrepMin] = useState('60');
  const [resBufferMin, setResBufferMin] = useState('30');
  const [resAllowMulti, setResAllowMulti] = useState(false);
  const [resMaxPerDay, setResMaxPerDay] = useState('1');
  const [resBlockedDateInput, setResBlockedDateInput] = useState('');

  // Media Upload Form
  const [medTargetType, setMedTargetType] = useState<'LISTING' | 'SERVICE' | 'PACKAGE' | 'RESOURCE'>('LISTING');
  const [medTargetId, setMedTargetId] = useState('');
  const [medCaptionAr, setMedCaptionAr] = useState('');
  const [medFile, setMedFile] = useState<File | null>(null);

  const cities = SUPPORTED_LOCATIONS[0]?.cities ?? [];
  const districts = cities.find((c) => c.id === bizCityId)?.districts ?? ['القومية'];

  const authedFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const token = await getIdToken();
      if (!token) throw new Error('يرجى تسجيل الدخول أولاً.');
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.messageAr || json.error || `خطأ خادم HTTP ${res.status}`);
      }
      return json;
    },
    [getIdToken]
  );

  const loadBusinessCatalog = useCallback(async () => {
    if (!firebaseUser || !activeBusinessId) return;
    setLoadingCatalog(true);
    try {
      const [brRes, lstRes, srvRes, pkgRes, adnRes, resRes, medRes] = await Promise.all([
        authedFetch(`/api/v1/businesses/${activeBusinessId}/branches`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/listings`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/services`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/packages`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/add-ons`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/resources`),
        authedFetch(`/api/v1/businesses/${activeBusinessId}/media`),
      ]);
      const brList = (brRes.branches || []) as BranchRecord[];
      const lstList = (lstRes.listings || []) as ListingRecord[];
      const pkgList = (pkgRes.packages || []) as {
        package: PackageRecord;
        currentVersion: PackageVersionRecord | null;
      }[];
      const adnList = (adnRes.addOns || []) as AddOnRecord[];

      setBranches(brList);
      setListings(lstList);
      setServices((srvRes.services || []) as ServiceRecord[]);
      setPackages(pkgList);
      setAddOns(adnList);
      setResources((resRes.resources || []) as ResourceRecord[]);
      setMediaAssets((medRes.assets || []) as MediaAssetRecord[]);

      if (!lstBranchId && brList[0]) setLstBranchId(brList[0].id);
      if (!resBranchId && brList[0]) setResBranchId(brList[0].id);
      if (!srvListingId && lstList[0]) setSrvListingId(lstList[0].id);
      if (!pkgListingId && lstList[0]) setPkgListingId(lstList[0].id);
      if (!resListingId && lstList[0]) setResListingId(lstList[0].id);
      if (!medTargetId && lstList[0]) setMedTargetId(lstList[0].id);
      if (!attachPkgId && pkgList[0]) setAttachPkgId(pkgList[0].package.id);
      if (!attachAddOnId && adnList[0]) setAttachAddOnId(adnList[0].id);
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر تحميل كتالوج النشاط التجاري',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingCatalog(false);
    }
  }, [
    firebaseUser,
    activeBusinessId,
    authedFetch,
    lstBranchId,
    resBranchId,
    srvListingId,
    pkgListingId,
    resListingId,
    medTargetId,
    attachPkgId,
    attachAddOnId,
  ]);

  useEffect(() => {
    void loadBusinessCatalog();
  }, [loadBusinessCatalog]);

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setFeedback(null);
    try {
      const json = await authedFetch('/api/v1/businesses', {
        method: 'POST',
        body: JSON.stringify({
          legalName: bizLegalName,
          tradeNameAr: bizTradeNameAr,
          category: bizCategory,
          governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
          cityId: bizCityId,
        }),
      });
      await refreshBackendProfile();
      setActiveBusinessId(json.business.id);
      setBizLegalName('');
      setBizTradeNameAr('');
      setFeedback({
        tone: 'success',
        title: 'تم إنشاء النشاط التجاري بنجاح',
        desc: `تم تسجيل "${json.business.tradeNameAr}" وتعيينك كمالك للنشاط.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'فشل إنشاء النشاط التجاري',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/branches`, {
        method: 'POST',
        body: JSON.stringify({
          nameAr: brNameAr,
          governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
          cityId: bizCityId,
          districtAr: brDistrictAr,
          addressAr: brAddressAr,
          phonePublic: brPhone,
          isPrimary: branches.length === 0,
        }),
      });
      setBrNameAr('');
      setBrAddressAr('');
      await loadBusinessCatalog();
      setFeedback({ tone: 'success', title: 'تم إضافة الفرع بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إضافة الفرع',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/listings`, {
        method: 'POST',
        body: JSON.stringify({
          branchId: lstBranchId,
          titleAr: lstTitleAr,
          summaryAr: lstSummaryAr || undefined,
          category: lstCategory,
          governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
          cityId: bizCityId,
          districtAr: lstDistrictAr,
          pricingMode: lstPricingMode,
          startingPriceEgp: Number(lstPriceEgp),
        }),
      });
      setLstTitleAr('');
      setLstSummaryAr('');
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تم نشر العرض في السوق بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء العرض',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/services`, {
        method: 'POST',
        body: JSON.stringify({
          listingId: srvListingId,
          category: srvCategory,
          nameAr: srvNameAr,
          descriptionAr: srvDescAr,
          pricingMode: 'FIXED',
          basePriceEgp: Number(srvPriceEgp),
          unitType: srvUnitType,
        }),
      });
      setSrvNameAr('');
      setSrvDescAr('');
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تمت إضافة الخدمة الفردية بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إضافة الخدمة',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const deliverablesAr = pkgDeliverablesText
        .split('،')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      const categorySpecific =
        pkgCategory === 'MEDIA_COVERAGE' || pkgCategory === 'PHOTOGRAPHER'
          ? {
              cameraCount: Number(pkgCameraCount) || 1,
              droneIncluded: pkgDroneIncluded,
            }
          : {};
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/packages`, {
        method: 'POST',
        body: JSON.stringify({
          listingId: pkgListingId,
          category: pkgCategory,
          nameAr: pkgNameAr,
          pricingMode: pkgPricingMode,
          priceEgp: Number(pkgPriceEgp),
          priceMaxEgp: pkgPricingMode === 'RANGE' && pkgPriceMaxEgp ? Number(pkgPriceMaxEgp) : undefined,
          depositPercent: Number(pkgDepositPercent),
          includedCapacity: Number(pkgCapacity),
          durationMinutes: Number(pkgDurationMinutes),
          deliverablesAr: deliverablesAr.length > 0 ? deliverablesAr : ['تغطية شاملة حسب الاتفاق'],
          includedServiceIds: [],
          termsAr: pkgTermsAr,
          categorySpecific,
        }),
      });
      setPkgNameAr('');
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تم إنشاء الباقة بالإصدار التاريخي الأول (v1)' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء الباقة',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleIssueNewPackageVersion = async (pkg: PackageRecord, ver: PackageVersionRecord) => {
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const bumpedPrice = ver.priceEgp + 1000;
      const json = await authedFetch(
        `/api/v1/businesses/${activeBusinessId}/packages/${pkg.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            nameAr: pkg.nameAr,
            pricingMode: ver.pricingMode,
            priceEgp: bumpedPrice,
            priceMaxEgp: ver.priceMaxEgp,
            depositPercent: ver.depositPercent,
            includedCapacity: ver.includedCapacity,
            durationMinutes: ver.durationMinutes,
            deliverablesAr: ver.deliverablesAr,
            includedServiceIds: ver.includedServiceIds,
            termsAr: `${ver.termsAr} (تحديث إصدار ${pkg.currentVersionNumber + 1})`,
            categorySpecific: ver.categorySpecific,
          }),
        }
      );
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({
        tone: 'success',
        title: `تم إنشاء الإصدار v${json.version.versionNumber} للباقة دون المساس بالإصدارات القديمة`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إصدار نسخة جديدة للباقة',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleViewPackageVersions = async (pkg: PackageRecord) => {
    if (!activeBusinessId) return;
    const json = await authedFetch(
      `/api/v1/businesses/${activeBusinessId}/packages/${pkg.id}/versions`
    );
    setPackageVersionsModal({
      packageName: pkg.nameAr,
      versions: (json.versions || []) as PackageVersionRecord[],
    });
  };

  const handleCreateAddOn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/add-ons`, {
        method: 'POST',
        body: JSON.stringify({
          nameAr: adnNameAr,
          pricingMode: 'FIXED',
          priceEgp: Number(adnPriceEgp),
          isQuantitative: false,
          isVenueManaged: adnIsVenueManaged,
          sellerParty: adnSellerParty,
          sellerNameAr: adnSellerNameAr,
          executorParty: adnExecutorParty,
          executorNameAr: adnExecutorNameAr,
          liablePartyToCustomer: adnLiableParty,
          liablePartyNameAr: adnLiableNameAr,
        }),
      });
      setAdnNameAr('');
      await loadBusinessCatalog();
      setFeedback({ tone: 'success', title: 'تم توثيق الإضافة وسلسلة المسؤولية بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء الإضافة',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAttachAddOn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId || !attachPkgId || !attachAddOnId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await authedFetch(
        `/api/v1/businesses/${activeBusinessId}/packages/${attachPkgId}/add-ons`,
        {
          method: 'POST',
          body: JSON.stringify({
            addOnId: attachAddOnId,
            isIncludedByDefault: false,
          }),
        }
      );
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تم ربط الإضافة بالباقة بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر ربط الإضافة بالباقة',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const blockedDates = resBlockedDateInput
        .split(',')
        .map((d) => d.trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/resources`, {
        method: 'POST',
        body: JSON.stringify({
          branchId: resBranchId,
          listingId: resListingId,
          nameAr: resNameAr,
          resourceType: resType,
          minCapacity: Number(resMinCap),
          maxCapacity: Number(resMaxCap),
          bookingDurationMinutes: Number(resDurationMin),
          preparationTimeMinutes: Number(resPrepMin),
          bufferTimeMinutes: Number(resBufferMin),
          allowMultipleBookingsPerDay: resAllowMulti,
          maxBookingsPerDay: resAllowMulti ? Number(resMaxPerDay) : 1,
          workingHours: [],
          blockedDates,
        }),
      });
      setResNameAr('');
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تم إنشاء المورد المستقل وإعدادات التوافر بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'تعذر إنشاء المورد',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const toggleResourceStatus = async (resItem: ResourceRecord) => {
    if (!activeBusinessId) return;
    const nextStatus = resItem.status === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    await authedFetch(`/api/v1/businesses/${activeBusinessId}/resources/${resItem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadBusinessCatalog();
    onCatalogChanged?.();
  };

  const handleUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId || !medFile || !medTargetId) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const base64Content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذر قراءة الملف محلياً.'));
        reader.readAsDataURL(medFile);
      });
      await authedFetch(`/api/v1/businesses/${activeBusinessId}/media`, {
        method: 'POST',
        body: JSON.stringify({
          targetType: medTargetType,
          targetId: medTargetId,
          fileName: medFile.name,
          mimeType: medFile.type,
          base64Content,
          captionAr: medCaptionAr || undefined,
        }),
      });
      setMedFile(null);
      setMedCaptionAr('');
      await loadBusinessCatalog();
      onCatalogChanged?.();
      setFeedback({ tone: 'success', title: 'تم التحقق من الملف ورفعه وتخزينه بنجاح' });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'فشل رفع الوسائط',
        desc: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!activeBusinessId) return;
    await authedFetch(`/api/v1/businesses/${activeBusinessId}/media/${mediaId}`, {
      method: 'DELETE',
    });
    await loadBusinessCatalog();
    onCatalogChanged?.();
  };

  return (
    <section id="vendor-catalog" className="space-y-8">
      <div className="space-y-2 border-b border-[#E5E0D8] pb-6">
        <p className="text-xs font-semibold text-[#9A7B3E]">
          02. مساحة عمل مقدم الخدمة (Catalog, Versioning, Add-ons, Resources & Media)
        </p>
        <h2 className="font-display text-3xl font-bold text-[#1C1917]">
          إدارة النشاط التجاري، الباقات التاريخية، والموارد المستقلة
        </h2>
        <p className="text-sm text-[#57534E] max-w-3xl leading-relaxed">
          جميع العمليات محمية بالتحقق الخماسي (5-Point RBAC) على الخادم، وتنشئ تعديلات الباقات
          إصدارات تاريخية جديدة دون التأثير على الحجوزات السابقة.
        </p>
      </div>

      {!firebaseUser ? (
        <Alert
          tone="info"
          title="تسجيل الدخول مطلوب لإدارة الكتالوج"
          description="قم بتسجيل الدخول أو إنشاء حساب وتفعيل البريد من بوابة الحساب بالأسفل لإنشاء نشاط تجاري وإدارة عروضك ومواردك."
        />
      ) : (
        <div className="space-y-6">
          {feedback && (
            <Alert tone={feedback.tone} title={feedback.title} description={feedback.desc} />
          )}

          {/* Create Business Card */}
          <Card className="space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
              <Building2 className="w-5 h-5 text-[#0F4C3A]" aria-hidden="true" />
              <span>إنشاء نشاط تجاري جديد أو إدارة النشاط النشط</span>
            </div>

            {activeBusinessId ? (
              <div className="text-xs text-[#0F4C3A] font-semibold">
                النشاط النشط حالياً: <span className="font-mono">{activeBusinessId}</span>
              </div>
            ) : (
              <p className="text-xs text-[#57534E]">
                أنشئ نشاطك الأول ليتم ربطك به تلقائياً كـ <span className="font-mono">VENDOR_OWNER</span>.
              </p>
            )}

            <form
              onSubmit={handleCreateBusiness}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <InputField
                label="الاسم التجاري بالعربية"
                required
                placeholder="مثال: قاعة اللوتس بالزقازيق"
                value={bizTradeNameAr}
                onChange={(e) => setBizTradeNameAr(e.target.value)}
              />
              <InputField
                label="الاسم القانوني"
                required
                placeholder="شركة اللوتس للضيافة"
                value={bizLegalName}
                onChange={(e) => setBizLegalName(e.target.value)}
              />
              <SelectField
                label="الفئة الرئيسية"
                value={bizCategory}
                onChange={(e) => setBizCategory(e.target.value)}
                options={SERVICE_CATEGORIES.map((c) => ({ value: c.id, label: c.labelAr }))}
              />
              <SelectField
                label="المدينة"
                value={bizCityId}
                onChange={(e) => setBizCityId(e.target.value)}
                options={cities.map((c) => ({ value: c.id, label: c.nameAr }))}
              />
              <Button type="submit" isLoading={busyAction}>
                إنشاء نشاط تجاري
              </Button>
            </form>
          </Card>

          {activeBusinessId && (
            <div className="space-y-6">
              {/* Workspace Tabs */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg">
                {(
                  [
                    { id: 'BRANCHES_LISTINGS', label: `الفروع والعروض (${listings.length})` },
                    { id: 'SERVICES_PACKAGES', label: `الخدمات والباقات (${packages.length})` },
                    { id: 'ADDONS', label: `الإضافات والمسؤولية (${addOns.length})` },
                    { id: 'RESOURCES', label: `الموارد والتوافر (${resources.length})` },
                    { id: 'MEDIA', label: `الوسائط (${mediaAssets.length})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      tab === item.id
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {loadingCatalog ? (
                <LoadingSkeleton rows={4} />
              ) : (
                <>
                  {/* TAB 1: BRANCHES & LISTINGS */}
                  {tab === 'BRANCHES_LISTINGS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">إضافة فرع جديد</h3>
                        <form onSubmit={handleCreateBranch} className="space-y-3">
                          <InputField
                            label="اسم الفرع"
                            required
                            placeholder="فرع القومية - الزقازيق"
                            value={brNameAr}
                            onChange={(e) => setBrNameAr(e.target.value)}
                          />
                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="الحي"
                              value={brDistrictAr}
                              onChange={(e) => setBrDistrictAr(e.target.value)}
                              options={districts.map((d) => ({ value: d, label: d }))}
                            />
                            <InputField
                              label="هاتف الفرع"
                              required
                              numeric
                              value={brPhone}
                              onChange={(e) => setBrPhone(e.target.value)}
                            />
                          </div>
                          <InputField
                            label="العنوان التفصيلي"
                            required
                            placeholder="شارع طلبة عويضة بجوار..."
                            value={brAddressAr}
                            onChange={(e) => setBrAddressAr(e.target.value)}
                          />
                          <Button type="submit" isLoading={busyAction}>
                            حفظ الفرع
                          </Button>
                        </form>

                        <div className="pt-3 border-t border-[#E5E0D8] space-y-2">
                          <div className="text-xs font-semibold text-[#57534E]">
                            الفروع المسجلة ({branches.length})
                          </div>
                          {branches.map((b) => (
                            <div key={b.id} className="text-xs p-2.5 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg">
                              <span className="font-bold">{b.nameAr}</span> · {b.districtAr} ·{' '}
                              <span className="font-mono">{b.phonePublic}</span>
                            </div>
                          ))}
                        </div>
                      </Card>

                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">نشر عرض جديد (Listing)</h3>
                        {branches.length === 0 ? (
                          <EmptyState
                            title="أضف فرعاً أولاً"
                            description="يرتبط كل عرض بفرع فعلي داخل المحافظة لضمان دقة الموقع الجغرافي."
                          />
                        ) : (
                          <form onSubmit={handleCreateListing} className="space-y-3">
                            <SelectField
                              label="الفرع"
                              value={lstBranchId}
                              onChange={(e) => setLstBranchId(e.target.value)}
                              options={branches.map((b) => ({ value: b.id, label: b.nameAr }))}
                            />
                            <InputField
                              label="عنوان العرض"
                              required
                              placeholder="قاعة اللوتس الكبرى أو باقة تغطية إعلامية كاملة"
                              value={lstTitleAr}
                              onChange={(e) => setLstTitleAr(e.target.value)}
                            />
                            <InputField
                              label="وصف مختصر"
                              placeholder="نبذة دقيقة عن العرض والخدمات المشمولة"
                              value={lstSummaryAr}
                              onChange={(e) => setLstSummaryAr(e.target.value)}
                            />
                            <div className="grid grid-cols-2 gap-3">
                              <SelectField
                                label="الفئة (تمييز المصور عن التغطية الإعلامية)"
                                value={lstCategory}
                                onChange={(e) => setLstCategory(e.target.value)}
                                options={SERVICE_CATEGORIES.map((c) => ({
                                  value: c.id,
                                  label: c.labelAr,
                                }))}
                              />
                              <SelectField
                                label="الحي"
                                value={lstDistrictAr}
                                onChange={(e) => setLstDistrictAr(e.target.value)}
                                options={districts.map((d) => ({ value: d, label: d }))}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <SelectField
                                label="نمط التسعير"
                                value={lstPricingMode}
                                onChange={(e) => setLstPricingMode(e.target.value)}
                                options={PRICING_MODES.map((m) => ({ value: m.id, label: m.labelAr }))}
                              />
                              <InputField
                                label="السعر الابتدائي (EGP)"
                                type="number"
                                min={0}
                                numeric
                                value={lstPriceEgp}
                                onChange={(e) => setLstPriceEgp(e.target.value)}
                              />
                            </div>
                            <Button type="submit" isLoading={busyAction}>
                              نشر العرض
                            </Button>
                          </form>
                        )}
                      </Card>
                    </div>
                  )}

                  {/* TAB 2: SERVICES & VERSIONED PACKAGES */}
                  {tab === 'SERVICES_PACKAGES' && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card className="space-y-4">
                          <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
                            <Layers className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                            <span>إضافة خدمة فردية (Service)</span>
                          </div>
                          <form onSubmit={handleCreateService} className="space-y-3">
                            <SelectField
                              label="العرض المرتبط"
                              value={srvListingId}
                              onChange={(e) => setSrvListingId(e.target.value)}
                              options={listings.map((l) => ({ value: l.id, label: l.titleAr }))}
                            />
                            <SelectField
                              label="تصنيف الخدمة"
                              value={srvCategory}
                              onChange={(e) => setSrvCategory(e.target.value)}
                              options={SERVICE_CATEGORIES.map((c) => ({
                                value: c.id,
                                label: c.labelAr,
                              }))}
                            />
                            <InputField
                              label="اسم الخدمة"
                              required
                              placeholder="مثال: جلسة فوتو سيشن خارجية أو بث مباشر"
                              value={srvNameAr}
                              onChange={(e) => setSrvNameAr(e.target.value)}
                            />
                            <InputField
                              label="الوصف"
                              required
                              placeholder="تفاصيل التنفيذ والتسليم"
                              value={srvDescAr}
                              onChange={(e) => setSrvDescAr(e.target.value)}
                            />
                            <div className="grid grid-cols-2 gap-3">
                              <InputField
                                label="السعر الأساسي (EGP)"
                                type="number"
                                numeric
                                value={srvPriceEgp}
                                onChange={(e) => setSrvPriceEgp(e.target.value)}
                              />
                              <SelectField
                                label="وحدة التسعير"
                                value={srvUnitType}
                                onChange={(e) =>
                                  setSrvUnitType(
                                    e.target.value as 'PER_EVENT' | 'PER_HOUR' | 'PER_GUEST'
                                  )
                                }
                                options={[
                                  { value: 'PER_EVENT', label: 'لكل مناسبة' },
                                  { value: 'PER_HOUR', label: 'لكل ساعة' },
                                  { value: 'PER_GUEST', label: 'لكل ضيف' },
                                ]}
                              />
                            </div>
                            <Button type="submit" isLoading={busyAction} disabled={!srvListingId}>
                              إضافة الخدمة
                            </Button>
                          </form>
                        </Card>

                        <Card className="space-y-4">
                          <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
                            <PackagePlus className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                            <span>إنشاء باقة جديدة (Versioned Package)</span>
                          </div>
                          <form onSubmit={handleCreatePackage} className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <SelectField
                                label="العرض المرتبط"
                                value={pkgListingId}
                                onChange={(e) => setPkgListingId(e.target.value)}
                                options={listings.map((l) => ({ value: l.id, label: l.titleAr }))}
                              />
                              <SelectField
                                label="الفئة"
                                value={pkgCategory}
                                onChange={(e) => setPkgCategory(e.target.value)}
                                options={SERVICE_CATEGORIES.map((c) => ({
                                  value: c.id,
                                  label: c.labelAr,
                                }))}
                              />
                            </div>
                            <InputField
                              label="اسم الباقة"
                              required
                              placeholder="الباقة الذهبية للأفراح"
                              value={pkgNameAr}
                              onChange={(e) => setPkgNameAr(e.target.value)}
                            />
                            <div className="grid grid-cols-3 gap-2">
                              <SelectField
                                label="نمط السعر"
                                value={pkgPricingMode}
                                onChange={(e) => setPkgPricingMode(e.target.value)}
                                options={PRICING_MODES.map((m) => ({ value: m.id, label: m.labelAr }))}
                              />
                              <InputField
                                label="السعر (EGP)"
                                type="number"
                                numeric
                                value={pkgPriceEgp}
                                onChange={(e) => setPkgPriceEgp(e.target.value)}
                              />
                              {pkgPricingMode === 'RANGE' ? (
                                <InputField
                                  label="الحد الأقصى (EGP)"
                                  type="number"
                                  numeric
                                  value={pkgPriceMaxEgp}
                                  onChange={(e) => setPkgPriceMaxEgp(e.target.value)}
                                />
                              ) : (
                                <InputField
                                  label="العربون %"
                                  type="number"
                                  numeric
                                  value={pkgDepositPercent}
                                  onChange={(e) => setPkgDepositPercent(e.target.value)}
                                />
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <InputField
                                label="السعة المشمولة"
                                type="number"
                                numeric
                                value={pkgCapacity}
                                onChange={(e) => setPkgCapacity(e.target.value)}
                              />
                              <InputField
                                label="المدة (دقيقة)"
                                type="number"
                                numeric
                                value={pkgDurationMinutes}
                                onChange={(e) => setPkgDurationMinutes(e.target.value)}
                              />
                            </div>
                            {(pkgCategory === 'MEDIA_COVERAGE' || pkgCategory === 'PHOTOGRAPHER') && (
                              <div className="grid grid-cols-2 gap-3 items-center">
                                <InputField
                                  label="عدد الكاميرات"
                                  type="number"
                                  numeric
                                  value={pkgCameraCount}
                                  onChange={(e) => setPkgCameraCount(e.target.value)}
                                />
                                <label className="flex items-center gap-2 text-xs font-semibold pt-5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={pkgDroneIncluded}
                                    onChange={(e) => setPkgDroneIncluded(e.target.checked)}
                                  />
                                  <span>يشمل تصوير درون (Drone)</span>
                                </label>
                              </div>
                            )}
                            <InputField
                              label="المخرجات (مفصولة بفاصلة عربية ،)"
                              value={pkgDeliverablesText}
                              onChange={(e) => setPkgDeliverablesText(e.target.value)}
                            />
                            <InputField
                              label="الشروط والأحكام"
                              value={pkgTermsAr}
                              onChange={(e) => setPkgTermsAr(e.target.value)}
                            />
                            <Button type="submit" isLoading={busyAction} disabled={!pkgListingId}>
                              حفظ الباقة كإصدار v1
                            </Button>
                          </form>
                        </Card>
                      </div>

                      {/* Packages List with Versioning Actions */}
                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">
                          الباقات المسجلة وسجل الإصدارات ({packages.length})
                        </h3>
                        <div className="space-y-3">
                          {packages.map(({ package: pkg, currentVersion }) => (
                            <div
                              key={pkg.id}
                              className="p-4 border border-[#E5E0D8] rounded-xl bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-4"
                            >
                              <div className="space-y-1">
                                <div className="text-xs font-mono text-[#9A7B3E]">
                                  الإصدار الحالي: v{pkg.currentVersionNumber} · {pkg.currentVersionId}
                                </div>
                                <div className="text-sm font-bold text-[#1C1917]">{pkg.nameAr}</div>
                                {currentVersion && (
                                  <div className="text-xs text-[#57534E] tabular-nums">
                                    {formatEgp(currentVersion.priceEgp)} · عربون{' '}
                                    {currentVersion.depositPercent}%
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {currentVersion && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    isLoading={busyAction}
                                    onClick={() =>
                                      void handleIssueNewPackageVersion(pkg, currentVersion)
                                    }
                                  >
                                    إصدار نسخة جديدة (+1,000 EGP)
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleViewPackageVersions(pkg)}
                                >
                                  <History className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>عرض سجل الإصدارات</span>
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {packageVersionsModal && (
                          <div className="p-4 border border-[#0F4C3A] rounded-xl bg-white space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="text-sm font-bold text-[#1C1917]">
                                سجل الإصدارات غير القابلة للتعديل: {packageVersionsModal.packageName}
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setPackageVersionsModal(null)}
                              >
                                إغلاق
                              </Button>
                            </div>
                            {packageVersionsModal.versions.map((v) => (
                              <div
                                key={v.id}
                                className="text-xs p-2.5 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg flex items-center justify-between tabular-nums"
                              >
                                <span>
                                  <strong className="font-mono">v{v.versionNumber}</strong> ·{' '}
                                  {formatEgp(v.priceEgp)} · {v.termsAr}
                                </span>
                                <span className="font-mono text-[#57534E]">{v.id}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    </div>
                  )}

                  {/* TAB 3: ADD-ONS & VENUE-MANAGED ACCOUNTABILITY */}
                  {tab === 'ADDONS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">
                          إنشاء إضافة وتحديد سلسلة المسؤولية (Add-on Accountability)
                        </h3>
                        <form onSubmit={handleCreateAddOn} className="space-y-3">
                          <InputField
                            label="اسم الإضافة"
                            required
                            placeholder="مثال: بوفيه حلويات شرقية أو فرقة زفة"
                            value={adnNameAr}
                            onChange={(e) => setAdnNameAr(e.target.value)}
                          />
                          <InputField
                            label="السعر (EGP)"
                            type="number"
                            numeric
                            value={adnPriceEgp}
                            onChange={(e) => setAdnPriceEgp(e.target.value)}
                          />

                          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={adnIsVenueManaged}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setAdnIsVenueManaged(checked);
                                if (checked) setAdnLiableParty('VENUE');
                              }}
                            />
                            <span>إضافة مُدارة عبر القاعة (Venue-Managed Add-on)</span>
                          </label>

                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="الجهة البائعة (Seller)"
                              value={adnSellerParty}
                              onChange={(e) =>
                                setAdnSellerParty(e.target.value as 'VENUE' | 'VENDOR')
                              }
                              options={[
                                { value: 'VENUE', label: RESPONSIBILITY_PARTY_LABELS.VENUE },
                                { value: 'VENDOR', label: RESPONSIBILITY_PARTY_LABELS.VENDOR },
                              ]}
                            />
                            <InputField
                              label="اسم الجهة البائعة"
                              required
                              placeholder="قاعة اللوتس"
                              value={adnSellerNameAr}
                              onChange={(e) => setAdnSellerNameAr(e.target.value)}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="الجهة المنفّذة فعلياً (Executor)"
                              value={adnExecutorParty}
                              onChange={(e) =>
                                setAdnExecutorParty(
                                  e.target.value as 'VENUE' | 'VENDOR' | 'EXTERNAL_PARTNER'
                                )
                              }
                              options={[
                                {
                                  value: 'EXTERNAL_PARTNER',
                                  label: RESPONSIBILITY_PARTY_LABELS.EXTERNAL_PARTNER,
                                },
                                { value: 'VENUE', label: RESPONSIBILITY_PARTY_LABELS.VENUE },
                                { value: 'VENDOR', label: RESPONSIBILITY_PARTY_LABELS.VENDOR },
                              ]}
                            />
                            <InputField
                              label="اسم المنفّذ الفعلي"
                              required
                              placeholder="مثال: شركة النور للصوتيات (طرف خارجي)"
                              value={adnExecutorNameAr}
                              onChange={(e) => setAdnExecutorNameAr(e.target.value)}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="المسؤول أمام العميل (Liable Party)"
                              value={adnLiableParty}
                              onChange={(e) =>
                                setAdnLiableParty(e.target.value as 'VENUE' | 'VENDOR')
                              }
                              options={[
                                { value: 'VENUE', label: RESPONSIBILITY_PARTY_LABELS.VENUE },
                                { value: 'VENDOR', label: RESPONSIBILITY_PARTY_LABELS.VENDOR },
                              ]}
                            />
                            <InputField
                              label="اسم الجهة المسؤولة أمام العميل"
                              required
                              placeholder="إدارة قاعة اللوتس"
                              value={adnLiableNameAr}
                              onChange={(e) => setAdnLiableNameAr(e.target.value)}
                            />
                          </div>

                          <Button type="submit" isLoading={busyAction}>
                            حفظ الإضافة وتوثيق المسؤولية
                          </Button>
                        </form>
                      </Card>

                      <Card className="space-y-5">
                        <div className="space-y-3">
                          <h3 className="text-base font-bold text-[#1C1917]">
                            ربط إضافة بباقة (PACKAGE_ADD_ON)
                          </h3>
                          <form onSubmit={handleAttachAddOn} className="space-y-3">
                            <SelectField
                              label="الباقة"
                              value={attachPkgId}
                              onChange={(e) => setAttachPkgId(e.target.value)}
                              options={packages.map((p) => ({
                                value: p.package.id,
                                label: p.package.nameAr,
                              }))}
                            />
                            <SelectField
                              label="الإضافة"
                              value={attachAddOnId}
                              onChange={(e) => setAttachAddOnId(e.target.value)}
                              options={addOns.map((a) => ({ value: a.id, label: a.nameAr }))}
                            />
                            <Button
                              type="submit"
                              isLoading={busyAction}
                              disabled={!attachPkgId || !attachAddOnId}
                            >
                              ربط الإضافة بالباقة
                            </Button>
                          </form>
                        </div>

                        <div className="pt-4 border-t border-[#E5E0D8] space-y-2">
                          <div className="text-xs font-semibold text-[#57534E]">
                            الإضافات المسجلة ({addOns.length})
                          </div>
                          {addOns.map((a) => (
                            <div
                              key={a.id}
                              className="p-3 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg text-xs space-y-1"
                            >
                              <div className="font-bold flex justify-between">
                                <span>{a.nameAr}</span>
                                <span className="tabular-nums text-[#0F4C3A]">
                                  {formatEgp(a.priceEgp)}
                                </span>
                              </div>
                              <div className="text-[#57534E]">
                                البائع: {a.sellerNameAr} · المنفّذ: {a.executorNameAr} · المسؤول
                                أمام العميل: <strong>{a.liablePartyNameAr}</strong>
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    </div>
                  )}

                  {/* TAB 4: INDEPENDENT RESOURCES & AVAILABILITY */}
                  {tab === 'RESOURCES' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <Card className="space-y-4">
                        <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
                          <CalendarCheck2 className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                          <span>إضافة مورد قابل للحجز المستقل (Resource)</span>
                        </div>
                        <form onSubmit={handleCreateResource} className="space-y-3">
                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="الفرع"
                              value={resBranchId}
                              onChange={(e) => setResBranchId(e.target.value)}
                              options={branches.map((b) => ({ value: b.id, label: b.nameAr }))}
                            />
                            <SelectField
                              label="العرض المرتبط"
                              value={resListingId}
                              onChange={(e) => setResListingId(e.target.value)}
                              options={listings.map((l) => ({ value: l.id, label: l.titleAr }))}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <InputField
                              label="اسم المورد"
                              required
                              placeholder="قاعة أ الرئيسية / قاعة ب الفرعية"
                              value={resNameAr}
                              onChange={(e) => setResNameAr(e.target.value)}
                            />
                            <SelectField
                              label="نوع المورد"
                              value={resType}
                              onChange={(e) => setResType(e.target.value)}
                              options={RESOURCE_TYPES.map((r) => ({ value: r.id, label: r.labelAr }))}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <InputField
                              label="الحد الأدنى للسعة"
                              type="number"
                              numeric
                              value={resMinCap}
                              onChange={(e) => setResMinCap(e.target.value)}
                            />
                            <InputField
                              label="السعة القصوى"
                              type="number"
                              numeric
                              value={resMaxCap}
                              onChange={(e) => setResMaxCap(e.target.value)}
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <InputField
                              label="مدة الحجز (د)"
                              type="number"
                              numeric
                              value={resDurationMin}
                              onChange={(e) => setResDurationMin(e.target.value)}
                            />
                            <InputField
                              label="وقت التجهيز (د)"
                              type="number"
                              numeric
                              value={resPrepMin}
                              onChange={(e) => setResPrepMin(e.target.value)}
                            />
                            <InputField
                              label="الفاصل (Buffer د)"
                              type="number"
                              numeric
                              value={resBufferMin}
                              onChange={(e) => setResBufferMin(e.target.value)}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3 items-center">
                            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={resAllowMulti}
                                onChange={(e) => setResAllowMulti(e.target.checked)}
                              />
                              <span>السماح بتعدد الحجوزات في نفس اليوم</span>
                            </label>
                            {resAllowMulti && (
                              <InputField
                                label="الحد الأقصى للحجوزات باليوم"
                                type="number"
                                min={1}
                                max={10}
                                numeric
                                value={resMaxPerDay}
                                onChange={(e) => setResMaxPerDay(e.target.value)}
                              />
                            )}
                          </div>

                          <InputField
                            label="تواريخ محجوبة (YYYY-MM-DD مفصولة بفاصلة)"
                            numeric
                            placeholder="2026-12-25, 2026-12-31"
                            value={resBlockedDateInput}
                            onChange={(e) => setResBlockedDateInput(e.target.value)}
                          />

                          <Button
                            type="submit"
                            isLoading={busyAction}
                            disabled={!resBranchId || !resListingId}
                          >
                            إنشاء المورد
                          </Button>
                        </form>
                      </Card>

                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">
                          الموارد النشطة وإعداداتها المستقلة ({resources.length})
                        </h3>
                        <div className="space-y-3">
                          {resources.map((r) => (
                            <div
                              key={r.id}
                              className="p-3.5 bg-[#FAF9F7] border border-[#E5E0D8] rounded-xl space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="font-bold text-sm text-[#1C1917]">{r.nameAr}</span>{' '}
                                  · <span className="font-mono">{r.resourceType}</span>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void toggleResourceStatus(r)}
                                >
                                  {r.status === 'ACTIVE' ? 'تحويل لصيانة' : 'تفعيل المورد'}
                                </Button>
                              </div>
                              <div className="text-[#57534E] tabular-nums">
                                الحالة: <strong>{r.status}</strong> · السعة: {r.minCapacity}-
                                {r.maxCapacity} · المدة: {r.bookingDurationMinutes} د · تجهيز/فاصل:{' '}
                                {r.preparationTimeMinutes}/{r.bufferTimeMinutes} د ·{' '}
                                {r.allowMultipleBookingsPerDay
                                  ? `متعدد (${r.maxBookingsPerDay}/يوم)`
                                  : 'حجز واحد باليوم'}
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    </div>
                  )}

                  {/* TAB 5: MEDIA STORAGE */}
                  {tab === 'MEDIA' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <Card className="space-y-4">
                        <div className="flex items-center gap-2 text-base font-bold text-[#1C1917]">
                          <UploadCloud className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                          <span>رفع صورة أو فيديو مع التحقق الأمني على الخادم</span>
                        </div>
                        <form onSubmit={handleUploadMedia} className="space-y-3">
                          <div className="grid grid-cols-2 gap-3">
                            <SelectField
                              label="نوع العنصر المرتبط"
                              value={medTargetType}
                              onChange={(e) => {
                                const t = e.target.value as
                                  | 'LISTING'
                                  | 'SERVICE'
                                  | 'PACKAGE'
                                  | 'RESOURCE';
                                setMedTargetType(t);
                                if (t === 'LISTING' && listings[0]) setMedTargetId(listings[0].id);
                                if (t === 'SERVICE' && services[0]) setMedTargetId(services[0].id);
                                if (t === 'PACKAGE' && packages[0])
                                  setMedTargetId(packages[0].package.id);
                                if (t === 'RESOURCE' && resources[0]) setMedTargetId(resources[0].id);
                              }}
                              options={[
                                { value: 'LISTING', label: 'عرض (Listing)' },
                                { value: 'SERVICE', label: 'خدمة (Service)' },
                                { value: 'PACKAGE', label: 'باقة (Package)' },
                                { value: 'RESOURCE', label: 'مورد (Resource)' },
                              ]}
                            />
                            <SelectField
                              label="العنصر المستهدف"
                              value={medTargetId}
                              onChange={(e) => setMedTargetId(e.target.value)}
                              options={
                                medTargetType === 'LISTING'
                                  ? listings.map((x) => ({ value: x.id, label: x.titleAr }))
                                  : medTargetType === 'SERVICE'
                                    ? services.map((x) => ({ value: x.id, label: x.nameAr }))
                                    : medTargetType === 'PACKAGE'
                                      ? packages.map((x) => ({
                                          value: x.package.id,
                                          label: x.package.nameAr,
                                        }))
                                      : resources.map((x) => ({ value: x.id, label: x.nameAr }))
                              }
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-sm font-semibold text-[#1C1917]">
                              ملف الصورة أو الفيديو (JPEG/PNG/WebP/MP4/WebM)
                            </label>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                              onChange={(e) => setMedFile(e.target.files?.[0] ?? null)}
                              className="w-full text-xs border border-[#E5E0D8] rounded-lg p-2 bg-white"
                            />
                          </div>

                          <InputField
                            label="تعليق توضيحي (اختياري)"
                            placeholder="صورة القاعة الرئيسية بالإضاءة الكاملة"
                            value={medCaptionAr}
                            onChange={(e) => setMedCaptionAr(e.target.value)}
                          />

                          <Button type="submit" isLoading={busyAction} disabled={!medFile || !medTargetId}>
                            رفع والتحقق على الخادم
                          </Button>
                        </form>
                      </Card>

                      <Card className="space-y-4">
                        <h3 className="text-base font-bold text-[#1C1917]">
                          الوسائط المرفوعة ({mediaAssets.length})
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {mediaAssets.map((m) => (
                            <div
                              key={m.id}
                              className="border border-[#E5E0D8] rounded-xl overflow-hidden bg-[#FAF9F7]"
                            >
                              {m.mediaKind === 'IMAGE' ? (
                                <img
                                  src={m.publicUrl}
                                  alt={m.captionAr || m.id}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-32 object-cover"
                                />
                              ) : (
                                <video src={m.publicUrl} controls className="w-full h-32 object-cover" />
                              )}
                              <div className="p-3 flex items-center justify-between gap-2 text-xs">
                                <div className="truncate">
                                  <div className="font-semibold text-[#1C1917]">
                                    {m.captionAr || m.targetType}
                                  </div>
                                  <div className="font-mono text-[11px] text-[#57534E]">
                                    {Math.round(m.sizeBytes / 1024)} KB · {m.mimeType}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleDeleteMedia(m.id)}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
