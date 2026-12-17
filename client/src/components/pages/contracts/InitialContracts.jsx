import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ContractFields from './ContractFields';

export default function InitialContracts({ contracts, setContracts, onRemove }) {
  return (
    <section className="space-y-4" aria-label="قراردادهای طرف قرارداد">
      {contracts.map(({ id, data }, index) => (
        <div key={id} className="space-y-4 rounded-xl border bg-muted/20 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">قرارداد {(index + 1).toLocaleString('fa-IR')}</h3>
            {contracts.length > 1 && (
              <Button type="button" variant="ghost" size="sm"
                className="text-destructive" aria-label={'حذف قرارداد ' + (index + 1)}
                onClick={() => {
                  setContracts(rows => rows.filter(row => row.id !== id));
                  onRemove();
                }}>
                <Trash2 size={16} /> حذف
              </Button>
            )}
          </div>
          <ContractFields value={data}
            duplicate={contracts.some(row => row.id !== id &&
              Number(row.data.contractNumber) === Number(data.contractNumber))}
            onChange={update =>
              setContracts(rows => rows.map(row =>
                row.id === id ? { ...row, data: update(row.data) } : row
              ))
            }
          />
        </div>
      ))}
      <Button type="button" variant="outline" className="w-full border-dashed"
        onClick={() => {
          setContracts(rows => [...rows, { id: rows.at(-1).id + 1, data: {} }]);
        }}>
        <Plus size={16} /> افزودن قرارداد
      </Button>
    </section>
  );
}
