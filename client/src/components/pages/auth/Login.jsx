import { useState } from 'react';
import { useLocation } from 'wouter';
import { Eye, EyeOff, LogIn } from 'lucide-react';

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

const roleColors = {
  'سوپریوزر': 'bg-violet-700 hover:bg-violet-800',
  'مدیر سیستم': 'bg-blue-700 hover:bg-blue-800',
  'پیمانکار': 'bg-orange-700 hover:bg-orange-800',
  'عضو هیئت مدیره': 'bg-fuchsia-700 hover:bg-fuchsia-800',
  'حراست': 'bg-rose-700 hover:bg-rose-800',
  'کارمند': 'bg-teal-700 hover:bg-teal-800',
  'حسابدار': 'bg-green-700 hover:bg-green-800',
  'مأمور قرائت کنتور': 'bg-sky-700 hover:bg-sky-800',
};

const Login = () => {
  const [, navigate] = useLocation();

  const login = useStore((state) => state.login);
  const isLoading = useStore((state) => state.isLoading);
  const error = useStore((state) => state.error);
  const clearError = useStore((state) => state.clearError);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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
      className="flex min-h-screen items-center justify-center bg-muted/40 p-4"
    >
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <LogIn size={28} />
          </div>

          <CardTitle className="text-2xl">
            سامانه مدیریت شهرک صنعتی پیشوا
          </CardTitle>

          <CardDescription>
            برای ورود به حساب کاربری خود اطلاعات زیر را وارد کنید.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="phoneNumber">شماره موبایل</Label>

              <Input
                id="phoneNumber"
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

            <div className="space-y-2">
              <Label htmlFor="password">رمز عبور</Label>

              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  className="pl-10"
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
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={isLoading || !phoneNumber || !password}
            >
              {isLoading ? 'در حال ورود...' : 'ورود به سامانه'}
            </Button>
          </form>

          {testAccounts.length > 0 && (
            <section className="mt-5 space-y-3 border-t pt-4">
              <h2 className="text-sm font-medium">ورود آزمایشی با نقش</h2>
              <div className="grid grid-cols-2 gap-2">
                {testAccounts.map(([role, phone]) => (
                  <Button
                    key={role}
                    type="button"
                    className={`text-white ${roleColors[role] ?? 'bg-slate-700 hover:bg-slate-800'}`}
                    disabled={isLoading}
                    onClick={() => loginAs(phone)}
                  >
                    {role}
                  </Button>
                ))}
              </div>
            </section>
          )}
        </CardContent>
      </Card>
    </main>
  );
};

export default Login;
