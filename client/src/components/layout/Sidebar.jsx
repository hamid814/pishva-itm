import { useState } from 'react';
import { Link, useLocation } from 'wouter';

import {
  PanelsTopLeft,
  Users,
  FileText,
  Wallet,
  Settings,
  ChevronDown,
  UserPlus,
  UserRound,
} from 'lucide-react';

export default function Sidebar({ collapsed }) {
  const [location] = useLocation();
  const [usersOpen, setUsersOpen] = useState(false);

  const isActive = (href) => {
    if (href === '/') return location === '/';
    return location === href || location.startsWith(`${href}/`);
  };

  const usersActive = location.startsWith('/users');

  const toggleUsers = () => {
    setUsersOpen((prev) => !prev);
  };

  const otherMenuItems = [
    { title: 'قراردادها', href: '/contracts', icon: FileText },
    { title: 'مالی', href: '/finance', icon: Wallet },
    { title: 'تنظیمات', href: '/settings', icon: Settings },
  ];

  const userSubItems = [
    { title: 'ساخت کاربر جدید', href: '/users/new', icon: UserPlus },
    { title: 'لیست کاربران', href: '/users', icon: UserRound },
  ];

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
        {/* Dashboard */}
        <Link
          href="/"
          className={`
            flex flex-col items-center justify-center gap-1
            rounded-md px-2 py-2 text-xs transition-colors
            md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm
            md:justify-start
            ${
              isActive('/')
                ? 'bg-primary text-primary-foreground font-medium'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }
          `}
        >
          <PanelsTopLeft size={20} />
          <span className={collapsed ? 'md:hidden' : 'md:block'}>داشبورد</span>
        </Link>

        {/* Users */}
        <div className="relative w-full">
          <button
            type="button"
            onClick={toggleUsers}
            className={`
              flex flex-col items-center justify-center gap-1
              rounded-md px-2 py-2 text-xs transition-colors w-full
              md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm
              md:justify-start
              ${
                usersActive
                  ? 'bg-primary text-primary-foreground font-medium'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }
            `}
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

          {/* Users submenu */}
          {!collapsed && (
            <div
              className={`
                overflow-hidden transition-all duration-300
                ${usersOpen ? 'max-h-40 opacity-100' : 'max-h-0 opacity-0'}
              `}
            >
              <div className="mt-1 mr-4 border-r pr-3 flex flex-col gap-1">
                {userSubItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`
                        flex items-center gap-3 rounded-md px-3 py-2
                        text-sm transition-colors
                        ${
                          active
                            ? 'bg-muted text-foreground font-medium'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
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
