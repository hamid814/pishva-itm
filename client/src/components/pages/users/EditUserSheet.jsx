import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

const initialForm = {
  name: '',
  otherNames: '',
  title: '',
  phoneNumber: '',
  naturalOrLegal: 'natural',
  nationalId: '',
  businessType: '',
  address: '',
  plateNumber: '',
  isActive: true,
};

export default function EditUserSheet({ user, open, onOpenChange, onSaved }) {
  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    if (!user) return;

    setForm({
      name: user.name || '',
      otherNames: user.otherNames || '',
      title: user.title || '',
      phoneNumber: user.phoneNumber || '',
      naturalOrLegal: user.naturalOrLegal || 'natural',
      nationalId: user.nationalId || '',
      businessType: user.businessType || '',
      address: user.address || '',
      plateNumber: user.plateNumber || '',
      isActive: user.isActive ?? true,
    });
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const fields = [
    { name: 'name', label: 'نام و نام خانوادگی' },
    { name: 'otherNames', label: 'نام‌های دیگر' },
    { name: 'title', label: 'عنوان خطاب' },
    { name: 'phoneNumber', label: 'شماره موبایل' },
    { name: 'nationalId', label: 'کد ملی / شناسه ملی' },
    { name: 'businessType', label: 'صنف' },
    { name: 'plateNumber', label: 'شماره پلاک' },
    { name: 'address', label: 'آدرس' },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="sm:max-w-2xl max-h-[90vh] overflow-y-auto text-right"
      >
        <DialogHeader>
          <DialogTitle>ویرایش اطلاعات کاربر</DialogTitle>
          <DialogDescription>{user?.name || 'اطلاعات کاربر'}</DialogDescription>
        </DialogHeader>

        <form className="space-y-6 mt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map((field) => (
              <div key={field.name} className="space-y-2">
                <Label htmlFor={field.name}>{field.label}</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  value={form[field.name]}
                  onChange={handleChange}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <input
              id="isActive"
              type="checkbox"
              checked={form.isActive}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  isActive: e.target.checked,
                }))
              }
            />
            <Label htmlFor="isActive">کاربر فعال باشد</Label>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              انصراف
            </Button>

            <Button type="submit">ذخیره تغییرات</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
