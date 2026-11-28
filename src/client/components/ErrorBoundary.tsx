import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في واجهة النظام.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white border border-[#E5E0D8] rounded-xl p-8 space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#1C1917]">
              تعذر إتمام العملية
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              توقف العرض لحماية سلامة البيانات. يرجى إعادة تحميل الصفحة أو التحقق من
              صلاحيات الحساب.
            </p>
            <div className="p-3 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg font-mono text-xs text-[#1C1917] break-all">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#0F4C3A] text-white text-sm font-semibold rounded-lg hover:bg-[#0B3A2C] transition-colors"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
