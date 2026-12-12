import {
  Wallet,
  TrendingUp,
  TrendingDown,
  HandCoins,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Receipt,
  MoreHorizontal,
} from 'lucide-react';

const stats = [
  {
    title: 'مجموع درآمد',
    value: '۴.۸ میلیارد',
    unit: 'تومان',
    detail: 'درآمد ثبت‌شده سال جاری',
    icon: TrendingUp,
    color: 'bg-emerald-500/10 text-emerald-600',
    trend: '+۱۸.۵٪',
  },
  {
    title: 'مجموع هزینه‌ها',
    value: '۱.۶ میلیارد',
    unit: 'تومان',
    detail: 'هزینه‌های ثبت‌شده',
    icon: TrendingDown,
    color: 'bg-rose-500/10 text-rose-600',
    trend: '+۸.۲٪',
  },
  {
    title: 'مطالبات',
    value: '۲.۴ میلیارد',
    unit: 'تومان',
    detail: 'مطالبات وصول‌نشده',
    icon: HandCoins,
    color: 'bg-amber-500/10 text-amber-600',
    trend: 'نیازمند پیگیری',
  },
  {
    title: 'موجودی صندوق',
    value: '۸۲۰ میلیون',
    unit: 'تومان',
    detail: 'موجودی فرضی حساب‌ها',
    icon: Wallet,
    color: 'bg-blue-500/10 text-blue-600',
    trend: 'به‌روز',
  },
];

const transactions = [
  {
    title: 'واریز شارژ ماهانه',
    description: 'شرکت صنایع فلزی پارس',
    date: 'امروز - ۱۰:۳۰',
    amount: '+ ۸۵,۰۰۰,۰۰۰',
    type: 'income',
    status: 'موفق',
  },
  {
    title: 'هزینه تعمیرات شبکه آب',
    description: 'واحد تأسیسات',
    date: 'امروز - ۰۹:۱۵',
    amount: '- ۲۴,۵۰۰,۰۰۰',
    type: 'expense',
    status: 'پرداخت شده',
  },
  {
    title: 'واریز شارژ ماهانه',
    description: 'شرکت آریا پلاست',
    date: 'دیروز - ۱۴:۲۰',
    amount: '+ ۶۲,۰۰۰,۰۰۰',
    type: 'income',
    status: 'موفق',
  },
  {
    title: 'هزینه خدمات نگهبانی',
    description: 'واحد حراست',
    date: 'دیروز - ۱۱:۰۰',
    amount: '- ۳۵,۰۰۰,۰۰۰',
    type: 'expense',
    status: 'پرداخت شده',
  },
  {
    title: 'واریز بابت بدهی معوق',
    description: 'شرکت سپهر صنعت',
    date: '۲ روز پیش',
    amount: '+ ۱۲۰,۰۰۰,۰۰۰',
    type: 'income',
    status: 'موفق',
  },
];

const debtors = [
  { name: 'شرکت آریا پلاست', amount: '۳۲۰ میلیون', days: '۴۵ روز' },
  { name: 'صنایع فلزی پارس', amount: '۲۸۰ میلیون', days: '۳۲ روز' },
  { name: 'شرکت سپهر صنعت', amount: '۱۹۵ میلیون', days: '۲۱ روز' },
  { name: 'تولیدی بهار', amount: '۱۴۰ میلیون', days: '۱۵ روز' },
];

