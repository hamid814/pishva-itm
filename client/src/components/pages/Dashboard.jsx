import {
  Building2,
} from 'lucide-react';
import { useStore } from '@/store/store';
import ContractorFile from './users/ContractorFile';

export default function Dashboard() {
  const user = useStore(state => state.user);
  if (user?.roles?.includes('contractor') && user.roleOptions?.some(r => r.code === 'contractor' && r.isActive)) {
    return <ContractorFile key={user.id} personal canSeeAccounts={user.permissions.includes('companyAccounts.read')} />;
  }
  return (
    <div className="space-y-6 pb-8" dir="rtl">
      {/* Welcome */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-blue-700 via-blue-600 to-indigo-500 p-6 text-white shadow-lg">
        <div className="relative z-10 max-w-xl">
          <p className="text-sm text-blue-100 mb-2">
            پنل مدیریت شهرک صنعتی پیشوا
          </p>
          <h1 className="text-2xl md:text-3xl font-bold mb-3">خوش اومدی! 👋</h1>
          <p className="text-sm md:text-base text-blue-100 leading-7">
            همه‌چیز برای مدیریت بهتر شهرک آماده‌ست. امروز هم یه قدم دیگه به نظم
            بیشتر نزدیک می‌شیم.
          </p>
        </div>

        <div className="absolute -left-8 -bottom-20 h-64 w-64 rounded-full bg-white/10" />
        <div className="absolute left-36 -top-20 h-48 w-48 rounded-full bg-white/10" />
        <Building2 className="absolute left-8 bottom-5 h-24 w-24 text-white/15" />
      </div>
    </div>
  );
}
