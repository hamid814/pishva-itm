import { Router, Route, Switch } from 'wouter';

import Layout from './components/layout/Layout';

import AuthInitializer from '@/components/auth/AuthInitializer';
import AuthGuard from '@/components/auth/AuthGuard';
import PrivateRoute from '@/components/auth/PrivateRoute';

import Login from '@/components/pages/auth/Login.jsx';

import Dashboard from './components/pages/Dashboard';
import Users from './components/pages/users/Users';
import Contracts from './components/pages/contracts/Contracts';
import Subscriptions from './components/pages/water/Subscriptions';
import Anomalies from './components/pages/water/Anomalies';
import ReadingEntry from './components/pages/water/ReadingEntry';
import Tariffs from './components/pages/water/Tariffs';
import CreateUser from './components/pages/users/CreateUser.jsx';
import Finance from './components/pages/Finance';
import Settings from './components/pages/Settings';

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
                    <Route path="/contracts" component={Contracts} />
                    <Route path="/water/subscriptions" component={Subscriptions} />
                    <Route path="/water/anomalies" component={Anomalies} />
                    <Route path="/water/readings" component={ReadingEntry} />
                    <Route path="/water/tariffs" component={Tariffs} />
                    <Route path="/finance" component={Finance} />
                    <Route path="/settings" component={Settings} />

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
