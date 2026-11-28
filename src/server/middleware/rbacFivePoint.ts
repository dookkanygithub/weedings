import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type {
  AuditLogRecord,
  BusinessMemberRecord,
  UserRecord,
} from '../../domain/entities.ts';
import {
  Permission,
  PRIMARY_ROLE_PERMISSIONS,
  resolveEffectiveBusinessPermissions,
  UserRole,
} from '../../domain/rbac.ts';
import type { TokenVerifier, VerifiedCallerToken } from '../firebaseAdmin.ts';
import type { IDataRepository } from '../repositories/dataRepository.ts';

export interface AuthSecurityContext {
  token: VerifiedCallerToken;
  user: UserRecord;
  targetBusinessId?: string;
  businessMember?: BusinessMemberRecord | null;
  effectivePermissions: Set<Permission>;
  scopedResource?: {
    collection: string;
    id: string;
    businessId?: string;
    branchId?: string;
    customerId?: string;
  };
}

declare global {
  namespace Express {
    interface Request {
      securityContext?: AuthSecurityContext;
      callerToken?: VerifiedCallerToken;
    }
  }
}

export interface FivePointRbacOptions {
  action: string;
  targetCollection: string;
  requiredPermission: Permission;
  allowedPrimaryRoles?: UserRole[];
  requireVerifiedEmail?: boolean;
  allowAdminOverride?: boolean;
  requireBusinessMembership?: boolean;
  resolveBusinessId?: (req: Request) => string | undefined;
  resolveResourceScope?: (
    req: Request,
    repo: IDataRepository
  ) => Promise<{
    found: boolean;
    id: string;
    businessId?: string;
    branchId?: string;
    customerId?: string;
  }>;
}

function hashIp(ip: string | undefined): string {
  return crypto.createHash('sha256').update(ip ?? 'unknown').digest('hex').slice(0, 16);
}

async function writeAudit(
  repo: IDataRepository,
  params: {
    actorUserId: string;
    actorPrimaryRole: UserRole;
    businessId?: string;
    action: string;
    targetCollection: string;
    targetDocumentId: string;
    outcome: AuditLogRecord['outcome'];
    reason?: string;
    ip?: string;
  }
): Promise<void> {
  try {
    await repo.appendAuditLog({
      id: `aud_${crypto.randomUUID()}`,
      actorUserId: params.actorUserId,
      actorPrimaryRole: params.actorPrimaryRole,
      businessId: params.businessId,
      action: params.action,
      targetCollection: params.targetCollection,
      targetDocumentId: params.targetDocumentId,
      outcome: params.outcome,
      reason: params.reason,
      ipHash: hashIp(params.ip),
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Never mask primary auth response if audit persistence fails in non-IAM mode
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/**
 * Lightweight Point-1 middleware for initial account synchronization (`/auth/sync`).
 */
export function requireVerifiedTokenOnly(tokenVerifier: TokenVerifier) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        pointFailed: 1,
        messageAr: 'مطلوب رمز مصادقة صالح (Firebase ID Token).',
      });
      return;
    }
    try {
      req.callerToken = await tokenVerifier(rawToken);
      next();
    } catch {
      res.status(401).json({
        error: 'INVALID_TOKEN',
        pointFailed: 1,
        messageAr: 'فشل التحقق من هوية المستخدم أو انتهت صلاحية الجلسة.',
      });
    }
  };
}

/**
 * 5-Point Backend RBAC Middleware:
 * (1) Identity (Firebase ID Token)
 * (2) Primary Role (authoritative DB lookup)
 * (3) Business Membership (multi-business BUSINESS_MEMBER check)
 * (4) Resource / Booking Ownership & Branch Scope
 * (5) Operation Permission
 */
