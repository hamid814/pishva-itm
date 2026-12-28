import { taxAccess, taxTabs } from '@/lib/taxAccess';
import { canIssue } from '../pages/charge/charge';
import { availableBillForms } from '../pages/billing/services';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useStore } from '@/store/store';
import { canCreateContract } from '../pages/contracts/permissions';

import {
  PanelsTopLeft,
  Users,
  FileText,
  Wallet,
  Droplets,
  ReceiptText,
  ClipboardCheck,
  Banknote,
  Settings,
  ChevronDown,
  List,
  PlusCircle,
  Route,
  Gauge,
  TriangleAlert,
  ChartColumn,
  Tags,
} from 'lucide-react';

const iconColors = new Map([
  [PanelsTopLeft, 'text-indigo-500'],
  [Users, 'text-[#2563EB]'],
  [FileText, 'text-orange-500'],
  [Wallet, 'text-[#16a34a]'],
  [Droplets, 'text-sky-500'],
  [Settings, 'text-slate-500'],
  [ReceiptText, 'text-teal-600'],
]);

export default function Sidebar({ collapsed }) {
  const [location] = useLocation();
  const user = useStore((state) => state.user);
  const activeRole = (code) =>
    user?.roles?.includes(code) &&
    user.roleOptions?.some((r) => r.code === code && r.isActive);
  const canReadWater = useStore((state) =>
    state.user?.permissions?.includes('water.subscriptions.read'),
  );
  const canReadBills = useStore((state) =>
    state.user?.permissions?.includes('bills.read'),
  );
  const [menus, setMenus] = useState({ location });
  if (menus.location !== location) {
    setMenus({ location });
  }

  const isActive = (href) => {
    if (href === '/') return location === '/';
    return location === href || location.startsWith(`${href}/`);
  };

  const usersActive = location.startsWith('/users');

  const usersOpen = menus['/users'] ?? usersActive;

  const toggleUsers = () => {
    setMenus(prev => ({ ...prev, '/users': !usersOpen }));
  };

  const contractItems = [
    ...(canCreateContract(user?.permissions)
      ? [['قرارداد جدید', '/contracts/new', PlusCircle]]
      : []),
    ['مدیریت قراردادها', '/contracts', List],
    ...(user?.permissions?.includes('users.read')
      ? [['پرونده طرف‌های قرارداد', '/contracts/files', Users]]
      : []),
  ];
  const waterItems = [
    [
      'انشعاب جدید',
      '/water/subscriptions/new',
      PlusCircle,
      'water.subscriptions.create',
    ],
    ['لیست انشعاب‌ها', '/water/subscriptions', List],
    [
      'ترتیب بازدید',
      '/water/subscriptions?action=order',
      Route,
      'water.subscriptions.update',
    ],
    ['ثبت قرائت', '/water/readings', Gauge, 'water.readings.create'],
    ['موارد مشکوک', '/water/anomalies', TriangleAlert, 'water.anomalies.read'],
    [
      'داشبورد و گزارش‌ها',
      '/water/reports',
      ChartColumn,
      'water.anomalies.read',
    ],
    ['تعرفه‌ها', '/water/tariffs', Tags, 'water.tariffs.read'],
  ].filter(
    ([, , , permission]) =>
      !permission || user?.permissions?.includes(permission),
  );

  const chargeItems = [
    ...(canIssue(user?.permissions) ? [['صدور شارژ', '/charge/billing', PlusCircle]] : []),
    ...(user?.permissions?.includes('charge.tariffs.read') ? [['تعرفه‌ها', '/charge/tariffs', Tags]] : []),
    ...(canReadBills ? [['داشبورد و گزارش‌ها', '/charge/reports', ChartColumn]] : []),
  ];

  const financeItems = [
    ['مدیریت مالی', '/finance', ChartColumn],
    ...(activeRole('contractor')
      ? [['قبوض و رسیدهای من', '/my-receipts', ReceiptText]]
      : []),
    ...(activeRole('accountant') || activeRole('superuser')
      ? [['بررسی رسیدها', '/receipt-inbox', ClipboardCheck]]
      : []),
    ...(['accountant', 'admin', 'superuser'].some(activeRole)
      ? [['مدیریت چک‌ها', '/cheques', Banknote]]
      : []),
    ...(availableBillForms(user?.permissions).length
      ? [['قبض جدید', '/bills/new', PlusCircle]]
      : []),
    ...(canReadBills ? [['مدیریت قبوض', '/bills', ReceiptText],
      ['عملیات صدور گروهی', '/bill-batches', ClipboardCheck]] : []),
    ...(canReadBills && ['accountant', 'admin', 'superuser'].some(activeRole)
      ? [['مدیریت پرداخت‌ها', '/payments', Banknote]]
      : []),
  ];

  const taxItems = taxTabs(taxAccess(user)).map(([title, href], i) =>
    [title, href, href.endsWith('settings') ? Settings : href.endsWith('products') ? Tags :
      href.endsWith('queue') ? ClipboardCheck : i === 0 ? ChartColumn : List]);
  const otherMenuItems = [
    {
      title: 'قراردادها',
      href: '/contracts',
      children: contractItems,
      icon: FileText,
    },
    ...(canReadWater
      ? [
          {
            title: 'مدیریت آب',
            href: '/water',
            children: waterItems,
            icon: Droplets,
          },
        ]
      : []),
    ...(chargeItems.length ? [{ title: 'مدیریت شارژ', href: '/charge', icon: ReceiptText, children: chargeItems }] : []),
    { title: 'مالی', href: '/finance', icon: Wallet, children: financeItems },
    ...(taxItems.length ? [{ title: 'مؤدیان', href: '/moadian', icon: ReceiptText, children: taxItems }] : []),
    { title: 'تنظیمات', href: '/settings', icon: Settings },
  ];

  const userSubItems = [
    { title: 'ساخت کاربر جدید', href: '/users/new', icon: PlusCircle },
    { title: 'لیست کاربران', href: '/users', icon: List },
    ...(activeRole('superuser')
      ? [{ title: 'نقش‌ها و دسترسی‌ها', href: '/users/roles', icon: Users }]
      : []),
  ];

  const menuClass = (active) =>
    `flex flex-col items-center justify-center gap-1
    rounded-md px-2 py-2 text-xs transition-colors
    md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm
    md:justify-start
    ${
      active
        ? 'bg-primary/85 dark:bg-primary text-primary-foreground font-medium'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
    }`;

  return (
    <aside
      className={`
        fixed bottom-0 right-0 left-0 z-40 border-t bg-sidebar
        text-sidebar-foreground p-2
        md:static md:overflow-y-auto md:shrink-0 md:border-t-0 md:border-l
        transition-all duration-300
        ${collapsed ? 'md:w-20 md:p-2' : 'md:w-64 md:p-4'}
      `}
    >
      <nav
        className="
          flex items-center justify-around p-2 max-md:px-0 max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1 max-md:[&>div>button]:px-0 max-md:[&_span]:text-[10px] max-md:[&>a]:px-0
          md:flex-col md:items-stretch md:justify-start md:gap-1 md:p-0
        "
      >
        {/* Dashboard */}
        <Link href="/" className={menuClass(isActive('/'))}>
          <PanelsTopLeft
            size={20}
            className={isActive('/') ? 'text-indigo-100 dark:text-indigo-500' : iconColors.get(PanelsTopLeft)}
          />
          <span className={collapsed ? 'md:hidden' : 'md:block'}>داشبورد</span>
        </Link>

        {/* Users */}
        <div className="relative md:w-full">
          <button
            type="button"
            onClick={toggleUsers}
            className={`${menuClass(usersActive)} w-full`}
            aria-expanded={usersOpen}
          >
            <Users size={20} className={iconColors.get(Users)} />

            <span className={collapsed ? 'md:hidden' : 'md:block'}>
              کاربران
            </span>

            <ChevronDown
              size={16}
              className={`
                hidden md:block mr-auto transition-transform duration-200
                ${usersOpen ? 'rotate-180' : ''}
                ${collapsed ? 'md:hidden' : ''}
              `}
            />
          </button>

          {!collapsed && (
            <div
              className={`
                overflow-hidden transition-all duration-300
                ${usersOpen ? 'max-h-40 opacity-100' : 'max-h-0 opacity-0'}
              `}
            >
              <div className="mt-1 mr-4 border-r border-sidebar-border pr-3 flex flex-col gap-1">
                {userSubItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === '/users'
                      ? location === '/users'
                      : location === item.href;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`
                        flex items-center gap-3 rounded-md px-3 py-2
                        text-sm transition-colors
                        ${
                          active
                            ? 'bg-sidebar-accent text-sidebar-primary font-medium'
                            : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                        }
                      `}
                    >
                      <Icon size={17} className={iconColors.get(Users)} />
                      <span>{item.title}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Other menu items */}
        {otherMenuItems.map((item) => {
          const Icon = item.icon;

          const active = isActive(item.href) || item.children?.some(([, href]) => isActive(href));
          const open = menus[item.href] ?? (active && !collapsed);
          const setOpen = (value) =>
            setMenus((prev) => ({
              ...prev,
              [item.href]: value,
            }));
          if (item.children)
            return (
              <div key={item.title} className="md:w-full">
                <button
                  type="button"
                  aria-label={item.title}
                  aria-expanded={open}
                  className={menuClass(active) + ' w-full'}
                  onClick={() => setOpen(!open)}
                >
                  <Icon size={20} className={iconColors.get(Icon)} />
                  <span className={collapsed ? 'md:hidden' : ''}>
                    {item.title}
                  </span>
                  {!collapsed && (
                    <ChevronDown
                      size={16}
                      className={`hidden md:block mr-auto transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                    />
                  )}
                </button>
                <div
                  aria-hidden={!open}
                  className={`grid transition-all duration-300 overflow-hidden max-md:absolute max-md:bottom-full max-md:inset-x-2 max-md:shadow-lg
                  ${collapsed ? 'md:fixed md:right-20 md:top-16 md:z-50 md:shadow-lg' : ''}
                  ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div
                      className={
                        'flex flex-col gap-1 bg-sidebar max-md:p-2 max-md:max-h-[65vh] max-md:overflow-y-auto ' +
                        (collapsed
                          ? 'md:p-2'
                          : 'md:mt-1 md:mr-4 md:border-r md:pr-3')
                      }
                    >
                      {item.children.map(([title, href, SubIcon]) => (
                        <Link
                          key={href}
                          href={href}
                          tabIndex={open ? 0 : -1}
                          onClick={() => setOpen(false)}
                          className={
                            'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ' +
                            (isActive(href) && !item.children.some(([, path]) => path.startsWith(href + '/') && isActive(path))
                              ? 'bg-sidebar-accent text-sidebar-primary font-medium'
                              : 'text-muted-foreground hover:bg-accent')
                          }
                        >
                          <SubIcon size={17} className={`shrink-0 ${iconColors.get(Icon)}`} />
                          {title}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.title}
              className={menuClass(isActive(item.href))}
            >
              <Icon size={20} className={iconColors.get(Icon)} />
              <span className={collapsed ? 'md:hidden' : 'md:block'}>
                {item.title}
              </span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
