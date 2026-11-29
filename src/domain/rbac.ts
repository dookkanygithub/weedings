export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  VENDOR_OWNER = 'VENDOR_OWNER',
  VENDOR_STAFF = 'VENDOR_STAFF',
  ADMIN = 'ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum BusinessMemberRole {
  VENDOR_OWNER = 'VENDOR_OWNER',
  VENDOR_STAFF = 'VENDOR_STAFF',
}

export enum Permission {
  LISTING_READ = 'listing:read',
  LISTING_WRITE = 'listing:write',
  BOOKING_CREATE = 'booking:create',
  BOOKING_READ_OWN = 'booking:read_own',
  BOOKING_READ_BUSINESS = 'booking:read_business',
  BOOKING_MANAGE_BUSINESS = 'booking:manage_business',
  QUOTATION_WRITE = 'quotation:write',
  FINANCE_READ_BUSINESS = 'finance:read_business',
  FINANCE_APPROVE_SETTLEMENT = 'finance:approve_settlement',
  MEMBER_READ = 'member:read',
  MEMBER_MANAGE = 'member:manage',
  ADMIN_MODERATE = 'admin:moderate',
  AUDIT_READ = 'audit:read',
  SYSTEM_MANAGE_DECISIONS = 'system:manage_decisions',
}

export const PRIMARY_ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.CUSTOMER]: [
    Permission.LISTING_READ,
    Permission.BOOKING_CREATE,
    Permission.BOOKING_READ_OWN,
  ],
  [UserRole.VENDOR_STAFF]: [
    Permission.LISTING_READ,
    Permission.BOOKING_CREATE,
    Permission.BOOKING_READ_OWN,
    Permission.BOOKING_READ_BUSINESS,
    Permission.MEMBER_READ,
  ],
  [UserRole.VENDOR_OWNER]: [
    Permission.LISTING_READ,
    Permission.LISTING_WRITE,
    Permission.BOOKING_CREATE,
    Permission.BOOKING_READ_OWN,
    Permission.BOOKING_READ_BUSINESS,
    Permission.BOOKING_MANAGE_BUSINESS,
    Permission.QUOTATION_WRITE,
    Permission.FINANCE_READ_BUSINESS,
    Permission.MEMBER_READ,
    Permission.MEMBER_MANAGE,
    Permission.AUDIT_READ,
  ],
  [UserRole.ADMIN]: [
    Permission.LISTING_READ,
    Permission.LISTING_WRITE,
    Permission.BOOKING_READ_OWN,
    Permission.BOOKING_READ_BUSINESS,
    Permission.BOOKING_MANAGE_BUSINESS,
    Permission.FINANCE_READ_BUSINESS,
    Permission.ADMIN_MODERATE,
    Permission.AUDIT_READ,
  ],
  [UserRole.SUPER_ADMIN]: Object.values(Permission),
};

export const BUSINESS_ROLE_PERMISSIONS: Record<BusinessMemberRole, Permission[]> = {
  [BusinessMemberRole.VENDOR_OWNER]: [
    Permission.LISTING_READ,
    Permission.LISTING_WRITE,
    Permission.BOOKING_READ_BUSINESS,
    Permission.BOOKING_MANAGE_BUSINESS,
    Permission.QUOTATION_WRITE,
    Permission.FINANCE_READ_BUSINESS,
    Permission.MEMBER_READ,
    Permission.MEMBER_MANAGE,
    Permission.AUDIT_READ,
  ],
  [BusinessMemberRole.VENDOR_STAFF]: [
    Permission.LISTING_READ,
    Permission.BOOKING_READ_BUSINESS,
    Permission.MEMBER_READ,
  ],
};

export const BUSINESS_SCOPED_PERMISSIONS = new Set<Permission>([
  Permission.LISTING_READ,
  Permission.LISTING_WRITE,
  Permission.BOOKING_READ_OWN,
  Permission.BOOKING_READ_BUSINESS,
  Permission.BOOKING_MANAGE_BUSINESS,
  Permission.QUOTATION_WRITE,
  Permission.FINANCE_READ_BUSINESS,
  Permission.MEMBER_READ,
  Permission.MEMBER_MANAGE,
  Permission.AUDIT_READ,
]);

export function resolveEffectiveBusinessPermissions(
  primaryRole: UserRole,
  businessRole?: BusinessMemberRole,
  customPermissions: Permission[] = []
): Set<Permission> {
  if (primaryRole === UserRole.SUPER_ADMIN) {
    return new Set(Object.values(Permission));
  }
  if (primaryRole === UserRole.ADMIN) {
    return new Set(PRIMARY_ROLE_PERMISSIONS[UserRole.ADMIN]);
  }
  if (!businessRole) {
    return new Set();
  }
  const base = BUSINESS_ROLE_PERMISSIONS[businessRole] ?? [];
  const safeCustom = customPermissions.filter((p) => BUSINESS_SCOPED_PERMISSIONS.has(p));
  return new Set([...base, ...safeCustom]);
}

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  [UserRole.CUSTOMER]: 'عميل / عروسين',
  [UserRole.VENDOR_OWNER]: 'مالك نشاط تجاري',
  [UserRole.VENDOR_STAFF]: 'موظف نشاط تجاري',
  [UserRole.ADMIN]: 'مشرف المنصة',
  [UserRole.SUPER_ADMIN]: 'مدير النظام الأعلى',
};
