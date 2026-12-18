import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useStore } from '@/store/store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const fields = [
  ['currentPassword', 'رمز عبور فعلی'],
  ['newPassword', 'رمز عبور جدید'],
  ['confirmation', 'تکرار رمز عبور جدید'],
];

export function PasswordForm({ initial = false }) {
  const changePassword = useStore((state) => state.changePassword);
  const logout = useStore((state) => state.logout);
  const clearAuth = useStore((state) => state.clearAuth);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      if (err.status === 401 || err.status === 403) clearAuth();
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    const { currentPassword, newPassword, confirmation } =
      Object.fromEntries(new FormData(event.currentTarget));
    if (newPassword !== confirmation) {
      setError('رمز جدید و تکرار آن یکسان نیستند.');
      return;
    }
    const form = event.currentTarget;
    run(async () => {
      await changePassword({ currentPassword, newPassword });
      if (!initial) {
        form.reset();
        setSaved(true);
      }
    });
  };

  return (
    <form onSubmit={submit} onChange={() => { setError(''); setSaved(false); }} className="space-y-5">
      {fields.map(([name, label]) => (
        <div key={name} className="space-y-2">
          <Label htmlFor={name}>{label}</Label>
          <Input id={name} name={name} type="password" dir="ltr" required
            autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'} />
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {saved && <p role="status" className="text-sm">رمز عبور با موفقیت تغییر کرد.</p>}
      <Button className="w-full" type="submit" disabled={busy}>
        {initial ? 'ذخیره رمز و ورود به داشبورد' : 'ذخیره رمز جدید'}
      </Button>
      {initial && <Button className="w-full" variant="outline" type="button" disabled={busy}
        onClick={() => run(logout)}>خروج از حساب</Button>}
    </form>
  );
}

export default function ChangePassword() {
  return (
    <main dir="rtl" className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <KeyRound size={28} />
          </div>
          <CardTitle className="text-2xl">تغییر رمز عبور اولیه</CardTitle>
          <CardDescription>برای ورود به داشبورد، رمز اولیه را با رمز جدیدی جایگزین کنید.</CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordForm initial />
        </CardContent>
      </Card>
    </main>
  );
}
