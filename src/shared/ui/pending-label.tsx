type PendingLabelProps = {
  pending: boolean;
  label: string;
  pendingLabel: string;
};

export function PendingLabel({ pending, label, pendingLabel }: PendingLabelProps) {
  return (
    <span className="inline-grid place-items-center">
      <span className="invisible col-start-1 row-start-1" aria-hidden>{pending ? label : pendingLabel}</span>
      <span className="col-start-1 row-start-1">{pending ? pendingLabel : label}</span>
    </span>
  );
}
