import RolePicker from './RolePicker';
import userService from '@/services/userService';
import { useState } from 'react';

import { useStore } from '@/store/store';

import * as DatePickerModule from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';

const DatePicker = DatePickerModule.default.default;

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
  const permissions = useStore(state => state.user.permissions);
  const canAdd = permissions.includes('users.create') || permissions.includes('contractors.create');
  const contracts = user.contracts ?? [];
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [saving, setSaving] = useState(false);

  const addContract = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setAddError('');
    try {
      await userService.addContract(user._id, data);
      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      setAddError(error.message);
    } finally {
      setSaving(false);
    }
  };
  const updateUser = useStore(state => state.updateUser);
  const [updateUserError, setUpdateUserError] = useState('');
  const [updateUserLoading, setUpdateUserLoading] = useState(false);

  const [formData, setFormData] = useState(() => ({
      contractId: contracts.find(c => c.isPrimary)?._id,
      contractNumber: '',
      roles: user.roles,
      name: user.name || '',
      otherNames: user.otherNames || '',
      title: user.title || '',
      phoneNumber: user.phoneNumber || '',
      naturalOrLegal: user.naturalOrLegal || '',
      nationalId: user.nationalId || '',
      businessType: user.businessType || '',
      contactInfoName: user.contactInfo?.name || '',
      contactInfoPosition: user.contactInfo?.position || '',
      address: user.address || '',
      plateNumber: user.plateNumber || '',
      isActive: String(user.isActive ?? true),
      area: user.area ?? '',
      hasOneContract: String(user.hasOneContract ?? true),
      parentContractNumber: user.parentContractNumber ?? '',
      contractStartDate: user.contractStartDate || '',
  }));

  const selected = contracts.find(c => c._id === formData.contractId);
  const selectContract = (event) => {
    const next = contracts.find(c => c._id === event.target.value);
    if (!next) return;
    const fields = ['businessType', 'address', 'plateNumber', 'area', 'contractStartDate'];
    const dirty = fields.some(key => String(formData[key]) !== String(selected?.[key] ?? ''));
    if (dirty && !window.confirm('تغییرات ذخیره‌نشده این قرارداد کنار گذاشته شود؟')) return;
    setFormData(prev => ({
      ...prev,
      contractId: next._id,
      ...Object.fromEntries(fields.map(key => [key, next[key] ?? ''])),
    }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const ownsContract = contracts.length > 0 || !!user.contractNumber;
  const isContractor = formData.roles.includes('contractor');
  const needsFirstContract = isContractor && !ownsContract;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const payload = {
      ...formData,
      contractNumber: needsFirstContract ? formData.contractNumber : undefined,
      roles: formData.roles === user.roles ? undefined : formData.roles,
      isActive: formData.isActive === 'true',
      hasOneContract: formData.hasOneContract === 'true',
      area: formData.area ? Number(formData.area) : undefined,
      parentContractNumber:
        formData.hasOneContract === 'false' && formData.parentContractNumber
          ? Number(formData.parentContractNumber)
          : undefined,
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
  const hasOneContract = formData.hasOneContract === 'true';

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

        {contracts.length > 0 && !adding && (
          <div className="flex items-center gap-3">
            <Label htmlFor="selectedContract">قرارداد</Label>
            <select id="selectedContract" value={formData.contractId} onChange={selectContract}
              className={selectClass}>
              {contracts.map(c => (
                <option key={c._id} value={c._id}>
                  {c.contractNumber}{c.isPrimary ? ' (اصلی)' : ''}
                </option>
              ))}
            </select>
            {canAdd && <Button type="button" variant="outline" disabled={updateUserLoading}
              onClick={() => { setAddError(''); setUpdateUserError(''); setAdding(true); }}>
              افزودن قرارداد
            </Button>}
          </div>
        )}
        {adding ? (
          <form onSubmit={addContract} className="space-y-4">
            <p>فقط قرارداد جدید ثبت می‌شود. تغییرات فرم ویرایش ذخیره نمی‌شوند.</p>
            <Label htmlFor="newNumber">شماره قرارداد جدید</Label>
            <Input id="newNumber" name="contractNumber" type="number" min="1"
              max={Number.MAX_SAFE_INTEGER} step="1" required />
            <Label htmlFor="newArea">مساحت (متر مربع)</Label>
            <Input id="newArea" name="area" type="number" min="0.01" step="any" required />
            {addError && <p role="alert" className="text-destructive">{addError}</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>ثبت قرارداد</Button>
              <Button type="button" variant="outline" disabled={saving}
                onClick={() => setAdding(false)}>بازگشت</Button>
            </div>
          </form>
        ) : (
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
          {needsFirstContract && (
            <p className="text-sm text-muted-foreground">
              برای افزودن نقش پیمانکار، شماره و مساحت اولین قرارداد را وارد کنید.
              این قرارداد به‌عنوان قرارداد اصلی ثبت می‌شود.
            </p>
          )}

          {/* اطلاعات واحد صنعتی */}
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

              {/* اطلاعات قرارداد */}
              <div className="space-y-4">
                <h3 className="font-semibold text-sm">اطلاعات قرارداد</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className={fieldClass}>
                    <Label htmlFor="contractNumber">
                      {needsFirstContract ? 'شماره اولین قرارداد *' : 'شماره قرارداد (غیرقابل تغییر)'}
                    </Label>
                    <Input
                      id="contractNumber"
                      name="contractNumber"
                      type="number"
                      min="1"
                      max={Number.MAX_SAFE_INTEGER}
                      step="1"
                      value={selected?.contractNumber ?? user?.contractNumber ?? formData.contractNumber}
                      onChange={handleChange}
                      readOnly={!needsFirstContract}
                      required={needsFirstContract}
                    />
                  </div>

                  <div className={fieldClass}>
                    <Label htmlFor="area">مساحت (متر مربع) *</Label>
                    <Input
                      id="area"
                      name="area"
                      min="0.01"
                      step="any"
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
                      disabled={!!selected || needsFirstContract}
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
                        readOnly={!!selected}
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
        </form>)}
      </DialogContent>
    </Dialog>
  );
}
