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

const Login = () => {
  const [, navigate] = useLocation();

  const login = useStore((state) => state.login);
  const isLoading = useStore((state) => state.isLoading);
  const error = useStore((state) => state.error);
  const clearError = useStore((state) => state.clearError);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearError();

    try {
      const { user } = await login({
        phoneNumber: phoneNumber.trim(),
        password,
      });

      navigate(user.isFirstLogin ? '/change-password' : '/', { replace: true });
    } catch {
      // Error is managed by authSlice
    }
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
        </CardContent>
      </Card>
    </main>
  );
};

export default Login;
