import { useState } from 'react';
import './Login.css';
import { useLocation } from 'wouter';
import {
  ArrowLeft, Droplets, Eye, EyeOff, Factory, Files, LoaderCircle,
  LockKeyhole, ReceiptText, Smartphone, Wallet, Crown, ShieldCheck, HardHat,
  Users, Shield, Briefcase, Calculator, Gauge, User,
} from 'lucide-react';

import { useStore } from '@/store/store';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const testPassword = import.meta.env.DEV && import.meta.env.VITE_TEST_PASSWORD;
const testAccounts = testPassword
  ? Object.entries(JSON.parse(import.meta.env.VITE_TEST_ACCOUNTS || '{}'))
  : [];

const roleStyles = {
  'سوپریوزر': [Crown, 'bg-violet-700 hover:bg-violet-800'],
  'مدیر سیستم': [ShieldCheck, 'bg-blue-700 hover:bg-blue-800'],
  'پیمانکار': [HardHat, 'bg-orange-700 hover:bg-orange-800'],
  'عضو هیئت مدیره': [Users, 'bg-fuchsia-700 hover:bg-fuchsia-800'],
  'حراست': [Shield, 'bg-rose-700 hover:bg-rose-800'],
  'کارمند': [Briefcase, 'bg-teal-700 hover:bg-teal-800'],
  'حسابدار': [Calculator, 'bg-green-700 hover:bg-green-800'],
  'مأمور قرائت کنتور': [Gauge, 'bg-sky-700 hover:bg-sky-800'],
};

const features = [
  [Files, 'مدیریت قراردادها', 'ثبت قرارداد و دسترسی به پرونده پیمانکاران'],
  [Droplets, 'آب و انشعابات', 'ثبت قرائت کنتور و بررسی گزارش مصرف آب'],
  [ReceiptText, 'صدور و پیگیری قبوض', 'مشاهده قبوض و بررسی رسیدهای پرداخت'],
  [Wallet, 'امور مالی', 'مدیریت حساب‌های بانکی، پرداخت‌ها و چک‌ها'],
];

const Login = () => {
  const [, navigate] = useLocation();

  const login = useStore((state) => state.login);
  const isLoading = useStore((state) => state.isLoading);
  const error = useStore((state) => state.error);
  const clearError = useStore((state) => state.clearError);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);

  const signIn = async (phone, secret) => {
    clearError();

    try {
      const { user } = await login({
        phoneNumber: phone.trim(),
        password: secret,
      });

      navigate(user.isFirstLogin ? '/change-password' : '/', { replace: true });
    } catch {
      // Error is managed by authSlice
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    signIn(phoneNumber, password);
  };

  const loginAs = (phone) => {
    setPhoneNumber(phone);
    setPassword(testPassword);
    setShowPassword(false);
    signIn(phone, testPassword);
  };

  return (
    <main
      dir="rtl"
      className="login-page relative isolate flex h-dvh items-center justify-center overflow-clip bg-muted/40 p-3"
      data-features={showFeatures}
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[22px_22px]" />
      <div aria-hidden="true" className="absolute -top-48 -z-10 size-[36rem] rounded-full bg-primary/15 blur-3xl" />
      <div className="grid w-full max-w-md overflow-hidden rounded-3xl bg-card shadow-xl shadow-primary/10 ring-1 ring-foreground/10 md:max-w-5xl md:grid-cols-2">
        <Card className="rounded-none ring-0 [--card-spacing:1.5rem] sm:[--card-spacing:2rem] md:col-start-2 md:row-start-1 md:justify-center lg:px-6">
          <CardHeader className="gap-2 text-center">
            <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/20 ring-6 ring-primary/10">
              <Factory size={28} />
            </div>
            <CardTitle className="text-lg leading-relaxed md:text-2xl">
              <span className="md:hidden">سامانه مدیریت شهرک صنعتی پیشوا</span>
              <span className="hidden md:block">ورود به حساب کاربری</span>
            </CardTitle>
            <CardDescription>با شماره موبایل و رمز عبور خود وارد شوید.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="phoneNumber">شماره موبایل</Label>
                <div className="relative">
                  <Smartphone aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="phoneNumber"
                    className="h-12 rounded-xl bg-muted/30 pr-10 tracking-wider"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="09123456789"
                    value={phoneNumber}
                    onChange={(e) => {
                      setPhoneNumber(e.target.value);
                      clearError();
                    }}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">رمز عبور</Label>
                <div className="relative">
                  <LockKeyhole aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    className="h-12 rounded-xl bg-muted/30 px-11 placeholder:text-right"
                    placeholder="رمز عبور خود را وارد کنید"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearError();
                    }}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute left-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground hover:text-primary"
                    aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              {error && (
                <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
              )}
              <Button
                type="submit"
                className="h-12 w-full gap-2 rounded-xl font-semibold shadow-md shadow-primary/15"
                disabled={isLoading || !phoneNumber || !password}
              >
                {isLoading ? 'در حال ورود...' : 'ورود به سامانه'}
                {isLoading ? <LoaderCircle className="animate-spin" /> : <ArrowLeft />}
              </Button>
            </form>
            {testAccounts.length > 0 && (
              <section aria-label="ورود آزمایشی با نقش" className="mt-4 border-t pt-3">
                <h2 className="mb-2 text-sm font-medium">ورود آزمایشی با نقش</h2>
                <div className="role-buttons flex flex-wrap justify-center gap-1.5">
                  {testAccounts.map(([role, phone]) => {
                    const [Icon, color] = roleStyles[role] ?? [User, 'bg-slate-700 hover:bg-slate-800'];
                    return (
                      <Button
                        key={role}
                        type="button"
                        aria-label={role}
                        className={`group relative size-9 rounded-lg p-0 text-white ${color}`}
                        disabled={isLoading}
                        onClick={() => loginAs(phone)}
                      >
                        <Icon aria-hidden="true" />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-full z-10 mb-2 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md group-hover:block group-focus-visible:block"
                        >
                          {role}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </section>
            )}
          </CardContent>
        </Card>
        <aside className="flex flex-col justify-center gap-8 bg-linear-to-bl from-primary to-primary/90 p-6 text-primary-foreground md:col-start-1 md:row-start-1 md:p-8 lg:p-12">
          <div>
            <p className="mb-2 hidden text-sm md:block">سامانه مدیریت</p>
            <h1 className="hidden text-3xl font-bold md:block">شهرک صنعتی پیشوا</h1>
            <h2 className="text-xl font-bold md:hidden">امکانات سامانه</h2>
          </div>
          <ul className="space-y-6">
            {features.map(([Icon, title, description]) => (
              <li key={title} className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-foreground/10 ring-1 ring-primary-foreground/20">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-6">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
        <button
          type="button"
          className="h-10 bg-primary text-sm font-medium text-primary-foreground md:hidden"
          onClick={() => setShowFeatures(!showFeatures)}
        >
          {showFeatures ? 'بازگشت به فرم ورود' : 'مشاهده امکانات سامانه'}
        </button>
      </div>
    </main>
  );
};

export default Login;
