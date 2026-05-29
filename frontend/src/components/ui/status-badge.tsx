import { cn } from '@/lib/utils';

export function StatusBadge({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const label = value === 'completed_with_finding' ? 'with finding' : value.replace(/_/g, ' ');
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center rounded-full px-2 py-1 text-center text-xs font-medium leading-tight',
        normalized.includes('pass') && 'bg-emerald-50 text-emerald-700',
        (normalized.includes('fail') || normalized.includes('critical')) && 'bg-red-50 text-red-700',
        normalized.includes('major') && 'bg-orange-50 text-orange-700',
        normalized.includes('finding') && 'bg-amber-50 text-amber-700',
        normalized.includes('minor') && 'bg-slate-100 text-slate-700',
        normalized.includes('running') && 'bg-blue-50 text-blue-700',
        !normalized.includes('pass') &&
          !normalized.includes('fail') &&
          !normalized.includes('critical') &&
          !normalized.includes('major') &&
          !normalized.includes('finding') &&
          !normalized.includes('minor') &&
          !normalized.includes('running') &&
          'bg-slate-100 text-slate-700',
      )}
    >
      {label}
    </span>
  );
}
