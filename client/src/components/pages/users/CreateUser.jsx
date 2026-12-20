import ContactInfoFields from './ContactInfoFields';
import RolePicker from './RolePicker';
import { useState } from 'react';
import { UserPlus, Save, RotateCcw, Eye, EyeOff } from 'lucide-react';

import InitialContracts from '../contracts/InitialContracts';

import { useStore } from '@/store/store';
import { useShallow } from 'zustand/react/shallow';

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
  title: '',
  phoneNumber: '',
  naturalOrLegal: '',
  nationalId: '',
  economicCode: '',
  postalCode: '',
  contactInfo: [{}],
  isActive: 'true',
  roles: [],
  password: '',
};

export default function CreateUser() {
  const [formData, setFormData] = useState(initialForm);
  const [showPassword, setShowPassword] = useState(false);
  const [contracts, setContracts] = useState([{ id: 0, data: {} }]);
  const [success, setSuccess] = useState('');

  const { createUser, createUserLoading, createUserError } = useStore(
    useShallow((state) => ({
      createUser: state.createUser,
      createUserLoading: state.createUserLoading,
      createUserError: state.createUserError,
    })),
  );

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'naturalOrLegal' && { economicCode: '', postalCode: '', title: value === 'legal' ? 'شرکت' : '' }),
    }));
  };

  const handleReset = () => {
    setShowPassword(false);
    setFormData(initialForm);
    setContracts([{ id: 0, data: {} }]);
    setSuccess('');
    useStore.getState().clearCreateUserError();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setSuccess('');

    const payload = {
      ...formData,

      isActive: formData.isActive === 'true',

      contracts: isContractor ? contracts.map(row => row.data) : [],
    };

    try {
      const data = await createUser(payload);

      handleReset();
      setSuccess(isContractor
        ? 'کاربر با ' + contracts.length.toLocaleString('fa-IR') + ' قرارداد ثبت شد.'
        : data.message);
    } catch {
      // خطا توسط Zustand مدیریت می‌شود.
    }
  };

  const isContractor = formData.roles.includes('contractor');
  const isLegal = formData.naturalOrLegal === 'legal';

  const nameLabel = isLegal ? 'نام شرکت' : 'نام و نام خانوادگی';
  const idLabel = isLegal ? 'شناسه ملی' : 'کد ملی';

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
          <form onSubmit={handleSubmit} onChange={() => {
            if (success) setSuccess('');
            if (createUserError) useStore.getState().clearCreateUserError();
          }}>
            <fieldset disabled={createUserLoading} className="min-w-0 space-y-6">
            {/* Personal Information */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm">اطلاعات هویتی</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  <Label htmlFor="name">{nameLabel} *</Label>
                  <Input
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder={nameLabel}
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
                  <Label htmlFor="title">عنوان خطاب *</Label>
                  <select
                    id="title"
                    name="title"
                    value={formData.title}
                    disabled={formData.naturalOrLegal !== 'natural'}
                    onChange={handleChange}
                    className={selectClass}
                    required
                  >
                    {isLegal ? (
                      <option value="شرکت">شرکت</option>
                    ) : (
                      <>
                        <option value="">انتخاب کنید</option>
                        <option value="آقای">آقای</option>
                        <option value="خانم">خانم</option>
                      </>
                    )}
                  </select>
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
                  <Label htmlFor="nationalId">{idLabel} *</Label>
                  <Input
                    id="nationalId"
                    name="nationalId"
                    value={formData.nationalId}
                    onChange={handleChange}
                    placeholder={idLabel}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="economicCode">شماره اقتصادی</Label>
                  <Input id="economicCode" name="economicCode" dir="ltr" inputMode="numeric"
                    value={formData.economicCode} onChange={handleChange} maxLength={14}
                    placeholder={isLegal ? '۱۱ رقم' : '۱۴ رقم'} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postalCode">کد پستی</Label>
                  <Input id="postalCode" name="postalCode" dir="ltr" inputMode="numeric"
                    value={formData.postalCode} onChange={handleChange} maxLength={10} placeholder="۱۰ رقم" />
                </div>
              </div>
            </div>

            <div className="border-t" />

            {/* Account Information */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm">اطلاعات حساب کاربری</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={fieldClass}>
                  <RolePicker value={formData.roles} onChange={roles => setFormData(prev => ({ ...prev, roles }))} />
                </div>

                <div className={fieldClass}>
                  <Label htmlFor="password">رمز عبور اولیه *</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      className="pl-10"
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="رمز عبور"
                      required
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 left-0 flex w-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                      onClick={() => setShowPassword(visible => !visible)}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {isLegal && isContractor && (
              <ContactInfoFields value={formData.contactInfo} onChange={contactInfo => setFormData(prev => ({ ...prev, contactInfo }))} />
            )}

            {/* Contractor Information */}
            {isContractor && (
              <>
                <div className="border-t" />

                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">اطلاعات طرف قرارداد</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={fieldClass}>
                      <Label htmlFor="isActive">وضعیت فعالیت</Label>
                      <select
                        id="isActive"
                        name="isActive"
                        value={formData.isActive}
                        onChange={handleChange}
                        className={selectClass}
                      >
                        <option value="true">فعال</option>
                        <option value="false">غیرفعال</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="border-t" />

                <InitialContracts
                  contracts={contracts}
                  setContracts={setContracts}
                  onRemove={() => useStore.getState().clearCreateUserError()}
                />
              </>
            )}

            {createUserError && (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {createUserError}
              </div>
            )}

            {success && (
              <div role="status" className="rounded-md border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-700">
                {success}
              </div>
            )}
            {/* Actions */}
            <div className="flex items-center gap-2 justify-end border-t pt-5">
              <Button type="button" variant="outline" onClick={handleReset}>
                <RotateCcw size={16} />
                پاک کردن فرم
              </Button>

              <Button type="submit" disabled={createUserLoading}>
                <Save className="ml-2 h-4 w-4" />
                {createUserLoading ? 'در حال ثبت...' : 'ثبت کاربر'}
              </Button>
            </div>
            </fieldset>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
