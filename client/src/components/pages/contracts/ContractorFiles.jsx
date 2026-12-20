import { Link } from 'wouter';
import { useStore } from '@/store/store';
import OwnerPicker from './OwnerPicker';

function ownerLink(user, filters) {
  const numbers = [user.contractNumber, ...(user.contracts ?? []).map(c => c.contractNumber)].filter(Boolean);
  return <Link key={user._id} href={`/contracts/files/${user._id}`}
    state={{ contractorFilters: filters }}
    onClick={() => history.replaceState({ ...history.state, contractorFilters: filters }, '')}
    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 hover:border-primary focus-visible:ring-2">
    <div className="min-w-0 space-y-1">
      <strong>{user.name}</strong>
      <p className="text-sm text-muted-foreground">
        <bdi>{user.phoneNumber}</bdi>
        {user.nationalId && <> · کد یا شناسه ملی <bdi>{user.nationalId}</bdi></>}
      </p>
      <p className="text-sm">{numbers.length ? 'شماره قرارداد ' + numbers.join('، ') : 'بدون قرارداد'}</p>
    </div>
    <span className="text-sm font-medium text-primary">مشاهده پرونده ←</span>
  </Link>;
}

export default function ContractorFiles() {
  const allowed = useStore(s => s.user?.permissions?.includes('users.read'));
  if (!allowed) return <p role="alert">اجازه مشاهده پرونده‌ها را ندارید.</p>;
  return <section dir="rtl" className="min-w-0 space-y-4">
    <h1 className="text-xl font-bold">پرونده طرف‌های قرارداد</h1>
    <OwnerPicker renderOwner={ownerLink} initialFilters={history.state?.contractorFilters} />
  </section>;
}
