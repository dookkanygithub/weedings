import React, { useState } from 'react';
import { ErrorBoundary } from './client/components/ErrorBoundary';
import { Button } from './client/design-system/components';
import { AuthProvider, useAuth } from './client/firebase/AuthContext';
import { AuthAndRbacPortal } from './client/sections/AuthAndRbacPortal';
import { DesignSystemShowcase } from './client/sections/DesignSystemShowcase';
import { MarketplaceSearchSection } from './client/sections/MarketplaceSearchSection';
import { SchemaExplorerSection } from './client/sections/SchemaExplorerSection';
import { TraceabilityMatrixSection } from './client/sections/TraceabilityMatrixSection';
import { VendorCatalogWorkspace } from './client/sections/VendorCatalogWorkspace';

function AppShell() {
  const { firebaseUser } = useAuth();
  const [heroImgError, setHeroImgError] = useState(false);
  const [searchRefreshSignal, setSearchRefreshSignal] = useState(0);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917] flex flex-col">
      {/* Top Bar Contract: 3 exact zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#FAF9F7]/95 backdrop-blur-xs border-b border-[#E5E0D8]">
        <div className="max-w-[1200px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title Wordmark (1 line, no attached tags) */}
          <a
            href="#top"
            className="font-display text-2xl font-bold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0"
          >
            زفاف الشرقية
          </a>

          {/* Zone 2: 5 single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-[#57534E]">
            <a
              href="#marketplace-search"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              البحث والاستعراض
            </a>
            <a
              href="#vendor-catalog"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              إدارة الكتالوج
            </a>
            <a
              href="#schema"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              مخطط البيانات
            </a>
            <a
              href="#auth-rbac"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              الأمان والصلاحيات
            </a>
            <a
              href="#traceability"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              مصفوفة التتبع
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <Button size="sm" onClick={() => scrollToSection('auth-rbac')}>
              {firebaseUser ? 'بوابة الحساب' : 'تسجيل الدخول'}
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-12 space-y-20">
        {/* Hero Split Section */}
        <section className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#57534E]">
                <span>نطاق الإطلاق الأول: الزقازيق · محافظة الشرقية</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">EGP · Africa/Cairo</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#1C1917] leading-[1.2] text-balance">
                منصة حجز خدمات الأفراح والمناسبات في الزقازيق والشرقية
              </h1>
              <p className="text-base text-[#57534E] leading-relaxed max-w-xl">
                إدارة متكاملة للأنشطة التجارية والفروع والخدمات، إصدارات تاريخية للباقات، توثيق
                مسؤولية إضافات القاعات، محرك توافر مستقل للموارد، وتخزين وسائط موثّق وبحث منظم.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button size="lg" onClick={() => scrollToSection('marketplace-search')}>
                  استعراض السوق والبحث
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => scrollToSection('vendor-catalog')}
                >
                  إدارة الكتالوج والموارد
                </Button>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-[#E5E0D8] bg-[#F3F1ED] min-h-[280px]">
              {!heroImgError ? (
                <img
                  src="/src/assets/images/zagazig_wedding_hall_hero_1795863093617.jpg"
                  alt="قاعة أفراح فاخرة مهيأة للاحتفالات في الزقازيق"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                  <span className="font-display text-2xl font-bold text-[#1C1917]">
                    زفاف الشرقية
                  </span>
                  <span className="text-sm text-[#57534E] mt-2">
                    الزقازيق · محافظة الشرقية
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 4-Column Summary Strip Below Hero Split */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-6 border-t border-[#E5E0D8]">
            {[
              { label: 'كتالوج وموارد', value: 'باقات مؤرخة + موارد مستقلة' },
              { label: 'مسؤولية الإضافات', value: 'بائع · منفّذ · مسؤول أمام العميل' },
              { label: 'الأمان والتحقق', value: '5 بوابات RBAC + فحص وسائط' },
              { label: 'الثوابت الإقليمية', value: 'EGP · Africa/Cairo' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white border border-[#E5E0D8] rounded-xl p-4 space-y-1"
              >
                <div className="text-xs text-[#57534E]">{item.label}</div>
                <div className="text-sm font-bold text-[#1C1917] tabular-nums">
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        <MarketplaceSearchSection refreshSignal={searchRefreshSignal} />
        <VendorCatalogWorkspace
          onCatalogChanged={() => setSearchRefreshSignal((n) => n + 1)}
        />
        <DesignSystemShowcase />
        <SchemaExplorerSection />
        <AuthAndRbacPortal />
        <TraceabilityMatrixSection />
      </main>

      <footer className="border-t border-[#E5E0D8] bg-white py-8 mt-16">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#57534E]">
          <span>زفاف الشرقية · المرحلتان 1 و 2: التأسيس، الكتالوج، التوافر، والبحث المنظم</span>
          <span className="font-mono">Zagazig, Sharqia · EGP · Africa/Cairo</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
