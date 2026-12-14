import { Redirect, useLocation } from 'wouter';
import ChangePassword from '@/components/pages/auth/ChangePassword';
import { useStore } from '@/store/store';

const PrivateRoute = ({ children }) => {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const firstLogin = useStore((state) => state.user?.isFirstLogin);
  const [path] = useLocation();

  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  if (path === '/change-password') {
    return firstLogin ? <ChangePassword /> : <Redirect to="/" replace />;
  }

  return firstLogin ? <Redirect to="/change-password" replace /> : children;
};

export default PrivateRoute;
