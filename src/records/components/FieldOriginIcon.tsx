import {
  ArrowLeftRight,
  BookOpen,
  Copy,
  CornerDownRight,
  Link2,
  ListTree,
  Lock,
  Sigma,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { FieldOriginKind, FieldTagInfo } from "@/records/lib/fieldInfo";

const ORIGIN_ICONS: Record<Exclude<FieldOriginKind, "plain">, LucideIcon> = {
  "link-lookup": Link2,
  "link-copied": Copy,
  "linked-value": CornerDownRight,
  "script-strict": Sigma,
  "script-overridable": Sparkles,
  "child-reference": ListTree,
  ledger: BookOpen,
  fx: ArrowLeftRight,
  readonly: Lock,
};

/** Subtle icon cue for a column's value origin; full details stay in the tooltip and bottom summary bar. */
export function FieldOriginIcon({ tag }: { tag: FieldTagInfo }) {
  if (tag.kind === "plain") return null;
  const Icon = ORIGIN_ICONS[tag.kind];
  return (
    <span
      className="record-field-origin-icon"
      data-kind={tag.kind}
      data-tone={tag.tone}
      title={tag.title}
      role="img"
      aria-label={tag.label}
    >
      <Icon aria-hidden="true" />
    </span>
  );
}
