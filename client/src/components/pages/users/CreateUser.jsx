import { useState } from 'react';
import { UserPlus, Save, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const initialForm = {
  name: '',
  otherNames: '',
  phoneNumber: '',
  naturalOrLegal: '',
  nationalId: '',
  role: '',
  password: '',
  contractNumber: '',
  area: '',
};

const roles = [
  { value: 'contractor', label: 'پیمانکار' },
  { value: 'boardmember', label: 'عضو هیئت مدیره' },
  { value: 'security', label: 'حراست' },
  { value: 'employee', label: 'کارمند' },
  { value: 'accountant', label: 'حسابدار' },
];

export default function CreateUser() {
  const [formData, setFormData] = useState(initialForm);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleReset = () => {
    setFormData(initialForm);
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // اتصال به API را در مرحله بعد انجام می‌دهیم
  };

  const isContractor = formData.role === 'contractor';

  const fieldClass = 'flex flex-col gap-2';

  const selectClass =
    'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-primary/10 p-3">
          <UserPlus className="text-primary" size={24} />
        </div>

        <div>
          <h1 className="text-2xl font-bold">ساخت کاربر جدید</h1>
          <p className="text-sm text-muted-foreground mt-1">
            ثبت اطلاعات و ایجاد حساب کاربری جدید
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>اطلاعات کاربر</CardTitle>
          <CardDescription>
            اطلاعات موردنیاز برای ایجاد حساب کاربری را وارد کنید.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Personal Information */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm">اطلاعات هویتی</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={fieldClass}>
                  <Label htmlFor="name">نام و نام خانوادگی *</Label>
                  <Input
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="نام و نام خانوادگی"
                    required
                  />
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="otherNames">نام‌های دیگر</Label>
                  <Input
                    id="otherNames"
                    name="otherNames"
                    value={formData.otherNames}
                    onChange={handleChange}
                    placeholder="اختیاری"
                  />
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="phoneNumber">شماره موبایل *</Label>
                  <Input
                    id="phoneNumber"
                    name="phoneNumber"
                    type="tel"
                    dir="ltr"
                    value={formData.phoneNumber}
                    onChange={handleChange}
                    placeholder="09123456789"
                    required
                  />
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="naturalOrLegal">نوع شخص *</Label>
                  <select
                    id="naturalOrLegal"
                    name="naturalOrLegal"
                    value={formData.naturalOrLegal}
                    onChange={handleChange}
                    className={selectClass}
                    required
                  >
                    <option value="">انتخاب کنید</option>
                    <option value="natural">حقیقی</option>
                    <option value="legal">حقوقی</option>
                  </select>
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="nationalId">کد ملی / شناسه ملی *</Label>
                  <Input
                    id="nationalId"
                    name="nationalId"
                    value={formData.nationalId}
                    onChange={handleChange}
                    placeholder="کد ملی یا شناسه ملی"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="border-t" />

            {/* Account Information */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm">اطلاعات حساب کاربری</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={fieldClass}>
                  <Label htmlFor="role">نقش کاربر *</Label>

                  <select
                    id="role"
                    name="role"
                    value={formData.role}
                    onChange={handleChange}
                    className={selectClass}
                    required
                  >
                    <option value="">انتخاب نقش</option>

                    {roles.map((role) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="password">رمز عبور اولیه *</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="رمز عبور"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Contractor Information */}
            {isContractor && (
              <>
                <div className="border-t" />

                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">اطلاعات قرارداد</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={fieldClass}>
                      <Label htmlFor="contractNumber">شماره قرارداد *</Label>
                      <Input
                        id="contractNumber"
                        name="contractNumber"
                        type="number"
                        value={formData.contractNumber}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className={fieldClass}>
                      <Label htmlFor="area">مساحت (متر مربع) *</Label>
                      <Input
                        id="area"
                        name="area"
                        type="number"
                        value={formData.area}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="border-t" />

            {/* Actions */}
            <div className="flex items-center gap-2 justify-end">
              <Button type="button" variant="outline" onClick={handleReset}>
                <RotateCcw size={16} />
                پاک کردن فرم
              </Button>

              <Button type="submit">
                <Save size={16} />
                ثبت کاربر
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
