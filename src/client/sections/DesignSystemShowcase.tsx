import React, { useState } from 'react';
import floralStageImg from '../../assets/images/wedding_floral_stage_card_1795863093827.jpg';
import { formatEgp, SUPPORTED_LOCATIONS } from '../../domain/constants';
import {
  Alert,
  Button,
  Card,
  DataTable,
  InputField,
  SelectField,
  type TableColumn,
} from '../design-system/components';

interface VenueSampleRow {
  id: string;
  name: string;
  district: string;
  capacity: number;
  depositEgp: number;
  statusText: string;
}

const REFERENCE_CATALOG_ROWS: VenueSampleRow[] = [
  {
    id: 'ref-1',
    name: 'معيار بطاقة قاعة احتفالات (مرجع التصميم)',
    district: 'الزقازيق · القومية',
    capacity: 350,
    depositEgp: 15000,
    statusText: 'نشط',
  },
  {
    id: 'ref-2',
    name: 'معيار باقة تصوير سينمائي (مرجع التصميم)',
    district: 'الزقازيق · فلل الجامعة',
    capacity: 1,
    depositEgp: 3500,
    statusText: 'معلق للمراجعة',
  },
  {
    id: 'ref-3',
    name: 'معيار تنسيق كوشة وزهور (مرجع التصميم)',
    district: 'الزقازيق · شارع المحافظة',
    capacity: 120,
    depositEgp: 4200,
    statusText: 'نشط',
  },
];

