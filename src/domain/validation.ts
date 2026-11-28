import { z } from 'zod';
import { BusinessMemberRole, Permission } from './rbac.ts';

export const ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;
export const PHONE_EG_REGEX = /^(\+20|0)1[0125][0-9]{8}$/;

export const safeIdSchema = z
  .string()
  .trim()
  .regex(ID_REGEX, 'المعرف غير صالح: يُسمح فقط بالأحرف والأرقام والشرطات');

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2, 'الاسم قصير جداً').max(80, 'الاسم طويل جداً'),
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    phoneNumber: z
      .string()
      .trim()
      .regex(PHONE_EG_REGEX, 'رقم الهاتف المصري غير صحيح')
      .optional()
      .or(z.literal('')),
  })
  .strict();

export const createBusinessSchema = z
  .object({
    legalName: z.string().trim().min(3).max(120),
    tradeNameAr: z.string().trim().min(3).max(100),
    category: z.enum([
      'WEDDING_HALL',
      'PHOTOGRAPHY',
      'BEAUTY_MAKEUP',
      'FLORAL_DECOR',
      'CATERING',
      'ZAFAA_SOUND',
    ]),
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
  })
  .strict();

export const addBusinessMemberSchema = z
  .object({
    userId: safeIdSchema,
    memberRole: z.nativeEnum(BusinessMemberRole),
    permissions: z.array(z.nativeEnum(Permission)).max(15).default([]),
    allowedBranchIds: z.array(safeIdSchema).max(20).default([]),
  })
  .strict();

export const createListingSchema = z
  .object({
    branchId: safeIdSchema,
    titleAr: z.string().trim().min(4).max(120),
    category: z.enum([
      'WEDDING_HALL',
      'PHOTOGRAPHY',
      'BEAUTY_MAKEUP',
      'FLORAL_DECOR',
      'CATERING',
      'ZAFAA_SOUND',
    ]),
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    districtAr: z.string().trim().min(2).max(60),
    startingPriceEgp: z.number().int().min(100).max(5_000_000),
  })
  .strict();

export const createBookingSchema = z
  .object({
    eventId: safeIdSchema,
    businessId: safeIdSchema,
    branchId: safeIdSchema,
    listingId: safeIdSchema,
    resourceId: safeIdSchema.optional(),
    eventDateCairo: z.string().datetime({ offset: true }),
    subtotalEgp: z.number().int().min(100).max(5_000_000),
    depositRequiredEgp: z.number().int().min(0).max(5_000_000),
  })
  .strict();

export const updateBookingStatusSchema = z
  .object({
    status: z.enum([
      'AWAITING_DEPOSIT',
      'CONFIRMED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED_CUSTOMER',
      'CANCELLED_VENDOR',
      'DISPUTED',
    ]),
    reasonAr: z.string().trim().min(2).max(300).optional(),
  })
  .strict();

export const updateProductDecisionSchema = z
  .object({
    titleAr: z.string().trim().min(3).max(120),
    descriptionAr: z.string().trim().min(5).max(500),
    valueJson: z.record(z.string(), z.unknown()),
  })
  .strict();
