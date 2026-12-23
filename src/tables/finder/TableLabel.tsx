/** The readable name of a table, followed by its real name where the two differ. */
export function TableLabel({ name, label }: { name: string; label: string }) {
  return <>
    {label}
    {label !== name && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{name}</span>}
  </>;
}
