import { useStore } from '@/store/store';

const AuthGuard = ({ children }) => {
  const isAuthChecked = useStore((state) => state.isAuthChecked);

  if (!isAuthChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return children;
};

export default AuthGuard;
