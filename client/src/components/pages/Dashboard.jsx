import {
  Building2,
  Users,
  FileText,
  Wallet,
  TrendingUp,
  TrendingDown,
  Droplets,
  ArrowLeft,
  Activity,
  Clock,
  CheckCircle2,
  AlertCircle,
  MoreHorizontal,
} from 'lucide-react';

const stats = [
  {
    title: 'واحدهای صنعتی',
    value: '۱۲۸',
    detail: '۸ واحد جدید در این ماه',
    icon: Building2,
    color: 'bg-blue-500/10 text-blue-600',
    trend: '+۶.۲٪',
  },
  {
    title: 'کاربران سامانه',
    value: '۲۴۶',
    detail: '۱۲ کاربر فعال امروز',
    icon: Users,
    color: 'bg-violet-500/10 text-violet-600',
    trend: '+۱۲٪',
  },
  {
    title: 'قراردادها',
    value: '۱۸۴',
    detail: '۱۶۷ قرارداد فعال',
    icon: FileText,
    color: 'bg-emerald-500/10 text-emerald-600',
    trend: '+۴.۸٪',
  },
  {
    title: 'مطالبات',
    value: '۲.۴ میلیارد',
    detail: 'تومان مطالبات معوق',
    icon: Wallet,
    color: 'bg-amber-500/10 text-amber-600',
    trend: 'نیازمند پیگیری',
  },
];

const activities = [
  {
    title: 'ثبت بازدید کنتور آب',
    description: 'واحد صنعتی آریا پلاست',
    time: '۱۰ دقیقه پیش',
    icon: Droplets,
    color: 'text-blue-600 bg-blue-500/10',
  },
  {
    title: 'ثبت قرارداد جدید',
    description: 'شرکت صنایع فلزی پارس',
    time: '۳۵ دقیقه پیش',
    icon: FileText,
    color: 'text-violet-600 bg-violet-500/10',
  },
  {
    title: 'افزودن کاربر جدید',
    description: 'محمد احمدی',
    time: '۱ ساعت پیش',
    icon: Users,
    color: 'text-emerald-600 bg-emerald-500/10',
  },
  {
    title: 'ثبت پرداخت',
    description: 'واحد صنعتی سپهر',
    time: '۲ ساعت پیش',
    icon: Wallet,
    color: 'text-amber-600 bg-amber-500/10',
  },
];

const quickLinks = [
  {
    title: 'مدیریت کاربران',
    description: 'افزودن و مدیریت کاربران',
    icon: Users,
    color: 'text-violet-600 bg-violet-500/10',
  },
  {
    title: 'قراردادها',
    description: 'مشاهده قراردادهای شهرک',
    icon: FileText,
    color: 'text-blue-600 bg-blue-500/10',
  },
  {
    title: 'امور مالی',
    description: 'گزارش‌ها و مطالبات',
    icon: Wallet,
    color: 'text-emerald-600 bg-emerald-500/10',
  },
];

export default function Dashboard() {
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

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.title}
              className="rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
            >
              <div className="flex items-center justify-between mb-5">
                <div className={`rounded-xl p-3 ${item.color}`}>
                  <Icon size={22} />
                </div>
                <MoreHorizontal className="text-muted-foreground" size={20} />
              </div>

              <p className="text-sm text-muted-foreground mb-2">{item.title}</p>

              <h2 className="text-2xl font-bold tracking-tight mb-3">
                {item.value}
              </h2>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">{item.detail}</span>
                <span className="text-emerald-600 font-medium whitespace-nowrap">
                  {item.trend}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle section */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Chart */}
        <div className="xl:col-span-2 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-bold">گزارش درآمد ماهانه</h3>
              <p className="text-xs text-muted-foreground mt-1">
                درآمد فرضی شهرک در شش ماه اخیر
              </p>
            </div>
            <span className="text-xs rounded-lg bg-muted px-3 py-2">
              ۶ ماه اخیر
            </span>
          </div>

          <div className="flex items-end justify-between gap-3 h-44 px-2">
            {[
              { month: 'تیر', height: '45%' },
              { month: 'مرداد', height: '65%' },
              { month: 'شهریور', height: '50%' },
              { month: 'مهر', height: '80%' },
              { month: 'آبان', height: '60%' },
              { month: 'آذر', height: '95%' },
            ].map((item, index) => (
              <div
                key={item.month}
                className="flex-1 h-full flex flex-col justify-end items-center gap-2"
              >
                <div className="w-full flex items-end justify-center h-full">
                  <div
                    style={{ height: item.height }}
                    className={`w-full max-w-12 rounded-t-lg transition-all ${
                      index === 5
                        ? 'bg-gradient-to-t from-indigo-600 to-blue-400'
                        : 'bg-blue-500/20 hover:bg-blue-500/40'
                    }`}
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  {item.month}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Estate status */}
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="font-bold mb-1">وضعیت واحدها</h3>
          <p className="text-xs text-muted-foreground mb-6">
            نمای کلی وضعیت واحدهای صنعتی
          </p>

          <div className="flex items-center justify-center py-3">
            <div
              className="relative h-40 w-40 rounded-full flex items-center justify-center"
              style={{
                background:
                  'conic-gradient(#10b981 0% 72%, #f59e0b 72% 88%, #e5e7eb 88% 100%)',
              }}
            >
              <div className="h-28 w-28 rounded-full bg-card flex flex-col items-center justify-center">
                <span className="text-3xl font-bold">۱۲۸</span>
                <span className="text-xs text-muted-foreground">کل واحدها</span>
              </div>
            </div>
          </div>

          <div className="space-y-3 mt-5">
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                فعال
              </span>
              <span className="font-semibold">۹۲ واحد</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                در حال ساخت
              </span>
              <span className="font-semibold">۲۰ واحد</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
                غیرفعال
              </span>
              <span className="font-semibold">۱۶ واحد</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom section */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Activities */}
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-bold">فعالیت‌های اخیر</h3>
              <p className="text-xs text-muted-foreground mt-1">
                آخرین اتفاقات سامانه
              </p>
            </div>
            <Activity className="text-muted-foreground" size={20} />
          </div>

          <div className="space-y-5">
            {activities.map((item) => {
              const Icon = item.icon;

              return (
                <div key={item.title} className="flex items-center gap-3">
                  <div className={`p-3 rounded-xl ${item.color}`}>
                    <Icon size={19} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {item.description}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {item.time}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick access */}
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="font-bold mb-1">دسترسی سریع</h3>
          <p className="text-xs text-muted-foreground mb-5">
            میانبر بخش‌های پرکاربرد سامانه
          </p>

          <div className="space-y-3">
            {quickLinks.map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.title}
                  className="flex items-center gap-3 rounded-xl border p-4 transition hover:bg-muted/50 cursor-pointer"
                >
                  <div className={`p-3 rounded-xl ${item.color}`}>
                    <Icon size={20} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {item.description}
                    </p>
                  </div>
                  <ArrowLeft size={17} className="text-muted-foreground" />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
