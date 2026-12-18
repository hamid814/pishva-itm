import { useState } from 'react';
import { useSearch } from 'wouter';
import {
  Palette,
  UserRound,
  Landmark,
  SlidersHorizontal,
  MapPin,
  Moon,
  Sun,
  Check,
  ChevronLeft,
} from 'lucide-react';

import { useStore } from '@/store/store';
import BankAccounts from './BankAccounts';
import CompanyAccounts from './CompanyAccounts';
import MyProfile from './MyProfile';
import StreetSettings from './StreetSettings';
import SystemSettings from './SystemSettings';
import { isSuperuser } from '@/lib/isSuperuser';

const sections = [
  { id: 'appearance', title: 'ظاهر سامانه', icon: Palette },
  { id: 'profile', title: 'اطلاعات کاربری من', icon: UserRound },
  { id: 'company', title: 'حساب‌های شرکت', icon: Landmark },
  { id: 'streets', title: 'خیابان‌ها', icon: MapPin, restricted: true },
  { id: 'accounts', title: 'حساب‌های بانکی', icon: Landmark, restricted: true },
  { id: 'system', title: 'تنظیمات سیستم', icon: SlidersHorizontal, restricted: true },
];

export default function SettingsPage() {
  const search = useSearch();
  const theme = useStore((state) => state.theme);
  const canManage = useStore(({ user }) => isSuperuser(user));
  const canReadCompanyAccounts = useStore(({ user }) => user?.permissions?.includes('companyAccounts.read'));
  const [activeSection, setActiveSection] = useState(
    canReadCompanyAccounts && new URLSearchParams(search).get('section') === 'company' ? 'company' : 'appearance');
  const setTheme = useStore((state) => state.setTheme);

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
              if (section.restricted && !canManage) return null;
              if (section.id === 'company' && !canReadCompanyAccounts) return null;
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
        </div>

        {/* Content */}
        <div className="lg:col-span-3 rounded-2xl border bg-card p-5 md:p-7">
          {activeSection === 'profile' && <MyProfile />}
          {activeSection === 'company' && canReadCompanyAccounts && <CompanyAccounts />}
          {activeSection === 'appearance' && (
            <>
              <div className="mb-6">
                <h2 className="font-bold text-lg">ظاهر سامانه</h2>
                <p className="text-xs text-muted-foreground mt-1">
                  ظاهر دلخواه خودت رو انتخاب کن
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {[
                  { id: 'light', title: 'روشن', icon: Sun },
                  { id: 'dark', title: 'تیره', icon: Moon },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = theme === item.id;

                  return (
                    <button
                      key={item.id}
                      onClick={() => setTheme(item.id)}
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
            </>
          )}

          {activeSection === 'streets' && canManage && <StreetSettings />}
          {activeSection === 'accounts' && canManage && <BankAccounts />}
          {activeSection === 'system' && canManage && <SystemSettings />}
        </div>
      </div>
    </div>
  );
}
