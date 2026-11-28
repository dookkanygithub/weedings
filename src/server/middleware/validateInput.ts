import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        messageAr: 'بيانات الطلب غير صالحة أو تحتوي على حقول غير مصرح بها.',
        details: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateParamId(paramName: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const val = req.params[paramName];
    if (typeof val !== 'string' || !/^[a-zA-Z0-9_-]{3,128}$/.test(val)) {
      res.status(400).json({
        error: 'INVALID_ID',
        messageAr: `المعرف (${paramName}) غير صالح.`,
      });
      return;
    }
    next();
  };
}
