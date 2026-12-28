import type { TableInteractionRule } from "./types.ts";

function ruleContents(rule: TableInteractionRule) {
  return [rule.name, rule.description, rule.enabled, rule.only_when_changed_columns ?? [],
    rule.condition_script, rule.title, rule.body, rule.tone, rule.focus_column || ""];
}

export function changedRules(rules: TableInteractionRule[], saved: TableInteractionRule[]) {
  return rules !== saved && JSON.stringify(rules.map(ruleContents)) !== JSON.stringify(saved.map(ruleContents));
}

export function configuredRule(rule: TableInteractionRule, blank: TableInteractionRule, saved: TableInteractionRule[]) {
  return saved.some(item => item.name === rule.name) || changedRules([rule], [blank]);
}
