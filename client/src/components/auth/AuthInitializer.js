import { useEffect } from 'react';
import { useStore } from '@/store/store';

const AuthInitializer = ({ children }) => {
  const checkAuth = useStore((state) => state.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return children;
};

export default AuthInitializer;
