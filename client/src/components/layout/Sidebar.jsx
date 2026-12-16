import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useStore } from '@/store/store';

import {
  PanelsTopLeft,
  Users,
  FileText,
  Wallet,
  Droplets,
  Settings,
  ChevronDown,
  UserPlus,
  UserRound,
} from 'lucide-react';

export default function Sidebar({ collapsed }) {
  const [location] = useLocation();
  const canReadWater = useStore(state => state.user?.permissions?.includes('water.subscriptions.read'));
  const [usersMenu, setUsersMenu] = useState(null);

  const isActive = (href) => {
    if (href === '/') return location === '/';
    return location === href || location.startsWith(`${href}/`);
  };

  const usersActive = location.startsWith('/users');

  const usersOpen = usersMenu?.location === location ? usersMenu.open : usersActive;

  const toggleUsers = () => {
    setUsersMenu({ location, open: !usersOpen });
  };

  const otherMenuItems = [
    { title: 'قراردادها', href: '/contracts', icon: FileText },
    ...(canReadWater ? [{ title: 'مدیریت آب', href: '/water/subscriptions', icon: Droplets }] : []),
    { title: 'مالی', href: '/finance', icon: Wallet },
    { title: 'تنظیمات', href: '/settings', icon: Settings },
  ];

  const userSubItems = [
    { title: 'ساخت کاربر جدید', href: '/users/new', icon: UserPlus },
    { title: 'لیست کاربران', href: '/users', icon: UserRound },
  ];

  const menuClass = (active) =>
    `flex flex-col items-center justify-center gap-1
    rounded-md px-2 py-2 text-xs transition-colors
    md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm
    md:justify-start
    ${
      active
        ? 'bg-primary text-primary-foreground font-medium'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
    }`;

  return (
    <aside
      className={`
        fixed bottom-0 right-0 left-0 z-40 border-t bg-sidebar
        text-sidebar-foreground p-2
        md:static md:shrink-0 md:border-t-0 md:border-l
        transition-all duration-300
        ${collapsed ? 'md:w-20 md:p-2' : 'md:w-64 md:p-4'}
      `}
    >
      <nav
        className="
          flex items-center justify-around p-2 max-md:[&>*]:flex-1 max-md:[&_span]:text-[10px] max-md:[&>a]:px-0
          md:flex-col md:items-stretch md:justify-start md:gap-1 md:p-0
        "
      >
        {/* Dashboard */}
        <Link href="/" className={menuClass(isActive('/'))}>
          <PanelsTopLeft size={20} />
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
            <Users size={20} />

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
                      <Icon size={17} />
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

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.title}
              className={menuClass(isActive(item.href === '/water/subscriptions' ? '/water' : item.href))}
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