export function enforceFivePointRbac(
  repo: IDataRepository,
  tokenVerifier: TokenVerifier,
  options: FivePointRbacOptions
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // --- POINT 1: User Identity (Firebase ID Token) ---
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        pointFailed: 1,
        messageAr: 'غير مصرح: يجب إرفاق رمز الهوية (Bearer Token).',
      });
      return;
    }

    let token: VerifiedCallerToken;
    try {
      token = await tokenVerifier(rawToken);
    } catch {
      res.status(401).json({
        error: 'INVALID_TOKEN',
        pointFailed: 1,
        messageAr: 'غير مصرح: رمز الهوية غير صالح أو منتهي الصلاحية.',
      });
      return;
    }

    if (options.requireVerifiedEmail && !token.emailVerified) {
      await writeAudit(repo, {
        actorUserId: token.uid,
        actorPrimaryRole: UserRole.CUSTOMER,
        action: options.action,
        targetCollection: options.targetCollection,
        targetDocumentId: 'none',
        outcome: 'DENIED_403',
        reason: 'EMAIL_NOT_VERIFIED',
        ip: req.ip,
      });
      res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
        pointFailed: 1,
        messageAr: 'ممنوع: يجب تفعيل البريد الإلكتروني قبل تنفيذ هذه العملية الحساسة.',
      });
      return;
    }

    // --- POINT 2: Authoritative Primary Role ---
    const user = await repo.getUserById(token.uid, { callerToken: rawToken });
    if (!user) {
      await writeAudit(repo, {
        actorUserId: token.uid,
        actorPrimaryRole: UserRole.CUSTOMER,
        action: options.action,
        targetCollection: options.targetCollection,
        targetDocumentId: 'none',
        outcome: 'DENIED_403',
        reason: 'USER_PROFILE_MISSING',
        ip: req.ip,
      });
      res.status(403).json({
        error: 'USER_NOT_PROVISIONED',
        pointFailed: 2,
        messageAr: 'ممنوع: ملف المستخدم غير مسجل أو لم تكتمل تهيئة الصلاحيات.',
      });
      return;
    }

    if (user.status !== 'ACTIVE') {
      await writeAudit(repo, {
        actorUserId: user.id,
        actorPrimaryRole: user.primaryRole,
        action: options.action,
        targetCollection: options.targetCollection,
        targetDocumentId: 'none',
        outcome: 'DENIED_403',
        reason: `ACCOUNT_${user.status}`,
        ip: req.ip,
      });
      res.status(403).json({
        error: 'ACCOUNT_INACTIVE',
        pointFailed: 2,
        messageAr: 'ممنوع: الحساب موقوف أو غير نشط.',
      });
      return;
    }

    if (options.allowedPrimaryRoles && !options.allowedPrimaryRoles.includes(user.primaryRole)) {
      await writeAudit(repo, {
        actorUserId: user.id,
        actorPrimaryRole: user.primaryRole,
        action: options.action,
        targetCollection: options.targetCollection,
        targetDocumentId: 'none',
        outcome: 'DENIED_403',
        reason: 'PRIMARY_ROLE_FORBIDDEN',
        ip: req.ip,
      });
      res.status(403).json({
        error: 'FORBIDDEN_PRIMARY_ROLE',
        pointFailed: 2,
        messageAr: 'ممنوع: الدور الأساسي لحسابك لا يسمح بهذه العملية.',
      });
      return;
    }

    const isPlatformAdmin =
      user.primaryRole === UserRole.ADMIN || user.primaryRole === UserRole.SUPER_ADMIN;
    const adminOverrideActive = isPlatformAdmin && (options.allowAdminOverride ?? true);

    // --- POINT 4 pre-lookup if resource carries businessId/customerId ---
    let scopedResource:
      | {
          found: boolean;
          id: string;
          businessId?: string;
          branchId?: string;
          customerId?: string;
        }
      | undefined;

    if (options.resolveResourceScope) {
      scopedResource = await options.resolveResourceScope(req, repo);
      if (!scopedResource.found) {
        res.status(404).json({
          error: 'RESOURCE_NOT_FOUND',
          messageAr: 'العنصر المطلوب غير موجود.',
        });
        return;
      }
    }

    const targetBusinessId =
      options.resolveBusinessId?.(req) ?? scopedResource?.businessId;

    // --- POINT 3: Target Business Membership (`BUSINESS_MEMBER`) ---
    let businessMember: BusinessMemberRecord | null = null;

    if (options.requireBusinessMembership || (targetBusinessId && !adminOverrideActive && user.primaryRole !== UserRole.CUSTOMER)) {
      if (!targetBusinessId) {
        res.status(400).json({
          error: 'BUSINESS_ID_REQUIRED',
          pointFailed: 3,
          messageAr: 'معرف النشاط التجاري مطلوب للتحقق من العضوية.',
        });
        return;
      }

      if (!adminOverrideActive) {
        businessMember = await repo.getBusinessMember(targetBusinessId, user.id, {
          callerToken: rawToken,
        });
        if (!businessMember || businessMember.status !== 'ACTIVE') {
          await writeAudit(repo, {
            actorUserId: user.id,
            actorPrimaryRole: user.primaryRole,
            businessId: targetBusinessId,
            action: options.action,
            targetCollection: options.targetCollection,
            targetDocumentId: scopedResource?.id ?? 'none',
            outcome: 'DENIED_403',
            reason: 'NOT_ACTIVE_BUSINESS_MEMBER',
            ip: req.ip,
          });
          res.status(403).json({
            error: 'FORBIDDEN_BUSINESS_MEMBERSHIP',
            pointFailed: 3,
            messageAr: 'ممنوع: ليس لديك عضوية نشطة في هذا النشاط التجاري.',
          });
          return;
        }
      }
    }

    // --- POINT 4: Resource / Booking Ownership & Branch Scope ---
    if (scopedResource && !adminOverrideActive) {
      if (user.primaryRole === UserRole.CUSTOMER && !businessMember) {
        if (scopedResource.customerId !== user.id) {
          await writeAudit(repo, {
            actorUserId: user.id,
            actorPrimaryRole: user.primaryRole,
            businessId: targetBusinessId,
            action: options.action,
            targetCollection: options.targetCollection,
            targetDocumentId: scopedResource.id,
            outcome: 'DENIED_403',
            reason: 'CUSTOMER_OWNERSHIP_MISMATCH',
            ip: req.ip,
          });
          res.status(403).json({
            error: 'FORBIDDEN_RESOURCE_OWNERSHIP',
            pointFailed: 4,
            messageAr: 'ممنوع: لا تملك صلاحية الوصول إلى بيانات عميل آخر.',
          });
          return;
        }
      } else {
        // Business member scope check
        if (
          targetBusinessId &&
          scopedResource.businessId &&
          scopedResource.businessId !== targetBusinessId
        ) {
          await writeAudit(repo, {
            actorUserId: user.id,
            actorPrimaryRole: user.primaryRole,
            businessId: targetBusinessId,
            action: options.action,
            targetCollection: options.targetCollection,
            targetDocumentId: scopedResource.id,
            outcome: 'DENIED_403',
            reason: 'CROSS_BUSINESS_RESOURCE_MISMATCH',
            ip: req.ip,
          });
          res.status(403).json({
            error: 'FORBIDDEN_RESOURCE_SCOPE',
            pointFailed: 4,
            messageAr: 'ممنوع: هذا المورد يتبع نشاطاً تجارياً آخر.',
          });
          return;
        }

        if (
          businessMember &&
          businessMember.allowedBranchIds.length > 0 &&
          scopedResource.branchId &&
          !businessMember.allowedBranchIds.includes(scopedResource.branchId)
        ) {
          await writeAudit(repo, {
            actorUserId: user.id,
            actorPrimaryRole: user.primaryRole,
            businessId: targetBusinessId,
            action: options.action,
            targetCollection: options.targetCollection,
            targetDocumentId: scopedResource.id,
            outcome: 'DENIED_403',
            reason: 'BRANCH_SCOPE_DENIED',
            ip: req.ip,
          });
          res.status(403).json({
            error: 'FORBIDDEN_BRANCH_SCOPE',
            pointFailed: 4,
            messageAr: 'ممنوع: صلاحياتك مقيدة بفروع محددة لا تشمل هذا الفرع.',
          });
          return;
        }
      }
    }

    // --- POINT 5: Fine-Grained Operation Permission ---
    let effectivePermissions: Set<Permission>;
    if (isPlatformAdmin) {
      effectivePermissions = new Set(PRIMARY_ROLE_PERMISSIONS[user.primaryRole]);
    } else if (businessMember) {
      effectivePermissions = resolveEffectiveBusinessPermissions(
        user.primaryRole,
        businessMember.memberRole,
        businessMember.permissions
      );
    } else {
      effectivePermissions = new Set(PRIMARY_ROLE_PERMISSIONS[user.primaryRole]);
    }

    if (!effectivePermissions.has(options.requiredPermission)) {
      await writeAudit(repo, {
        actorUserId: user.id,
        actorPrimaryRole: user.primaryRole,
        businessId: targetBusinessId,
        action: options.action,
        targetCollection: options.targetCollection,
        targetDocumentId: scopedResource?.id ?? 'none',
        outcome: 'DENIED_403',
        reason: `MISSING_PERMISSION_${options.requiredPermission}`,
        ip: req.ip,
      });
      res.status(403).json({
        error: 'FORBIDDEN_OPERATION_PERMISSION',
        pointFailed: 5,
        requiredPermission: options.requiredPermission,
        messageAr: 'ممنوع: لا تملك الصلاحية التنفيذية المطلوبة لهذه العملية.',
      });
      return;
    }

    req.securityContext = {
      token,
      user,
      targetBusinessId,
      businessMember,
      effectivePermissions,
      scopedResource: scopedResource
        ? {
            collection: options.targetCollection,
            id: scopedResource.id,
            businessId: scopedResource.businessId,
            branchId: scopedResource.branchId,
            customerId: scopedResource.customerId,
          }
        : undefined,
    };

    next();
  };
}
