import { useState } from 'react';
import {
  Settings,
  Building2,
  User,
  Bell,
  ShieldCheck,
  Palette,
  Save,
  Mail,
  Phone,
  MapPin,
  Lock,
  Moon,
  Sun,
  Monitor,
  Check,
  ChevronLeft,
  Globe,
} from 'lucide-react';

import { useStore } from '@/store/store';
import StreetSettings from './StreetSettings';

const sections = [
  { id: 'general', title: 'عمومی', icon: Settings },
  { id: 'company', title: 'اطلاعات شرکت', icon: Building2 },
  { id: 'streets', title: 'خیابان‌ها', icon: MapPin },
  { id: 'account', title: 'حساب کاربری', icon: User },
  { id: 'notifications', title: 'اعلان‌ها', icon: Bell },
  { id: 'security', title: 'امنیت', icon: ShieldCheck },
  { id: 'appearance', title: 'ظاهر سامانه', icon: Palette },
];

function SettingRow({ title, description, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 border-b last:border-0">
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground mt-1">{description}</p>
      </div>
      {children}
    </div>
  );
}

function Toggle({ defaultChecked = false }) {
  const [checked, setChecked] = useState(defaultChecked);

  return (
    <button
      type="button"
      onClick={() => setChecked(!checked)}
      className={`w-11 h-6 rounded-full relative transition-colors ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${
          checked ? 'right-1' : 'right-6'
        }`}
      />
    </button>
  );
}

