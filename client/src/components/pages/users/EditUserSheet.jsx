import ContactInfoFields from './ContactInfoFields';
import RolePicker from './RolePicker';
import ContractFields from '../contracts/ContractFields';
import { useState } from 'react';

import { useStore } from '@/store/store';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function EditUserSheet({ user, open, onOpenChange, onSaved }) {
  const updateUser = useStore(state => state.updateUser);
  const [updateUserError, setUpdateUserError] = useState('');
  const [updateUserLoading, setUpdateUserLoading] = useState(false);

  const [firstContract, setFirstContract] = useState({});
  const [formData, setFormData] = useState(() => ({
      roles: user.roles,
      name: user.name || '',
      otherNames: user.otherNames || '',
      title: user.title || '',
      phoneNumber: user.phoneNumber || '',
      naturalOrLegal: user.naturalOrLegal || '',
      nationalId: user.nationalId || '',
      contactInfoName: user.contactInfo?.name || '',
      contactInfoPosition: user.contactInfo?.position || '',
      isActive: String(user.isActive ?? true),
  }));

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const ownsContract = user.contracts?.length > 0 || !!user.contractNumber;
  const isContractor = formData.roles.includes('contractor');
  const needsFirstContract = isContractor && !ownsContract;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const payload = {
      ...formData,
      ...(needsFirstContract ? firstContract : {}),
      roles: formData.roles === user.roles ? undefined : formData.roles,
      isActive: formData.isActive === 'true',
    };

    setUpdateUserError('');
    setUpdateUserLoading(true);
    try {
      await updateUser(user._id, payload);
      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      setUpdateUserError(error.message);
    } finally {
      setUpdateUserLoading(false);
    }
  };

  const isLegal = formData.naturalOrLegal === 'legal';

  const fieldClass = 'flex flex-col gap-2';

  const selectClass =
    'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="sm:max-w-2xl max-h-[90vh] overflow-y-auto text-right"
      >
        <DialogHeader>
          <DialogTitle>ویرایش اطلاعات کاربر</DialogTitle>
          <DialogDescription>
            ویرایش اطلاعات {user?.name || 'کاربر'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6 mt-4">
          {/* اطلاعات هویتی */}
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
                  required
                />
              </div>
            </div>
          </div>

          <RolePicker
            editing
            ownsContract={ownsContract}
            value={formData.roles}
            onChange={roles => {
              setUpdateUserError('');
              setFormData(prev => ({ ...prev, roles }));
            }}
          />
          {isLegal && isContractor && (
            <ContactInfoFields value={formData} onChange={handleChange} />
          )}

          {needsFirstContract && (
            <p className="text-sm text-muted-foreground">
              برای افزودن نقش پیمانکار، شماره و مساحت اولین قرارداد را وارد کنید.
            </p>
          )}

          {needsFirstContract && (
            <ContractFields value={firstContract} onChange={setFirstContract} />
          )}
          {isContractor && (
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
          )}

          {/* اطلاعات حساب کاربری */}
          <div className="space-y-4">
            <h3 className="font-semibold text-sm">اطلاعات حساب کاربری</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={fieldClass}>
                <Label>رمز عبور</Label>
                <Input
                  value="برای تغییر رمز عبور از بخش مدیریت رمز استفاده کنید"
                  disabled
                />
              </div>
            </div>
          </div>

          {updateUserError && (
            <p role="alert" className="text-sm text-destructive">{updateUserError}</p>
          )}

          {/* دکمه‌ها */}

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              انصراف
            </Button>

            <Button type="submit" disabled={updateUserLoading}>
              {updateUserLoading ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
