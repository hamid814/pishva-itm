import ContactInfoFields from './ContactInfoFields';
import RolePicker from './RolePicker';
import { useRef, useState } from 'react';
import { UserPlus, Save, RotateCcw, Plus, Trash2 } from 'lucide-react';

import ContractFields from '../contracts/ContractFields';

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
  contactInfoName: '',
  contactInfoPosition: '',
  isActive: 'true',
  roles: [],
  password: '',
};

export default function CreateUser() {
  const [formData, setFormData] = useState(initialForm);
  const nextId = useRef(1);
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
    }));
  };

  const handleReset = () => {
    setFormData(initialForm);
    setContracts([{ id: nextId.current++, data: {} }]);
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

            {isLegal && isContractor && (
              <ContactInfoFields value={formData} onChange={handleChange} />
            )}

            {/* Contractor Information */}
            {isContractor && (
              <>
                <div className="border-t" />

                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">اطلاعات پیمانکار</h3>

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

                <section className="space-y-4" aria-label="قراردادهای پیمانکار">
                  {contracts.map(({ id, data }, index) => (
                    <div key={id} className="space-y-4 rounded-xl border bg-muted/20 p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold">قرارداد {(index + 1).toLocaleString('fa-IR')}</h3>
                        {contracts.length > 1 && (
                          <Button type="button" variant="ghost" size="sm"
                            className="text-destructive" aria-label={'حذف قرارداد ' + (index + 1)}
                            onClick={() => {
                              setContracts(rows => rows.filter(row => row.id !== id));
                              useStore.getState().clearCreateUserError();
                            }}>
                            <Trash2 size={16} /> حذف
                          </Button>
                        )}
                      </div>
                      <ContractFields value={data} onChange={update =>
                        setContracts(rows => rows.map(row =>
                          row.id === id ? { ...row, data: update(row.data) } : row
                        ))
                      } />
                    </div>
                  ))}
                  <Button type="button" variant="outline" className="w-full border-dashed"
                    onClick={() => {
                      const row = { id: nextId.current++, data: {} };
                      setContracts(rows => [...rows, row]);
                    }}>
                    <Plus size={16} /> افزودن قرارداد
                  </Button>
                </section>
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
