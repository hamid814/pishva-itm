import { Link, useLocation } from 'wouter';
import {
  LayoutDashboard,
  PanelsTopLeft,
  Users,
  FileText,
  Wallet,
  Settings,
} from 'lucide-react';

import { Separator } from '@/components/ui/separator';

const menuItems = [
  { title: 'داشبورد', href: '/', icon: PanelsTopLeft },
  { title: 'کاربران', href: '/users', icon: Users },
  { title: 'قراردادها', href: '/contracts', icon: FileText },
  { title: 'مالی', href: '/finance', icon: Wallet },
  { title: 'تنظیمات', href: '/settings', icon: Settings },
];

export default function Sidebar({ collapsed }) {
  const [location] = useLocation();

  const isActive = (href) => {
    if (href === '/') return location === '/';
    return location === href || location.startsWith(`${href}/`);
  };

  return (
    <aside
      className={`
    fixed bottom-0 right-0 left-0 z-40 border-t bg-background p-2
    md:static md:shrink-0 md:border-t-0 md:border-l
    transition-all duration-300
    ${collapsed ? 'md:w-20 md:p-2' : 'md:w-64 md:p-4'}
  `}
    >
      <nav
        className="
        flex items-center justify-around p-2
        md:flex-col md:items-stretch md:justify-start md:gap-1 md:p-0
      "
      >
        {menuItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`
                flex flex-col items-center justify-center gap-1
                rounded-md px-2 py-2 text-xs transition-colors
                md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm
                md:justify-start
                ${
                  active
                    ? 'bg-primary text-primary-foreground font-medium'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }
              `}
            >
              <Icon size={20} />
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
