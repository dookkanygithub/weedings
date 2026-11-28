import rateLimit from 'express-rate-limit';

export const generalApiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    messageAr: 'تم تجاوز الحد المسموح من الطلبات. يرجى المحاولة بعد دقيقة.',
  },
});

export const sensitiveMutationRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'SENSITIVE_RATE_LIMIT_EXCEEDED',
    messageAr: 'تم تجاوز الحد المسموح للعمليات الحساسة. يرجى الانتظار قليلاً.',
  },
});