export function DesignSystemShowcase() {
  const [tableState, setTableState] = useState<'populated' | 'loading' | 'empty' | 'error'>(
    'populated'
  );
  const [selectedDistrict, setSelectedDistrict] = useState('القومية');
  const [samplePrice, setSamplePrice] = useState('25000');
  const [phoneInput, setPhoneInput] = useState('01012345678');
  const [imgErrorPrimary, setImgErrorPrimary] = useState(false);
  const [specimenFeedback, setSpecimenFeedback] = useState<string | null>(null);

  const phoneValid = /^(\+20|0)1[0125][0-9]{8}$/.test(phoneInput.trim());

  const zagazigDistricts =
    SUPPORTED_LOCATIONS[0].cities.find((c) => c.id === 'city_zagazig')?.districts ?? [];

  const columns: TableColumn<VenueSampleRow>[] = [
    { key: 'name', header: 'نموذج البند', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'district', header: 'النطاق الجغرافي', render: (r) => <span className="text-[#57534E]">{r.district}</span> },
    { key: 'capacity', header: 'السعة', numeric: true, render: (r) => r.capacity },
    { key: 'deposit', header: 'العربون (EGP)', numeric: true, render: (r) => formatEgp(r.depositEgp) },
    { key: 'status', header: 'الحالة', render: (r) => <span className="text-xs font-semibold text-[#0F4C3A]">{r.statusText}</span> },
  ];

  return (
    <section id="design-system" className="space-y-10">
      <div className="space-y-2 border-b border-[#E5E0D8] pb-6">
        <p className="text-xs font-semibold text-[#9A7B3E]">
          01. نظام التصميم العربي المتجاوب (RTL)
        </p>
        <h2 className="font-display text-3xl font-bold text-[#1C1917]">
          الهوية البصرية والمكوّنات الأساسية
        </h2>
        <p className="text-sm text-[#57534E] max-w-2xl leading-relaxed">
          تلتزم المنصة بتوزيع لوني 60-30-10، وخطوط عربية ثنائية الوزن (Amiri للعناوين وCairo
          للنصوص وIBM Plex Mono للأرقام الجدولية بعملة EGP)، مع التزام كامل باتجاه RTL وتباين
          WCAG AA.
        </p>
      </div>

      {/* Colors & Typography */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-[#1C1917]">لوحة الألوان (60-30-10)</h3>
              <p className="text-xs text-[#57534E] mt-1">
                خلفية عاجية دافئة بنسبة 60%، أسطح وحدود محايدة بنسبة 30%، وأخضر نيلي عميق بنسبة 10%.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { name: 'الخلفية 60%', hex: '#FAF9F7', bg: 'bg-[#FAF9F7]', darkText: true },
                { name: 'السطح 30%', hex: '#F3F1ED', bg: 'bg-[#F3F1ED]', darkText: true },
                { name: 'الأخضر النيلي 10%', hex: '#0F4C3A', bg: 'bg-[#0F4C3A]', darkText: false },
                { name: 'النحاسي الوقور', hex: '#9A7B3E', bg: 'bg-[#9A7B3E]', darkText: false },
              ].map((swatch) => (
                <div key={swatch.hex} className="space-y-1.5">
                  <div
                    className={`h-16 rounded-lg border border-[#E5E0D8] flex items-end p-2 ${swatch.bg}`}
                  >
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        swatch.darkText ? 'text-[#1C1917]' : 'text-white'
                      }`}
                    >
                      {swatch.hex}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-[#1C1917]">{swatch.name}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#1C1917]">التدرج الطباعي والأرقام الجدولية</h3>
              <p className="text-xs text-[#57534E] mt-1">
                عناوين Display بخط Amiri، نصوص واجهة بخط Cairo، وأرقام مالية محاذية عمودياً.
              </p>
            </div>
            <div className="space-y-3 pt-2 border-t border-[#E5E0D8]">
              <div className="font-display text-2xl font-bold text-[#1C1917]">
                ليلة العمر في قلب الشرقية
              </div>
              <div className="text-sm text-[#57534E] leading-relaxed">
                نصوص القراءة اليومية بمقاس 15–16 بكسل وارتفاع سطر 1.6 لراحة العين على الشاشات.
              </div>
              <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
                <span className="font-mono tabular-nums font-semibold text-[#0F4C3A]">
                  {formatEgp(Number(samplePrice) || 25000)}
                </span>
                <span className="text-[#57534E]">·</span>
                <span className="font-mono tabular-nums text-[#57534E]">Africa/Cairo</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Buttons & Service Card Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card className="lg:col-span-7 flex flex-col justify-between">
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-bold text-[#1C1917]">الأزرار وحالات التفاعل</h3>
              <p className="text-xs text-[#57534E] mt-1">
                ارتفاع لا يقل عن 40px، نص في سطر واحد، وتباين واضح لحالة التركيز والتعطيل.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={() => setSpecimenFeedback('نمط Primary: اعتماد الحجز')}>
                اعتماد الحجز
              </Button>
              <Button variant="secondary" onClick={() => setSpecimenFeedback('نمط Secondary: حفظ المسودة')}>
                حفظ المسودة
              </Button>
              <Button variant="outline" onClick={() => setSpecimenFeedback('نمط Outline: تعديل الباقة')}>
                تعديل الباقة
              </Button>
              <Button variant="danger" onClick={() => setSpecimenFeedback('نمط Danger: إلغاء الطلب')}>
                إلغاء الطلب
              </Button>
              <Button variant="primary" isLoading>
                جاري الحفظ
              </Button>
              <Button variant="outline" disabled>
                غير متاح
              </Button>
            </div>
            {specimenFeedback && (
              <div className="text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/5 border border-[#0F4C3A]/20 rounded-lg px-3 py-2">
                معاينة التفاعل: {specimenFeedback}
              </div>
            )}
            <div className="pt-4 border-t border-[#E5E0D8] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SelectField
                label="الحي / المنطقة (الزقازيق)"
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                options={zagazigDistricts.map((d) => ({ value: d, label: d }))}
                helperText="التوسع المستقبلي يضيف مدناً دون تعديل القاعدة."
              />
              <InputField
                label="ميزانية الباقة التقديرية (EGP)"
                numeric
                value={samplePrice}
                onChange={(e) => setSamplePrice(e.target.value.replace(/[^0-9]/g, ''))}
                helperText="القيم تُخزن كأعداد صحيحة بالجنيه المصري."
              />
              <div className="sm:col-span-2">
                <InputField
                  label="رقم الهاتف المصري للتواصل"
                  numeric
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  errorText={
                    phoneValid ? undefined : 'يرجى إدخال رقم محمول مصري صحيح مثل 01012345678'
                  }
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Reference Service Card (Zero-Pill Metadata + Generated Image + Fallback) */}
        <Card padding="p-0" className="lg:col-span-5 overflow-hidden flex flex-col">
          <div className="aspect-[4/3] w-full bg-[#F3F1ED] relative overflow-hidden border-b border-[#E5E0D8]">
            {!imgErrorPrimary ? (
              <img
                src={floralStageImg}
                alt="نموذج تصميمي لبطاقة خدمة تنسيق كوشة وزهور في الزقازيق"
                referrerPolicy="no-referrer"
                onError={() => setImgErrorPrimary(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#F3F1ED] to-[#E5E0D8]">
                <span className="font-display text-lg font-bold text-[#1C1917]">
                  نموذج بطاقة خدمة
                </span>
                <span className="text-xs text-[#57534E] mt-1">الزقازيق · محافظة الشرقية</span>
              </div>
            )}
          </div>
          <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#57534E]">
                <span>كوش وديكور وزهور</span>
                <span aria-hidden="true">·</span>
                <span>الزقازيق، {selectedDistrict}</span>
              </div>
              <h4 className="font-display text-xl font-bold text-[#1C1917]">
                قالب بطاقة عرض الخدمة القياسي
              </h4>
              <p className="text-sm text-[#57534E] leading-relaxed">
                مثال مرجعي لبطاقة الخدمة في نظام التصميم بدون شارات ملونة متراكمة، مع إبراز
                السعر بعملة EGP وزر إجراء واحد واضح.
              </p>
            </div>
            <div className="pt-4 border-t border-[#E5E0D8] flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#57534E]">يبدأ من</div>
                <div className="font-mono tabular-nums text-base font-bold text-[#0F4C3A]">
                  {formatEgp(Number(samplePrice) || 25000)}
                </div>
              </div>
              <Button variant="primary" size="sm" onClick={() => setTableState('populated')}>
                معاينة التفاصيل
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Alerts Showcase */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Alert
          tone="success"
          title="تم التحقق من توافر القاعة بتوقيت القاهرة"
          description="الموعد متاح ويمكن تثبيت الحجز المبدئي عبر RESOURCE_HOLD."
        />
        <Alert
          tone="warning"
          title="نشاط تجاري قيد التوثيق الإداري"
          description="لا تظهر العروض للعملاء قبل اعتماد verificationStatus = VERIFIED."
        />
        <Alert
          tone="error"
          title="تم رفض الطلب لعدم كفاية الصلاحية (403 Forbidden)"
          description="المستخدم لا ينتمي إلى BUSINESS_MEMBER الخاص بهذا النشاط التجاري."
        />
        <Alert
          tone="info"
          title="التحقق بالهاتف جاهز حسب إعدادات المشروع"
          description="يعمل المصادق بالبريد وكلمة المرور وGoogle Sign-In افتراضياً دون مزود SMS مدفوع."
        />
      </div>

      {/* Data Table & Interactive State Completeness */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#1C1917]">
              الجدول القياسي وحالات البيانات (State Completeness)
            </h3>
            <p className="text-xs text-[#57534E]">
              بدّل الحالة لمعاينة العرض الفعلي، التحميل، البيانات الفارغة، وحالة الخطأ.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg">
            {(
              [
                { id: 'populated', label: 'بيانات مكتملة' },
                { id: 'loading', label: 'جاري التحميل' },
                { id: 'empty', label: 'بيانات فارغة' },
                { id: 'error', label: 'حالة خطأ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTableState(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tableState === tab.id
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={REFERENCE_CATALOG_ROWS}
          keyExtractor={(r) => r.id}
          state={tableState}
          onRetry={() => setTableState('populated')}
          onResetFilter={() => setTableState('populated')}
        />
      </div>
    </section>
  );
}
