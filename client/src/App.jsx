import { Router, Route, Switch } from 'wouter';

import Layout from './components/layout/Layout';

import AuthInitializer from '@/components/auth/AuthInitializer';
import AuthGuard from '@/components/auth/AuthGuard';
import PrivateRoute from '@/components/auth/PrivateRoute';

import Login from '@/components/pages/auth/Login.jsx';

import Dashboard from './components/pages/Dashboard';
import Users from './components/pages/Users';
import CreateUser from './components/pages/users/CreateUser.jsx';

function NotFound() {
  return (
    <div className="text-center py-10">
      <h1 className="text-xl font-bold">صفحه پیدا نشد!</h1>
    </div>
  );
}

export default function App() {
  return (
    <AuthInitializer>
      <AuthGuard>
        <Router>
          <Switch>
            {/* Public Routes */}
            <Route path="/login" component={Login} />

            {/* Private Routes */}
            <Route>
              <PrivateRoute>
                <Layout>
                  <Switch>
                    <Route path="/" component={Dashboard} />
                    <Route path="/users/new" component={CreateUser} />
                    <Route path="/users" component={Users} />

                    <Route>
                      <NotFound />
                    </Route>
                  </Switch>
                </Layout>
              </PrivateRoute>
            </Route>
          </Switch>
        </Router>
      </AuthGuard>
    </AuthInitializer>
  );
}