export default function Finance() {
  return (
    <div className="space-y-6 pb-8" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">مدیریت مالی</h1>
          <p className="text-sm text-muted-foreground mt-2">
            نمای کلی وضعیت درآمد، هزینه‌ها و مطالبات شهرک
          </p>
        </div>

        <div className="flex items-center gap-2 text-sm rounded-xl border bg-card px-4 py-2.5">
          <Clock size={17} className="text-muted-foreground" />
          گزارش مالی سال ۱۴۰۵
        </div>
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
                <div className={`p-3 rounded-xl ${item.color}`}>
                  <Icon size={22} />
                </div>
                <MoreHorizontal size={20} className="text-muted-foreground" />
              </div>

              <p className="text-sm text-muted-foreground">{item.title}</p>

              <h2 className="text-2xl font-bold mt-2">{item.value}</h2>

              <div className="flex justify-between items-center gap-2 mt-3">
                <span className="text-xs text-muted-foreground">
                  {item.detail}
                </span>
                <span className="text-xs font-medium text-emerald-600 whitespace-nowrap">
                  {item.trend}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Financial overview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Income & Expenses */}
        <div className="xl:col-span-2 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-bold">گزارش درآمد و هزینه</h3>
              <p className="text-xs text-muted-foreground mt-1">
                مقایسه عملکرد مالی شش ماه اخیر
              </p>
            </div>

            <span className="text-xs bg-muted rounded-lg px-3 py-2">
              شش ماه اخیر
            </span>
          </div>

          <div className="flex flex-wrap gap-5 mb-6">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-3 h-3 rounded-sm bg-emerald-500" />
              درآمد
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="w-3 h-3 rounded-sm bg-rose-400" />
              هزینه
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 h-48 px-2">
            {[
              { month: 'تیر', income: 65, expense: 30 },
              { month: 'مرداد', income: 80, expense: 40 },
              { month: 'شهریور', income: 55, expense: 35 },
              { month: 'مهر', income: 90, expense: 45 },
              { month: 'آبان', income: 75, expense: 38 },
              { month: 'آذر', income: 100, expense: 50 },
            ].map((item) => (
              <div
                key={item.month}
                className="flex-1 h-full flex flex-col items-center justify-end gap-2"
              >
                <div className="flex items-end justify-center gap-1 h-full w-full">
                  <div
                    style={{ height: `${item.income}%` }}
                    className="w-1/3 max-w-7 rounded-t-md bg-emerald-500/80"
                  />
                  <div
                    style={{ height: `${item.expense}%` }}
                    className="w-1/3 max-w-7 rounded-t-md bg-rose-400/80"
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  {item.month}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Balance */}
        <div className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="font-bold">خلاصه عملکرد مالی</h3>
          <p className="text-xs text-muted-foreground mt-1 mb-6">
            وضعیت کلی درآمد و هزینه
          </p>

          <div className="rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 p-5 text-white">
            <p className="text-sm text-white/80">خالص عملکرد مالی</p>
            <h2 className="text-2xl font-bold mt-3">۳.۲ میلیارد</h2>
            <p className="text-xs text-white/80 mt-2">تومان</p>
          </div>

          <div className="space-y-5 mt-6">
            <div>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-muted-foreground">درآمد</span>
                <span className="font-semibold">۴.۸ میلیارد</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full w-full rounded-full bg-emerald-500" />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-muted-foreground">هزینه</span>
                <span className="font-semibold">۱.۶ میلیارد</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full w-1/3 rounded-full bg-rose-400" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-6 rounded-xl bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-400 text-xs">
            <CheckCircle2 size={17} />
            عملکرد مالی مثبت در این دوره
          </div>
        </div>
      </div>

      {/* Transactions */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="font-bold">تراکنش‌های اخیر</h3>
            <p className="text-xs text-muted-foreground mt-1">
              آخرین دریافت‌ها و پرداخت‌های ثبت‌شده
            </p>
          </div>
          <Receipt size={21} className="text-muted-foreground" />
        </div>

        <div className="space-y-1">
          {transactions.map((item, index) => (
            <div
              key={index}
              className="flex flex-wrap items-center gap-3 py-4 border-b last:border-0"
            >
              <div
                className={`p-3 rounded-xl ${
                  item.type === 'income'
                    ? 'bg-emerald-500/10 text-emerald-600'
                    : 'bg-rose-500/10 text-rose-600'
                }`}
              >
                {item.type === 'income' ? (
                  <ArrowDownLeft size={20} />
                ) : (
                  <ArrowUpRight size={20} />
                )}
              </div>

              <div className="flex-1 min-w-32">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {item.description}
                </p>
              </div>

              <div className="text-left">
                <p
                  className={`text-sm font-bold ${
                    item.type === 'income'
                      ? 'text-emerald-600'
                      : 'text-rose-600'
                  }`}
                >
                  {item.amount}
                </p>
                <p className="text-xs text-muted-foreground mt-1">تومان</p>
              </div>

              <span className="text-xs text-muted-foreground hidden md:block min-w-28 text-center">
                {item.date}
              </span>

              <span className="text-xs rounded-lg bg-emerald-500/10 text-emerald-600 px-3 py-2">
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Debtors */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="font-bold">بدهکاران مهم</h3>
            <p className="text-xs text-muted-foreground mt-1">
              واحدهایی که بیشترین مطالبات را دارند
            </p>
          </div>
          <AlertCircle size={21} className="text-amber-500" />
        </div>

        <div className="space-y-4">
          {debtors.map((item) => (
            <div
              key={item.name}
              className="flex flex-wrap items-center gap-3 border-b last:border-0 pb-4 last:pb-0"
            >
              <div className="p-3 rounded-xl bg-amber-500/10 text-amber-600">
                <FileText size={19} />
              </div>

              <div className="flex-1 min-w-32">
                <p className="text-sm font-semibold">{item.name}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {item.days} از سررسید
                </p>
              </div>

              <div className="text-left">
                <p className="font-bold text-sm">{item.amount}</p>
                <p className="text-xs text-muted-foreground mt-1">تومان</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
