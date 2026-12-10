import { useState } from 'react';

import Navbar from './Navbar';
import Sidebar from './Sidebar';
import Footer from './Footer';

export default function Layout({ children }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-muted/30">
      <Navbar onMenuClick={() => setSidebarCollapsed((prev) => !prev)} />

      <div className="flex flex-1 min-h-0">
        <Sidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6 pb-24 md:pb-6">
          {children}
        </main>
      </div>

      <div className="hidden md:block">
        <Footer />
      </div>
    </div>
  );
}
