import assert from "node:assert/strict";
import test from "node:test";
import type { AuthenticationMethod, AuthenticationPolicy } from "./api";
import { combinePolicies, invalidPolicy, samePolicy, satisfiablePolicy } from "./policy.ts";

const policy = (...groups: AuthenticationMethod[][]): AuthenticationPolicy => ({ groups: groups.map(methods => ({ methods })) });

test("personal rules accept inheritance, no requirements, and valid alternatives", () => {
  for (const value of [null, policy(), policy([1]), policy([1, 3], [2])]) {
    assert.equal(invalidPolicy(value, [1, 2]), false);
  }
  for (const value of [policy([]), policy([1], [1]), policy([1, 3], [3, 1]), policy([1, 1]), policy([3])]) {
    assert.equal(invalidPolicy(value, [1, 2]), true);
  }
  assert.equal(invalidPolicy(policy([3])), false);
  assert.equal(invalidPolicy(policy(...Array.from({ length: 33 }, () => [1] as AuthenticationMethod[]))), true);
});

test("no server requirements preserve personal requirements and detect missing methods", () => {
  const personal = policy([1, 3]);
  const combined = combinePolicies(policy(), personal);
  assert.deepEqual(combined, personal);
  assert.equal(satisfiablePolicy(combined, [1]), false);
  assert.equal(satisfiablePolicy(combined, [1, 3]), true);
  assert.deepEqual(combinePolicies(personal, null), personal);
  assert.deepEqual(combinePolicies(personal, policy()), personal);
  assert.equal(satisfiablePolicy(combinePolicies(policy(), policy()), []), true);
});

test("combining rules preserves both policies for every available method set", () => {
  const policies = [policy(), policy([1]), policy([3]), policy([1], [2]), policy([1, 3], [2, 3])];
  for (const minimum of policies) {
    for (const personal of policies) {
      const combined = combinePolicies(minimum, personal);
      for (let mask = 0; mask < 8; mask++) {
        const available = ([1, 2, 3] as AuthenticationMethod[]).filter((_, index) => mask & (1 << index));
        assert.equal(satisfiablePolicy(combined, available), satisfiablePolicy(minimum, available) && satisfiablePolicy(personal, available));
      }
    }
  }
});

test("combined groups have the API shape and omit redundant alternatives", () => {
  assert.deepEqual(combinePolicies(policy([1], [2]), policy([3])), policy([1, 3], [2, 3]));
  assert.deepEqual(combinePolicies(policy([1], [2]), policy([1], [2])), policy([1], [2]));
  assert.equal(samePolicy(policy([1, 3], [2]), policy([2], [3, 1])), true);
  assert.equal(samePolicy(null, policy()), false);
});
