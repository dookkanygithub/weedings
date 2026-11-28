import rateLimit from 'express-rate-limit';

const isVitest = Boolean(process.env.VITEST);

export const generalApiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isVitest ? 1000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    messageAr: 'تم تجاوز الحد المسموح من الطلبات. يرجى المحاولة بعد دقيقة.',
  },
});

export const sensitiveMutationRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isVitest ? 500 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'SENSITIVE_RATE_LIMIT_EXCEEDED',
    messageAr: 'تم تجاوز الحد المسموح للعمليات الحساسة. يرجى الانتظار قليلاً.',
  },
});
