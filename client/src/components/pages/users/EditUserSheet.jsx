import ContactInfoFields from './ContactInfoFields';
import RolePicker from './RolePicker';
import InitialContracts from '../contracts/InitialContracts';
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

  const [contracts, setContracts] = useState([{ id: 0, data: {} }]);
  const [formData, setFormData] = useState(() => ({
      roles: user.roles,
      name: user.name || '',
      otherNames: user.otherNames || '',
      title: user.naturalOrLegal === 'legal' ? 'شرکت' : (['آقای', 'خانم'].includes(user.title) ? user.title : ''),
      phoneNumber: user.phoneNumber || '',
      naturalOrLegal: user.naturalOrLegal || '',
      nationalId: user.nationalId || '',
      economicCode: user.economicCode || '',
      postalCode: user.postalCode || '',
      contactInfo: [user.contactInfo ?? {}].flat(),
      isActive: String(user.isActive ?? true),
  }));

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'naturalOrLegal' && { economicCode: '', postalCode: '', title: value === 'legal' ? 'شرکت' : '' }),
    }));
  };

  const ownsContract = user.contracts?.length > 0 || !!user.contractNumber;
  const isContractor = formData.roles.includes('contractor');
  const needsContracts = isContractor && !ownsContract;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.roles.length) {
      setUpdateUserError('برای کاربر حداقل یک نقش دیگر انتخاب کنید.');
      return;
    }

    const payload = {
      ...formData,
      contracts: needsContracts ? contracts.map(row => row.data) : undefined,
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

  const nameLabel = isLegal ? 'نام شرکت' : 'نام و نام خانوادگی';
  const idLabel = isLegal ? 'شناسه ملی' : 'کد ملی';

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
            <ContactInfoFields value={formData.contactInfo} onChange={contactInfo => setFormData(prev => ({ ...prev, contactInfo }))} />
          )}

          {needsContracts && (
            <p className="text-sm text-muted-foreground">
              {user.roles.includes('contractor')
                ? 'این کاربر قراردادی ندارد. تیک طرف قرارداد را بردارید یا قرارداد جایگزین ثبت کنید.'
                : 'برای افزودن نقش طرف قرارداد، شماره و مساحت حداقل یک قرارداد را وارد کنید.'}
            </p>
          )}

          {needsContracts && (
            <InitialContracts
              contracts={contracts}
              setContracts={setContracts}
              onRemove={() => setUpdateUserError('')}
            />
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
