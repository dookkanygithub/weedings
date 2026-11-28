import React, { useEffect, useState } from 'react';
import { KeyRound, LogOut, ShieldCheck, Store } from 'lucide-react';
import { ROLE_LABELS_AR } from '../../domain/rbac';
import { Alert, Button, Card, InputField } from '../design-system/components';
import { useAuth } from '../firebase/AuthContext';

interface RbacProbeResult {
  endpoint: string;
  status: number;
  ok: boolean;
  payload: unknown;
}

export function AuthAndRbacPortal() {
  const {
    firebaseUser,
    profile,
    memberships,
    activeBusinessId,
    setActiveBusinessId,
    isReady,
    isBusy,
    authError,
    clearError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    logout,
    getIdToken,
  } = useAuth();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<RbacProbeResult | null>(null);
  const [authCapabilities, setAuthCapabilities] = useState<{
    emailPassword: boolean;
    googleSignIn: boolean;
    phoneAuth: boolean;
  }>({ emailPassword: true, googleSignIn: true, phoneAuth: false });

  useEffect(() => {
    fetch('/api/v1/health')
      .then((r) => r.json())
      .then((d) => {
        if (d.authCapabilities) setAuthCapabilities(d.authCapabilities);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'login') {
      await signInWithEmail(email, password);
    } else {
      await registerWithEmail(displayName, email, password, phone);
    }
  };

  const runBackendProbe = async (endpoint: string, attachToken: boolean) => {
    setProbeLoading(true);
    try {
      const token = attachToken ? await getIdToken() : null;
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(endpoint, { headers });
      const payload = await res.json().catch(() => ({}));
      setProbeResult({
        endpoint,
        status: res.status,
        ok: res.ok,
        payload,
      });
    } finally {
      setProbeLoading(false);
    }
  };

  return (
    <section id="auth-rbac" className="space-y-8">
      <div className="space-y-2 border-b border-[#E5E0D8] pb-6">
        <p className="text-xs font-semibold text-[#9A7B3E]">
          03. المصادقة والتحقق الخماسي على الخادم (5-Point RBAC)
        </p>
        <h2 className="font-display text-3xl font-bold text-[#1C1917]">
          بوابة الحساب وتعدد الأنشطة التجارية
        </h2>
        <p className="text-sm text-[#57534E] max-w-2xl leading-relaxed">
          يتحقق الخادم في كل عملية حساسة من النقاط الخمس: هوية المستخدم (Firebase ID Token)،
          الدور الأساسي، العضوية في النشاط المستهدف، ملكية المورد أو الحجز، والصلاحية
          التنفيذية المطلوبة.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Auth Card */}
        <Card className="lg:col-span-6 space-y-6">
          {!isReady ? (
            <div className="py-8 text-center text-sm text-[#57534E]">
              جاري تهيئة جلسة Firebase Authentication...
            </div>
          ) : firebaseUser ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#0F4C3A]">حساب نشط ومصادق</div>
                  <h3 className="text-lg font-bold text-[#1C1917]">
                    {profile?.displayName || firebaseUser.displayName || firebaseUser.email}
                  </h3>
                  <div className="text-xs text-[#57534E] font-mono dir-ltr text-right">
                    {firebaseUser.email} · UID: {firebaseUser.uid.slice(0, 12)}...
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => void logout()}>
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>تسجيل الخروج</span>
                </Button>
              </div>

              <div className="pt-4 border-t border-[#E5E0D8] grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-[#57534E]">الدور الأساسي الموثق بالخادم</div>
                  <div className="font-semibold text-[#1C1917] mt-0.5">
                    {profile ? ROLE_LABELS_AR[profile.primaryRole] : 'عميل / عروسين'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#57534E]">تفعيل البريد الإلكتروني</div>
                  <div className="font-semibold text-[#1C1917] mt-0.5">
                    {firebaseUser.emailVerified ? 'مُفعّل (Verified)' : 'غير مُفعّل بعد'}
                  </div>
                </div>
              </div>

              {/* Multi-Business Switcher */}
              <div className="pt-4 border-t border-[#E5E0D8] space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917]">
                  <Store className="w-4 h-4 text-[#0F4C3A]" aria-hidden="true" />
                  <span>العضويات التجارية المرتبطة بالحساب (BUSINESS_MEMBER)</span>
                </div>
                {memberships.length === 0 ? (
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    لا توجد عضويات تجارية نشطة لهذا الحساب حالياً (يعمل بصلاحيات العميل
                    القياسية). عند الانضمام لأكثر من قاعة أو استوديو، يمكنك التبديل بينها من
                    هنا.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {memberships.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActiveBusinessId(m.businessId)}
                        className={`w-full text-right p-3 rounded-lg border transition-colors cursor-pointer ${
                          activeBusinessId === m.businessId
                            ? 'border-[#0F4C3A] bg-[#0F4C3A]/5'
                            : 'border-[#E5E0D8] bg-white hover:bg-[#FAF9F7]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-sm font-semibold">
                          <span className="font-mono">{m.businessId}</span>
                          <span className="text-xs text-[#0F4C3A]">{m.memberRole}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-bold text-[#1C1917]">
                  {authMode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
                </h3>
                <div className="flex items-center gap-1 p-1 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      clearError();
                      setAuthMode('login');
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      authMode === 'login' ? 'bg-white text-[#1C1917]' : 'text-[#57534E]'
                    }`}
                  >
                    دخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearError();
                      setAuthMode('register');
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      authMode === 'register' ? 'bg-white text-[#1C1917]' : 'text-[#57534E]'
                    }`}
                  >
                    حساب جديد
                  </button>
                </div>
              </div>

              {authError && (
                <Alert tone="error" title="تعذر إتمام المصادقة" description={authError} />
              )}

              {authMode === 'register' && (
                <InputField
                  label="الاسم الكامل"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="مثال: أحمد محمود"
                />
              )}

              <InputField
                label="البريد الإلكتروني"
                type="email"
                required
                numeric
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
              />

              <InputField
                label="كلمة المرور"
                type="password"
                required
                minLength={6}
                numeric
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />

              {authMode === 'register' && (
                <InputField
                  label="رقم الهاتف المصري (اختياري)"
                  numeric
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678"
                  helperText={
                    authCapabilities.phoneAuth
                      ? 'التحقق بالهاتف مفعّل في إعدادات المشروع.'
                      : 'التحقق بالهاتف مهيأ دون مزود SMS مدفوع (ENABLE_PHONE_AUTH=false).'
                  }
                />
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" variant="primary" isLoading={isBusy}>
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  <span>{authMode === 'login' ? 'دخول بالبريد' : 'إنشاء الحساب'}</span>
                </Button>
                {authCapabilities.googleSignIn && (
                  <Button
                    type="button"
                    variant="outline"
                    isLoading={isBusy}
                    onClick={() => void signInWithGoogle()}
                  >
                    المتابعة عبر Google
                  </Button>
                )}
              </div>
            </form>
          )}
        </Card>

        {/* Live 5-Point Backend Security Probe */}
        <Card className="lg:col-span-6 space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#0F4C3A] mt-1 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-lg font-bold text-[#1C1917]">
                اختبار الحماية الخماسية الحي على الخادم
              </h3>
              <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                أرسل طلبات حقيقية إلى مسارات Express المحمية للتحقق من استجابة الخادم
                (401 عند غياب الهوية، و403 Forbidden عند غياب الصلاحية أو العضوية).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={probeLoading}
              onClick={() => void runBackendProbe('/api/v1/auth/me', false)}
            >
              اختبار بدون Token (401)
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={probeLoading}
              onClick={() => void runBackendProbe('/api/v1/auth/me', true)}
            >
              قراءة ملفي عبر الخادم
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={probeLoading}
              onClick={() =>
                void runBackendProbe('/api/v1/bookings?businessId=biz_other_vendor', true)
              }
            >
              وصول لنشاط غير مملوك (403)
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={probeLoading}
              onClick={() => void runBackendProbe('/api/v1/admin/decisions', true)}
            >
              وصول لقرارات الأدمن (403/200)
            </Button>
          </div>

          {probeResult ? (
            <div className="space-y-2 pt-3 border-t border-[#E5E0D8]">
              <div className="flex items-center justify-between text-xs font-mono dir-ltr">
                <span className="text-[#57534E]">{probeResult.endpoint}</span>
                <span
                  className={`font-bold ${
                    probeResult.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  HTTP {probeResult.status}
                </span>
              </div>
              <pre className="p-3 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg text-xs font-mono dir-ltr text-left overflow-x-auto text-[#1C1917]">
                {JSON.stringify(probeResult.payload, null, 2)}
              </pre>
            </div>
          ) : (
            <Alert
              tone="info"
              title="جاهز للفحص الفوري"
              description="اختر أي مسار أعلاه لعرض نتيجة التحقق من النقاط الخمس مباشرة من خادم Node.js."
            />
          )}
        </Card>
      </div>
    </section>
  );
}
