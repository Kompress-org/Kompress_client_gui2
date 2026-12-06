import type { AuthenticationGroup, AuthenticationMethod, AuthenticationPolicy } from "./api";

export function samePolicy(left: AuthenticationPolicy | null, right: AuthenticationPolicy | null): boolean {
  const key = (policy: AuthenticationPolicy | null) => JSON.stringify(policy?.groups.map(group => [...group.methods].sort().join(",")).sort() ?? null);
  return key(left) === key(right);
}

export function invalidPolicy(policy: AuthenticationPolicy | null, requiredMethods: readonly AuthenticationMethod[] = []): boolean {
  if (!policy) return false;
  const keys = policy.groups.map(group => [...group.methods].sort().join(","));
  return policy.groups.length > 32 || new Set(keys).size !== keys.length
    || policy.groups.some(group => group.methods.length === 0
      || new Set(group.methods).size !== group.methods.length
      || (requiredMethods.length > 0 && !group.methods.some(method => requiredMethods.includes(method))));
}

export function combinePolicies(minimum: AuthenticationPolicy, personal: AuthenticationPolicy | null): AuthenticationPolicy {
  if (!personal || personal.groups.length === 0) return minimum;
  if (minimum.groups.length === 0) return personal;
  const groups: AuthenticationGroup[] = [];
  for (const serverGroup of minimum.groups) {
    for (const personalGroup of personal.groups) {
      const combined = { methods: [...new Set([...serverGroup.methods, ...personalGroup.methods])] };
      if (!groups.some(group => samePolicy({ groups: [group] }, { groups: [combined] }))) groups.push(combined);
    }
  }
  return { groups: groups.filter(group => !groups.some(other => other !== group && other.methods.every(method => group.methods.includes(method)))) };
}

export function satisfiablePolicy(policy: AuthenticationPolicy | null, availableMethods: AuthenticationMethod[]): boolean {
  return !policy || policy.groups.length === 0 || policy.groups.some(group => group.methods.every(method => availableMethods.includes(method)));
}
