import { useStore } from '@/store/store';

export default function RolePicker({ value, onChange, editing = false, ownsContract = false }) {
  const account = useStore(state => state.user);
  const action = editing ? 'update' : 'create';
  const general = account.permissions.includes('users.' + action);
  const contractor = account.permissions.includes('contractors.' + action);
  const canCreate = account.permissions.some(p => ['users.create', 'contractors.create'].includes(p));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">نقش‌های کاربر *</legend>
      <div className="flex flex-wrap gap-3">
        {account.roleOptions.map(({ code, name, isActive }) => {
          const checked = value.includes(code);
          const allowed = general || (code === 'contractor' && contractor);
          const locked = editing && code === 'contractor' &&
            (checked ? ownsContract : !canCreate);
          if (!checked && (!allowed || !isActive)) return null;
          return (
            <label key={code} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={checked}
                disabled={!allowed || locked}
                onChange={() => onChange(checked
                  ? value.filter(item => item !== code)
                  : [...value, code])} />
              {name}{!isActive && ' (غیرفعال)'}
            </label>
          );
        })}
      </div>
      {editing && ownsContract && (
        <p className="text-xs text-muted-foreground">
          تا وقتی کاربر مالک قرارداد است، نقش طرف قرارداد قابل حذف نیست.
        </p>
      )}
    </fieldset>
  );
}
