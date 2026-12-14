import { useState } from 'react';
import { UserPlus, Save, RotateCcw } from 'lucide-react';

import * as DatePickerModule from 'react-multi-date-picker';

import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
const DatePicker = DatePickerModule.default.default;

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
  businessType: '',
  contactInfoName: '',
  contactInfoPosition: '',
  address: '',
  plateNumber: '',
  isActive: 'true',
  role: '',
  password: '',
  contractNumber: '',
  area: '',
  hasOneContract: 'true',
  parentContractNumber: '',
  contractStartDate: '',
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
    }));
  };

  const handleReset = () => {
    setFormData(initialForm);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setSuccess('');

    const payload = {
      ...formData,

      isActive: formData.isActive === 'true',
      hasOneContract: formData.hasOneContract === 'true',

      contractNumber: formData.contractNumber
        ? Number(formData.contractNumber)
        : undefined,

      area: formData.area ? Number(formData.area) : undefined,

      parentContractNumber:
        formData.hasOneContract === 'false' && formData.parentContractNumber
          ? Number(formData.parentContractNumber)
          : undefined,
    };

    try {
      const data = await createUser(payload);

      setSuccess(data.message || 'کاربر با موفقیت ثبت شد.');
      setFormData(initialForm);
    } catch {
      // خطا توسط Zustand مدیریت می‌شود.
    }
  };

  const isContractor = formData.role === 'contractor';
  const isLegal = formData.naturalOrLegal === 'legal';
  const hasOneContract = formData.hasOneContract === 'true';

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
            {createUserError && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {createUserError}
              </div>
            )}

            {success && (
              <div className="rounded-md border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-700">
                {success}
              </div>
            )}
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
                  <Label htmlFor="title">عنوان خطاب *</Label>
                  <select
                    id="title"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    className={selectClass}
                    required
                  >
                    <option value="">انتخاب کنید</option>
                    <option value="آقای">آقای</option>
                    <option value="خانم">خانم</option>
                    <option value="شرکت">شرکت</option>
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

            {/* Contractor Information */}
            {isContractor && (
              <>
                <div className="border-t" />

                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">اطلاعات واحد صنعتی</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={fieldClass}>
                      <Label htmlFor="businessType">نوع فعالیت</Label>
                      <Input
                        id="businessType"
                        name="businessType"
                        value={formData.businessType}
                        onChange={handleChange}
                        placeholder="مثلاً تولید قطعات صنعتی"
                      />
                    </div>

                    <div className={fieldClass}>
                      <Label htmlFor="plateNumber">شماره پلاک</Label>
                      <Input
                        id="plateNumber"
                        name="plateNumber"
                        value={formData.plateNumber}
                        onChange={handleChange}
                      />
                    </div>

                    <div className={`${fieldClass} md:col-span-2`}>
                      <Label htmlFor="address">آدرس</Label>
                      <Input
                        id="address"
                        name="address"
                        value={formData.address}
                        onChange={handleChange}
                      />
                    </div>

                    {isLegal && (
                      <>
                        <div className={fieldClass}>
                          <Label htmlFor="contactInfoName">نام شخص رابط</Label>
                          <Input
                            id="contactInfoName"
                            name="contactInfoName"
                            value={formData.contactInfoName}
                            onChange={handleChange}
                          />
                        </div>

                        <div className={fieldClass}>
                          <Label htmlFor="contactInfoPosition">
                            سمت شخص رابط
                          </Label>
                          <Input
                            id="contactInfoPosition"
                            name="contactInfoPosition"
                            value={formData.contactInfoPosition}
                            onChange={handleChange}
                            placeholder="مثلاً مدیرعامل"
                          />
                        </div>
                      </>
                    )}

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

                {/* Contract Information */}
                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">اطلاعات قرارداد</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={fieldClass}>
                      <Label htmlFor="contractNumber">شماره قرارداد *</Label>
                      <Input
                        id="contractNumber"
                        name="contractNumber"
                        type="number"
                        min="1"
                        max={Number.MAX_SAFE_INTEGER}
                        step="1"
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

                    <div className={fieldClass}>
                      <Label htmlFor="hasOneContract">وضعیت قرارداد</Label>
                      <select
                        id="hasOneContract"
                        name="hasOneContract"
                        value={formData.hasOneContract}
                        onChange={handleChange}
                        className={selectClass}
                      >
                        <option value="true">تک قرارداد</option>
                        <option value="false">دارای قراردادهای مرتبط</option>
                      </select>
                    </div>

                    {!hasOneContract && (
                      <div className={fieldClass}>
                        <Label htmlFor="parentContractNumber">
                          شماره قرارداد مادر
                        </Label>
                        <Input
                          id="parentContractNumber"
                          name="parentContractNumber"
                          type="number"
                          min="1"
                          max={Number.MAX_SAFE_INTEGER}
                          step="1"
                          required
                          value={formData.parentContractNumber}
                          onChange={handleChange}
                        />
                      </div>
                    )}

                    <div className={fieldClass}>
                      <Label htmlFor="contractStartDate">
                        تاریخ شروع قرارداد
                      </Label>

                      <DatePicker
                        value={formData.contractStartDate}
                        onChange={(date) => {
                          setFormData((prev) => ({
                            ...prev,
                            contractStartDate: date
                              ? date
                                  .convert(persian, persian_fa)
                                  .format('YYYY-MM-DD')
                                  .replace(/[۰-۹]/g, (digit) =>
                                    String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)),
                                  )
                              : '',
                          }));
                        }}
                        calendar={persian}
                        locale={persian_fa}
                        format="YYYY-MM-DD"
                        calendarPosition="bottom-right"
                        inputClass="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        placeholder="انتخاب تاریخ شروع قرارداد"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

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

            {/* Actions */}
            <div className="flex items-center gap-2 justify-end mt-30">
              <Button type="button" variant="outline" onClick={handleReset}>
                <RotateCcw size={16} />
                پاک کردن فرم
              </Button>

              <Button type="submit" disabled={createUserLoading}>
                <Save className="ml-2 h-4 w-4" />
                {createUserLoading ? 'در حال ثبت...' : 'ثبت کاربر'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
