import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ContactInfoFields({ value, onChange }) {
  return (
    <fieldset className="space-y-4 rounded-xl border p-4">
      <legend className="px-2 text-sm font-semibold">اطلاعات شخص رابط</legend>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contactInfoName">نام شخص رابط</Label>
          <Input
            id="contactInfoName"
            name="contactInfoName"
            value={value.contactInfoName}
            onChange={onChange}
            placeholder="نام و نام خانوادگی"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contactInfoPosition">سمت شخص رابط</Label>
          <Input
            id="contactInfoPosition"
            name="contactInfoPosition"
            value={value.contactInfoPosition}
            onChange={onChange}
            placeholder="مثلاً مدیرعامل"
          />
        </div>
      </div>
    </fieldset>
  );
}
