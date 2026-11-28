import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C3A] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-[#0F4C3A] text-white hover:bg-[#0B3A2C]',
    secondary: 'bg-[#F3F1ED] text-[#1C1917] border border-[#E5E0D8] hover:bg-[#EAE6DF]',
    outline: 'bg-white text-[#1C1917] border border-[#E5E0D8] hover:bg-[#FAF9F7]',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B]',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'min-h-[40px] px-4 py-2 text-xs',
    md: 'min-h-[42px] px-5 py-2.5 text-sm',
    lg: 'min-h-[46px] px-6 py-3 text-base',
  };

  return (
    <button
      disabled={disabled || isLoading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function Card({
  children,
  className = '',
  padding = 'p-6',
}: {
  children: React.ReactNode;
  className?: string;
  padding?: string;
}) {
  return (
    <div
      className={`bg-white border border-[#E5E0D8] rounded-xl ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

export type AlertTone = 'success' | 'warning' | 'error' | 'info';

export function Alert({
  tone,
  title,
  description,
  action,
}: {
  tone: AlertTone;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  const styles: Record<
    AlertTone,
    { container: string; iconColor: string; label: string; Icon: typeof CheckCircle2 }
  > = {
    success: {
      container: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]',
      iconColor: 'text-[#15803D]',
      label: 'نجاح',
      Icon: CheckCircle2,
    },
    warning: {
      container: 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]',
      iconColor: 'text-[#B45309]',
      label: 'تنبيه',
      Icon: AlertTriangle,
    },
    error: {
      container: 'bg-[#FEF2F2] border-[#FECACA] text-[#7F1D1D]',
      iconColor: 'text-[#B91C1C]',
      label: 'خطأ',
      Icon: AlertCircle,
    },
    info: {
      container: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]',
      iconColor: 'text-[#1D4ED8]',
      label: 'معلومة',
      Icon: Info,
    },
  };

  const { container, iconColor, label, Icon } = styles[tone];

  return (
    <div
      role="status"
      className={`border rounded-xl p-4 flex items-start justify-between gap-4 ${container}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
        <div className="space-y-1">
          <div className="text-sm font-semibold">
            <span className="sr-only">{label}: </span>
            {title}
          </div>
          {description && <p className="text-xs leading-relaxed opacity-90">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  errorText?: string;
  numeric?: boolean;
}

export function InputField({
  label,
  helperText,
  errorText,
  numeric = false,
  id,
  className = '',
  ...rest
}: InputFieldProps) {
  const inputId = id || `field_${label.replace(/\s+/g, '_')}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-semibold text-[#1C1917]">
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full min-h-[42px] px-3.5 py-2 bg-white border rounded-lg text-sm text-[#1C1917] placeholder:text-[#78716C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C3A] ${
          errorText ? 'border-[#B91C1C]' : 'border-[#E5E0D8]'
        } ${numeric ? 'tabular-nums font-mono text-left dir-ltr' : ''} ${className}`}
        {...rest}
      />
      {errorText ? (
        <p className="text-xs text-[#B91C1C] font-medium flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{errorText}</span>
        </p>
      ) : (
        helperText && <p className="text-xs text-[#57534E]">{helperText}</p>
      )}
    </div>
  );
}

export interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: { value: string; label: string }[];
  helperText?: string;
}

export function SelectField({
  label,
  options,
  helperText,
  id,
  className = '',
  ...rest
}: SelectFieldProps) {
  const selectId = id || `select_${label.replace(/\s+/g, '_')}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-sm font-semibold text-[#1C1917]">
        {label}
      </label>
      <select
        id={selectId}
        className={`w-full min-h-[42px] px-3.5 py-2 bg-white border border-[#E5E0D8] rounded-lg text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C3A] ${className}`}
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {helperText && <p className="text-xs text-[#57534E]">{helperText}</p>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="جاري التحميل">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-11 w-full bg-[#F3F1ED] rounded-lg animate-pulse"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center border border-dashed border-[#D6D0C4] rounded-xl bg-[#FAF9F7] space-y-3">
      <Inbox className="w-8 h-8 text-[#78716C] mx-auto" aria-hidden="true" />
      <h4 className="text-base font-semibold text-[#1C1917]">{title}</h4>
      <p className="text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="pt-2">
          <Button variant="outline" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <div className="py-10 px-6 text-center border border-[#FECACA] rounded-xl bg-[#FEF2F2] space-y-3">
      <AlertCircle className="w-8 h-8 text-[#B91C1C] mx-auto" aria-hidden="true" />
      <h4 className="text-base font-semibold text-[#7F1D1D]">{title}</h4>
      <p className="text-sm text-[#991B1B] max-w-md mx-auto leading-relaxed">{description}</p>
      {onRetry && (
        <div className="pt-2">
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إعادة المحاولة</span>
          </Button>
        </div>
      )}
    </div>
  );
}

export interface TableColumn<T> {
  key: string;
  header: string;
  numeric?: boolean;
  render: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  keyExtractor,
  state = 'populated',
  onRetry,
  onResetFilter,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  keyExtractor: (row: T) => string;
  state?: 'populated' | 'loading' | 'empty' | 'error';
  onRetry?: () => void;
  onResetFilter?: () => void;
}) {
  if (state === 'loading') {
    return <LoadingSkeleton rows={4} />;
  }
  if (state === 'error') {
    return (
      <ErrorState
        title="تعذر تحميل السجلات"
        description="حدث انقطاع مؤقت أثناء جلب البيانات من الخادم بتوقيت القاهرة."
        onRetry={onRetry}
      />
    );
  }
  if (state === 'empty' || rows.length === 0) {
    return (
      <EmptyState
        title="لا توجد بيانات مطابقة"
        description="لا توجد سجلات منشورة حالياً وفق معايير التصفية المحددة."
        actionLabel={onResetFilter ? 'إعادة ضبط العرض' : undefined}
        onAction={onResetFilter}
      />
    );
  }

  return (
    <div className="overflow-x-auto border border-[#E5E0D8] rounded-xl bg-white">
      <table className="w-full text-right border-collapse">
        <thead>
          <tr className="border-b border-[#E5E0D8] bg-[#F3F1ED]/70">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-3 px-4 text-xs font-semibold text-[#57534E] whitespace-nowrap ${
                  col.numeric ? 'text-left' : 'text-right'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={keyExtractor(row)}
              className="border-b last:border-b-0 border-[#E5E0D8] hover:bg-[#FAF9F7] transition-colors h-11"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-2.5 px-4 text-sm text-[#1C1917] ${
                    col.numeric ? 'text-left tabular-nums font-mono' : 'text-right'
                  }`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
