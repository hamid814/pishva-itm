import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Menu } from 'lucide-react';

export default function Navbar({ onMenuClick }) {
  return (
    <header className="h-16 shrink-0 border-b bg-background flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          onClick={onMenuClick}
        >
          <Menu size={20} />
        </Button>

        <h1 className="font-semibold text-sm sm:text-base">
          سیستم مدیریت شهرک صنعتی پیشوا
        </h1>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:block text-sm text-muted-foreground">
          مدیر سیستم
        </span>

        <Avatar className="h-9 w-9">
          <AvatarFallback>م ر</AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}
