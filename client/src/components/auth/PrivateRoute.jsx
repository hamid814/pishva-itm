import { Redirect } from 'wouter';
import { useStore } from '@/store/store';

const PrivateRoute = ({ children }) => {
  const isAuthenticated = useStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  return children;
};

export default PrivateRoute;
