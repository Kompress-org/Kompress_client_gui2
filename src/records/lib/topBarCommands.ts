import type { RecordCommand } from "@/records/components/RecordCommandBar";

/** The record commands listed in Actions. It has its own entries for the views and the panel,
 * and its Documents entry already does what Print does. */
export function topBarCommands(commands: RecordCommand[], { editing, dirty }: { editing: boolean; dirty: boolean }) {
  return commands.filter(({ id }) => {
    switch (id) {
      case "view": case "panel": case "print": return false;
      case "edit": return !editing;
      case "done": return editing;
      case "save": case "saveNext": case "discard": case "discardPrevious": return editing || dirty;
      default: return true;
    }
  });
}
