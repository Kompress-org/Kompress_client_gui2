import { PolicyScope } from "./api";
import { SecurityPolicyPanel } from "./SecurityPolicyPanel";

export default function SignInRequirementsSection() {
  return <SecurityPolicyPanel scope={PolicyScope.Server} />;
}