function Field({ label, value, icon: Icon }) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <div className="relative">
        {Icon && (
          <Icon
            size={17}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
        )}
        <input
          defaultValue={value}
          className={`w-full h-11 rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30 ${
            Icon ? 'pr-10' : ''
          }`}
        />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState('general');
  const theme = useStore((state) => state.theme);
  const canManageStreets = useStore(({ user }) => user?.roles?.includes('superuser') &&
    user.roleOptions?.some(role => role.code === 'superuser' && role.isActive));
  const setTheme = useStore((state) => state.setTheme);

  const save = () => {
    alert('تنظیمات نمایشی با موفقیت ذخیره شد!');
  };

  return (
    <div className="space-y-6 pb-8" dir="rtl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">تنظیمات سامانه</h1>
        <p className="text-sm text-muted-foreground mt-2">
          مدیریت تنظیمات و شخصی‌سازی سامانه مدیریت شهرک صنعتی پیشوا
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Sidebar */}
        <div className="lg:col-span-1">
          <div className="rounded-2xl border bg-card p-3 space-y-1">
            {sections.map((section) => {
              if (section.id === 'streets' && !canManageStreets) return null;
              const Icon = section.icon;
              const active = activeSection === section.id;

              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon size={19} />
                  <span className="flex-1 text-right">{section.title}</span>
                  <ChevronLeft size={16} />
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white">
            <ShieldCheck size={27} className="mb-3" />
            <p className="font-bold">سامانه مدیریت پیشوا</p>
            <p className="text-xs text-white/75 mt-2">
              نسخه آزمایشی رابط کاربری
            </p>
            <p className="text-xs text-white/60 mt-4">Version 1.0.0</p>
          </div>
        </div>

        {/* Content */}
        <div className="lg:col-span-3 rounded-2xl border bg-card p-5 md:p-7">
          {activeSection === 'general' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">تنظیمات عمومی</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  تنظیمات پایه سامانه
                </p>
              </div>

              <div className="space-y-2">
                <Field
                  label="نام سامانه"
                  value="سامانه مدیریت شهرک صنعتی پیشوا"
                />
                <Field label="زبان سامانه" value="فارسی" icon={Globe} />
                <Field label="منطقه زمانی" value="Asia/Tehran" />

                <SettingRow
                  title="نمایش تاریخ شمسی"
                  description="استفاده از تقویم شمسی در بخش‌های سامانه"
                >
                  <Toggle defaultChecked />
                </SettingRow>

                <SettingRow
                  title="فعال بودن اعلان‌های سامانه"
                  description="نمایش پیام‌های اطلاع‌رسانی"
                >
                  <Toggle defaultChecked />
                </SettingRow>
              </div>
            </>
          )}

          {activeSection === 'company' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">اطلاعات شرکت</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  مشخصات شرکت خدماتی شهرک صنعتی پیشوا
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <Field label="نام شرکت" value="شرکت خدماتی شهرک صنعتی پیشوا" />
                <Field label="نام شهرک" value="شهرک صنعتی پیشوا" />
                <Field label="شماره تماس" value="۰۲۱-XXXXXXXX" icon={Phone} />
                <Field label="ایمیل" value="info@example.com" icon={Mail} />
                <div className="sm:col-span-2">
                  <Field
                    label="نشانی"
                    value="استان تهران، شهرستان پیشوا"
                    icon={MapPin}
                  />
                </div>
              </div>
            </>
          )}

          {activeSection === 'account' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">حساب کاربری</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  اطلاعات حساب شخصی شما
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <Field
                  label="نام و نام خانوادگی"
                  value="مدیر سامانه"
                  icon={User}
                />
                <Field label="شماره موبایل" value="۰۹۱۲XXXXXXX" icon={Phone} />
                <Field label="نقش کاربری" value="مدیر سیستم" />
              </div>

              <div className="mt-6 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
                برای تغییر رمز عبور از بخش امنیت استفاده کنید.
              </div>
            </>
          )}

          {activeSection === 'notifications' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">تنظیمات اعلان‌ها</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  مدیریت نحوه دریافت اطلاع‌رسانی‌ها
                </p>
              </div>

              <SettingRow
                title="اعلان‌های مالی"
                description="اطلاع‌رسانی درباره پرداخت‌ها و مطالبات"
              >
                <Toggle defaultChecked />
              </SettingRow>

              <SettingRow
                title="اعلان کاربران جدید"
                description="اطلاع‌رسانی هنگام ایجاد حساب کاربری"
              >
                <Toggle defaultChecked />
              </SettingRow>

              <SettingRow
                title="اعلان قراردادها"
                description="اطلاع‌رسانی درباره قراردادهای جدید و تمدیدها"
              >
                <Toggle defaultChecked />
              </SettingRow>

              <SettingRow
                title="گزارش روزانه"
                description="دریافت خلاصه فعالیت‌های روزانه"
              >
                <Toggle />
              </SettingRow>
            </>
          )}

          {activeSection === 'security' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">امنیت حساب</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  تنظیمات امنیتی و مدیریت دسترسی
                </p>
              </div>

              <div className="space-y-5">
                <div className="flex items-center gap-3 rounded-xl bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck size={24} />
                  <div>
                    <p className="text-sm font-bold">حساب شما محافظت شده است</p>
                    <p className="text-xs mt-1">احراز هویت فعال است</p>
                  </div>
                </div>

                <Field label="رمز عبور فعلی" value="••••••••" icon={Lock} />
                <Field label="رمز عبور جدید" value="••••••••" icon={Lock} />
                <Field
                  label="تکرار رمز عبور جدید"
                  value="••••••••"
                  icon={Lock}
                />

                <SettingRow
                  title="خروج خودکار"
                  description="خروج از حساب پس از مدت عدم فعالیت"
                >
                  <Toggle />
                </SettingRow>
              </div>
            </>
          )}

          {activeSection === 'appearance' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">ظاهر سامانه</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  ظاهر دلخواه خودت رو انتخاب کن
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                {[
                  { id: 'light', title: 'روشن', icon: Sun },
                  { id: 'dark', title: 'تیره', icon: Moon },
                  { id: 'system', title: 'سیستم', icon: Monitor },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = theme === item.id;

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.id !== 'system') setTheme(item.id);
                      }}
                      className={`relative rounded-2xl border p-5 flex flex-col items-center gap-3 transition ${
                        active
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                          : 'hover:bg-muted/50'
                      }`}
                    >
                      <Icon size={28} />
                      <span className="text-sm font-medium">{item.title}</span>
                      {active && (
                        <span className="absolute top-3 left-3 text-primary">
                          <Check size={18} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 rounded-xl bg-muted/50 p-4 text-xs text-muted-foreground">
                انتخاب تم روشن و تیره در حال حاضر فعال است. حالت سیستم فعلاً
                نمایشی است.
              </div>
            </>
          )}

          {activeSection === 'streets' && canManageStreets && <StreetSettings />}
          {activeSection !== 'streets' && <div className="flex justify-end mt-8 pt-5 border-t">
            <button
              onClick={save}
              className="flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-5 py-2.5 text-sm font-medium hover:opacity-90 transition"
            >
              <Save size={17} />
              ذخیره تنظیمات
            </button>
          </div>}
        </div>
      </div>
    </div>
  );
}
