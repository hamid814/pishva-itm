import { Router, Route, Switch } from 'wouter';
import Layout from './components/layout/Layout';

import AuthInitializer from '@/components/auth/AuthInitializer';

import Dashboard from './components/pages/Dashboard';
import Users from './components/pages/Users';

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
      <Router>
        <Layout>
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/users" component={Users} />

            <Route>
              <NotFound />
            </Route>
          </Switch>
        </Layout>
      </Router>
    </AuthInitializer>
  );
}
