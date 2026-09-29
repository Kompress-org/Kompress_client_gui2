import { useWorkspace } from "@/stores/app";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
export function useSalesAvailability() {
  const profile = useWorkspace(s => s.selectedProfile);
  const { configuration } = useModuleConfiguration(moduleScope(profile));
  return !!profile && !!configuration?.effective_modules.includes("sales");
}
