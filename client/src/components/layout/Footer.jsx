export default function Footer() {
  return (
    <footer className="h-10 shrink-0 border-t bg-background flex items-center justify-center">
      <p className="text-xs text-muted-foreground">
        © {new Date().getFullYear()} سیستم مدیریت شهرک صنعتی پیشوا
      </p>
    </footer>
  );
}
