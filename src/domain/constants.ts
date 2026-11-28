export const PLATFORM_DEFAULTS = {
  currency: 'EGP' as const,
  timezone: 'Africa/Cairo' as const,
  locale: 'ar-EG' as const,
  defaultGovernorateId: 'gov_sharqia',
  defaultCityId: 'city_zagazig',
} as const;

export interface GovernorateConfig {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  cities: {
    id: string;
    nameAr: string;
    nameEn: string;
    isLaunchCity: boolean;
    districts: string[];
  }[];
}

export const SUPPORTED_LOCATIONS: GovernorateConfig[] = [
  {
    id: 'gov_sharqia',
    nameAr: 'محافظة الشرقية',
    nameEn: 'Ash Sharqia',
    isActive: true,
    cities: [
      {
        id: 'city_zagazig',
        nameAr: 'الزقازيق',
        nameEn: 'Zagazig',
        isLaunchCity: true,
        districts: [
          'القومية',
          'فلل الجامعة',
          'وسط البلد',
          'شارع المحافظة',
          'المنشية',
          'الغشام',
          'حي الزهور',
          'طريق ميت غمر',
        ],
      },
      {
        id: 'city_10th_ramadan',
        nameAr: 'العاشر من رمضان',
        nameEn: '10th of Ramadan',
        isLaunchCity: false,
        districts: ['الأردنية', 'المجاورة الأولى', 'مركز المدينة'],
      },
      {
        id: 'city_bilbeis',
        nameAr: 'بلبيس',
        nameEn: 'Bilbeis',
        isLaunchCity: false,
        districts: ['وسط بلبيس', 'طريق القاهرة بلبيس'],
      },
      {
        id: 'city_minya_alqamh',
        nameAr: 'منيا القمح',
        nameEn: 'Minya Al Qamh',
        isLaunchCity: false,
        districts: ['وسط منيا القمح', 'شارع الحرية'],
      },
    ],
  },
];

/**
 * Explicit distinction between Photographer (مصور فوتوغرافي وفيديو زفاف)
 * and Media Coverage (تغطية إعلامية وبث مباشر وريلز متعددة الكاميرات).
 */
export const SERVICE_CATEGORIES = [
  { id: 'WEDDING_HALL', labelAr: 'قاعات أفراح وفنادق', descriptionAr: 'قاعات رئيسية وفرعية وحدائق احتفالات' },
  { id: 'PHOTOGRAPHER', labelAr: 'مصور فوتوغرافي (Photographer)', descriptionAr: 'جلسات تصوير العروسين والألبوم والفيديو الخاص' },
  { id: 'MEDIA_COVERAGE', labelAr: 'تغطية إعلامية (Media Coverage)', descriptionAr: 'تغطية شاملة متعددة الكاميرات وريلز فوري وبث مباشر' },
  { id: 'BEAUTY_MAKEUP', labelAr: 'ميكب ارتست وتجميل', descriptionAr: 'تجهيز العروس ومرافقيها' },
  { id: 'FLORAL_DECOR', labelAr: 'كوش وديكور وزهور', descriptionAr: 'تصميم الكوشة وتنسيق الزهور والإضاءة الديكورية' },
  { id: 'CATERING', labelAr: 'ضيافة وبوفيه مفتوح', descriptionAr: 'بوفيهات، مشروبات، وخدمة ضيافة' },
  { id: 'ZAFAA_SOUND', labelAr: 'زفة وصوتيات وإضاءة', descriptionAr: 'فرق زفة، DJ، وتجهيزات صوتية' },
] as const;

export type ServiceCategoryId = (typeof SERVICE_CATEGORIES)[number]['id'];

export const CATEGORY_LABELS_AR: Record<ServiceCategoryId, string> = SERVICE_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item.labelAr;
    return acc;
  },
  {} as Record<ServiceCategoryId, string>
);

export const PRICING_MODES = [
  { id: 'FIXED', labelAr: 'سعر ثابت' },
  { id: 'STARTING_FROM', labelAr: 'يبدأ من' },
  { id: 'RANGE', labelAr: 'نطاق أسعار' },
  { id: 'ON_REQUEST', labelAr: 'حسب الطلب' },
] as const;

export type PricingMode = (typeof PRICING_MODES)[number]['id'];

export const RESOURCE_TYPES = [
  { id: 'MAIN_HALL', labelAr: 'قاعة رئيسية' },
  { id: 'SUB_HALL', labelAr: 'قاعة فرعية / ملحق' },
  { id: 'PHOTOGRAPHER', labelAr: 'مصور مستقل' },
  { id: 'TEAM', labelAr: 'فريق عمل / تغطية' },
  { id: 'CAR', labelAr: 'سيارة زفاف' },
  { id: 'EQUIPMENT', labelAr: 'معدات صوت وإضاءة' },
] as const;

export type ResourceTypeId = (typeof RESOURCE_TYPES)[number]['id'];

export const RESPONSIBILITY_PARTY_LABELS: Record<'VENUE' | 'VENDOR' | 'EXTERNAL_PARTNER', string> = {
  VENUE: 'إدارة القاعة / المنشأة',
  VENDOR: 'مقدم الخدمة الرئيسي',
  EXTERNAL_PARTNER: 'طرف خارجي منفّذ',
};

export const MEDIA_CONSTRAINTS = {
  allowedImageMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  allowedVideoMimeTypes: ['video/mp4', 'video/webm'] as const,
  maxImageSizeBytes: 5 * 1024 * 1024, // 5 MB
  maxVideoSizeBytes: 50 * 1024 * 1024, // 50 MB
} as const;

export function formatEgp(amountPiastresOrEgp: number, inPiastres = false): string {
  const value = inPiastres ? amountPiastresOrEgp / 100 : amountPiastresOrEgp;
  return new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCairoDateTime(isoDate: string | Date): string {
  const date = typeof isoDate === 'string' ? new Date(isoDate) : isoDate;
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: PLATFORM_DEFAULTS.timezone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
