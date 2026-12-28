import { lazy, Suspense } from 'react';
import Moadian from './components/pages/Moadian';
import { Router, Route, Switch } from 'wouter';

import Layout from './components/layout/Layout';

import AuthInitializer from '@/components/auth/AuthInitializer';
import AuthGuard from '@/components/auth/AuthGuard';
import PrivateRoute from '@/components/auth/PrivateRoute';

import Login from '@/components/pages/auth/Login.jsx';

import Dashboard from './components/pages/Dashboard';
import Users from './components/pages/users/Users';
import ContractorFile from './components/pages/users/ContractorFile';
import ContractorFiles from './components/pages/contracts/ContractorFiles';
import Roles from './components/pages/users/Roles';
import Contracts, { CreateContract } from './components/pages/contracts/Contracts';
import Subscriptions, { CreateSubscription } from './components/pages/water/Subscriptions';
import Anomalies from './components/pages/water/Anomalies';
import ReadingEntry from './components/pages/water/ReadingEntry';
import Tariffs from './components/pages/water/Tariffs';
import SystemSettings from './components/pages/SystemSettings';
import Receipts from './components/pages/Receipts';
import Cheques from './components/pages/Cheques';
import ConsumptionReport from './components/pages/water/ConsumptionReport';
import ReadingReport from './components/pages/water/ReadingReport';
import FinancialReport from './components/pages/water/FinancialReport';
import WaterReports from './components/pages/water/WaterReports';
import Bills from './components/pages/Bills';
import Payments from './components/pages/Payments';
import NewBill from './components/pages/billing/NewBill';
import SmartBills from './components/pages/water/SmartBills';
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

const ChargeReports = lazy(() => import('./components/pages/charge/ChargeReports'));
const ChargeBilling = lazy(() => import('./components/pages/charge/ChargeBilling'));
const ChargeTariffs = lazy(() => import('./components/pages/charge/ChargeTariffs'));
const BillBatches = lazy(() => import('./components/pages/billing/BillBatches'));
const BillBatchDetails = lazy(() => import('./components/pages/billing/BillBatchDetails'));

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
                  <Suspense fallback={<p role="status">در حال دریافت صفحه…</p>}>
                  <Switch>
                    <Route path="/" component={Dashboard} />
                    <Route path="/users/new" component={CreateUser} />
                    <Route path="/users/roles" component={Roles} />
                    <Route path="/users" component={Users} />
                    <Route path="/users/:id/file" component={ContractorFile} />
                    <Route path="/contracts/new" component={CreateContract} />
                    <Route path="/contracts/files" component={ContractorFiles} />
                    <Route path="/contracts/files/:id">{params => <ContractorFile params={params} directory />}</Route>
                    <Route path="/contracts" component={Contracts} />
                    <Route path="/water/subscriptions/new" component={CreateSubscription} />
                    <Route path="/water/subscriptions" component={Subscriptions} />
                    <Route path="/water/reports/consumption" component={ConsumptionReport} />
                    <Route path="/water/reports/readings" component={ReadingReport} />
                    <Route path="/water/reports/financial" component={FinancialReport} />
                    <Route path="/water/reports" component={WaterReports} />
                    <Route path="/water/anomalies" component={Anomalies} />
                    <Route path="/water/readings" component={ReadingEntry} />
                    <Route path="/water/tariffs" component={Tariffs} />
                    <Route path="/my-receipts" component={Receipts} />
                    <Route path="/receipt-inbox"><Receipts inbox /></Route>
                    <Route path="/cheques" component={Cheques} />
                    <Route path="/charge/billing" component={ChargeBilling} />
                    <Route path="/charge/tariffs" component={ChargeTariffs} />
                    <Route path="/charge/reports" component={ChargeReports} />
                    <Route path="/bill-batches/:id" component={BillBatchDetails} />
                    <Route path="/bill-batches" component={BillBatches} />
                    <Route path="/bills/new" component={NewBill} />
                    <Route path="/bills/smart" component={SmartBills} />
                    <Route path="/bills" component={Bills} />
                    <Route path="/payments" component={Payments} />
                    <Route path="/finance" component={Finance} />
                    <Route path="/moadian" component={Moadian} />
                    <Route path="/moadian/:tab" component={Moadian} />
                    <Route path="/system-settings" component={SystemSettings} />
                    <Route path="/settings" component={Settings} />

                    <Route>
                      <NotFound />
                    </Route>
                  </Switch>
                  </Suspense>
                </Layout>
              </PrivateRoute>
            </Route>
          </Switch>
        </Router>
      </AuthGuard>
    </AuthInitializer>
  );
}
