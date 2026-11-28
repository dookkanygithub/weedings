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

export const SERVICE_CATEGORIES = [
  { id: 'WEDDING_HALL', labelAr: 'قاعات أفراح وفنادق' },
  { id: 'PHOTOGRAPHY', labelAr: 'تصوير فوتوغرافي وفيديو' },
  { id: 'BEAUTY_MAKEUP', labelAr: 'ميكب ارتست وتجميل' },
  { id: 'FLORAL_DECOR', labelAr: 'كوش وديكور وزهور' },
  { id: 'CATERING', labelAr: 'ضيافة وبوفيه مفتوح' },
  { id: 'ZAFAA_SOUND', labelAr: 'زفة وصوتيات وإضاءة' },
] as const;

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
