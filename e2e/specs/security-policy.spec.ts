type SecurityInvoke = (command: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown>;
type SecurityTestState = {
  originalInvoke: SecurityInvoke;
  signedIn: boolean;
  role: string;
  required: boolean;
  cachedRequired: boolean;
  enabled: boolean;
  healthRequired: boolean | null;
  lastPolicy: Record<string, unknown> | null;
  profileRequests: number;
};
type SecurityTestWindow = Window & {
  __TAURI_INTERNALS__: { invoke: SecurityInvoke };
  securityTest: SecurityTestState;
};

async function signIn() {
  await $("#login-identifier").setValue("security-test");
  await $("#login-password").setValue("test-password");
  await $('#login-form button[type="submit"]').waitForEnabled();
  await $('#login-form button[type="submit"]').click();
}

async function goTo(path: string) {
  await browser.execute(next => { window.location.hash = `#${next}`; }, path);
}

describe("security policy and account lifecycle", () => {
  before(async () => {
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await browser.execute(() => {
      const target = window as SecurityTestWindow;
      const originalInvoke = target.__TAURI_INTERNALS__.invoke;
      const state: SecurityTestState = { originalInvoke, signedIn: false, role: "superadmin", required: false,
        cachedRequired: false, enabled: false, healthRequired: null, lastPolicy: null, profileRequests: 0 };
      target.securityTest = state;
      const session = () => ({ user_id: "00000000-0000-4000-8000-000000000001", server_id: "00000000-0000-4000-8000-000000000002",
        username: "security-test", role: state.role, permissions_len: 0, timezone: "UTC", phone_country: "SK", requires_security_setup: state.cachedRequired });
      const policy = () => {
        const limits = { allow_persistent_sign_in: true, idle_timeout_seconds: null, reauthenticate_after_seconds: null, refresh_unused_seconds: 2592000 };
        const rule = { groups: state.required ? [{ methods: [1, 3] }, { methods: [2, 3] }] : [{ methods: [1] }, { methods: [2] }] };
        return { ...limits, server_limits: limits, can_edit: state.signedIn && state.role === "superadmin",
          login_policy: null, sensitive_policy: null, minimum_login_policy: rule, minimum_sensitive_policy: rule,
          effective_login_policy: rule, effective_sensitive_policy: rule, available_methods: state.enabled ? [1, 3] : [1],
          verified_methods: [1], login_satisfied: !state.required || state.enabled, sensitive_satisfied: !state.required || state.enabled };
      };
      target.__TAURI_INTERNALS__.invoke = async (command, args, options) => {
        if (command === "connect_saved") return { state: "sign_in", session_error: null, connection: {
          id: "security-server", name: "Security test", endpoint: "https://security.example",
          server_id: null, last_connected_at: null, remembered_username: null, managed: false,
        } };
        if (command === "test_saved_connection") return;
        if (command === "device_sessions") return [];
        if (command === "connections") return { connections: [], default_connection: null, startup: "ask" };
        if (command === "login" || command === "register") {
          state.signedIn = true;
          state.cachedRequired = state.required && !state.enabled;
          return command === "login" ? { kind: "authenticated", session: session() } : session();
        }
        if (command === "restore_session") {
          if (args?.refresh) state.cachedRequired = state.required && !state.enabled;
          return state.signedIn ? session() : null;
        }
        if (command === "connection_failure") return state.signedIn
          ? { state: "active", failure: null, requires_security_setup: state.healthRequired ?? state.cachedRequired }
          : { state: "signed_out" };
        if (command === "change_password" || command === "verify_sensitive_action" || command === "ssh_verify") return;
        if (command === "logout") { state.signedIn = false; return; }
        if (command === "connection_activity") return;
        if (command === "get_authorization") return { role: state.role, permissions: [] };
        if (command === "security_settings") return policy();
        if (command === "save_security_settings") {
          state.lastPolicy = args?.request as Record<string, unknown>;
          return { ...policy(), ...(state.lastPolicy.policy as Record<string, unknown>) };
        }
        if (command === "totp_status") return { enabled: state.enabled, recovery_codes_remaining: 10,
          setup_available: true, can_replace_codes_from_recovery_session: false };
        if (command === "totp_begin") return { secret: "TESTSETUPKEY", otpauth_uri: "", qr_png_base64: "", expires_in_seconds: 600 };
        if (command === "totp_confirm") {
          state.enabled = true;
          state.cachedRequired = false;
          return { codes: ["TEST-RECOVERY-CODE"] };
        }
        if (command === "list_profiles" || command === "get_profile_tree") {
          state.profileRequests++;
          return command === "list_profiles" ? [] : { profiles: [], shared_profile_name: "" };
        }
        if (command === "active_connection") return null;
        if (command === "get_record_navigation") return { global: "id", table_override: null, effective: "id" };
        if (["get_settings", "resolve_theme", "list_themes", "get_endpoint"].includes(command)) return originalInvoke(command, args, options);
        throw `Unmocked security test command: ${command}`;
      };
    });
  });

  beforeEach(async () => {
    await browser.execute(() => {
      Object.assign((window as SecurityTestWindow).securityTest, { signedIn: false, role: "superadmin", required: false,
        cachedRequired: false, enabled: false, healthRequired: null, lastPolicy: null, profileRequests: 0 });
      window.dispatchEvent(new CustomEvent("kompress:auth-recovery", { detail: { reason: "signed-out", session: null } }));
      window.location.hash = "#/login";
    });
    await $("#login-identifier").waitForDisplayed();
    await $('#login-form button[type="submit"]').waitForEnabled({ timeout: 45000 });
    await browser.execute(() => { window.dispatchEvent(new Event("focus")); });
    await expect($("#login-server-name")).toHaveText("Security test");
  });

  after(async () => {
    await browser.execute(() => {
      const target = window as SecurityTestWindow;
      target.securityTest.signedIn = false;
      window.dispatchEvent(new CustomEvent("kompress:auth-recovery", { detail: { reason: "signed-out", session: null } }));
      target.__TAURI_INTERNALS__.invoke = target.securityTest.originalInvoke;
      window.location.hash = "#/login";
    });
  });

  it("puts sign-in requirements inside Permissions and personal security beside Account", async () => {
    await signIn();
    await browser.waitUntil(async () => (await browser.getUrl()).endsWith("#/home"));
    if (!await $('a[href="#/permissions"]').isDisplayed()) await $("button*=Management").click();
    await $('a[href="#/permissions"]').waitForDisplayed();
    await goTo("/permissions");
    await $("button=Sign-in requirements").waitForDisplayed();
    await $("button=Sign-in requirements").click();
    await $('[data-testid="server-security-policy"] [data-testid="policy-idle"]').waitForDisplayed();
    await $('[data-testid="server-security-policy"] [data-testid="policy-idle"]').setValue("15");
    await $('[data-testid="policy-save"]').click();
    await $('[data-testid="server-security-policy"] [data-testid="policy-password"]').setValue("test-password");
    await $("button=Save requirements").click();
    await expect($("[role='status']")).toHaveText("Sign-in requirements saved.");
    expect(await browser.execute(() => (window as SecurityTestWindow).securityTest.lastPolicy)).toEqual(expect.objectContaining({
      scope: 1, current_password: "test-password", policy: expect.objectContaining({ idle_timeout_seconds: 900 }),
    }));
    await goTo("/settings?tab=account");
    await $("button=Account").waitForDisplayed();
    await expect($("#totp-password")).not.toBeDisplayed();
    await $("button=Security").click();
    await expect($("#totp-password")).not.toBeDisplayed();
    await $("button=Authenticator").click();
    await $("#totp-password").waitForDisplayed();
    await $("#totp-password").setValue("draft-password");
    await $("button=Account").click();
    await goTo("/settings?tab=security&section=authenticator");
    await expect($("#totp-password")).toHaveValue("draft-password");
    await $("a=Manage signed-in devices").click();
    await expect($("#totp-password")).not.toBeDisplayed();
    await $('[role="group"][aria-label="Signed-in devices"]').$("button=Refresh").waitForDisplayed();
    await expect($('[data-testid="server-security-policy"] [data-testid="policy-idle"]')).not.toBeDisplayed();
    await expect($('[data-testid="server-security-policy"] [data-testid="policy-password"]')).not.toBeDisplayed();
  });

  it("lets an ordinary user save personal method groups", async () => {
    await browser.execute(() => { Object.assign((window as SecurityTestWindow).securityTest, { role: "accountant", enabled: true }); });
    await signIn();
    await goTo("/settings?tab=security&section=rules");
    const panel = await $('[data-testid="user-security-policy"]');
    await panel.waitForDisplayed();
    const inheritance = await panel.$$('label=Use server minimum only');
    await inheritance[0].click();
    await panel.$('button=Add personal requirement').click();
    const firstGroup = await panel.$('[data-testid="policy-group-0"]');
    await firstGroup.$('label=Password').click();
    await firstGroup.$('label=Authenticator').click();
    await panel.$('button=Add alternative').click();
    const groups = await panel.$$('[data-testid="policy-group-1"]');
    await groups[0].$('label=SSH key').click();
    await panel.$('button=Review and save').click();
    await $('[role="dialog"]').$('button=Save rules').click();
    expect(await browser.execute(() => (window as SecurityTestWindow).securityTest.lastPolicy)).toEqual(expect.objectContaining({
      scope: 0, policy: expect.objectContaining({ login_policy: { groups: [{ methods: [1, 3] }, { methods: [2] }] }, sensitive_policy: null }),
    }));
  });

  it("hides sign-in requirements for an ordinary administrator", async () => {
    await browser.execute(() => { (window as SecurityTestWindow).securityTest.role = "admin"; });
    await signIn();
    await browser.waitUntil(async () => (await browser.getUrl()).endsWith("#/home"));
    await expect($('a[href="#/policy"]')).not.toBeDisplayed();
    await goTo("/permissions?tab=sign-in");
    await expect($("button=Sign-in requirements")).not.toBeDisplayed();
    await expect($('[data-testid="server-security-policy"] [data-testid="policy-password"]')).not.toBeDisplayed();
  });

  it("releases required setup when the administrator relaxes the policy", async () => {
    await browser.execute(() => { (window as SecurityTestWindow).securityTest.required = true; });
    await signIn();
    await $("#totp-password").waitForDisplayed();
    await browser.execute(() => {
      (window as SecurityTestWindow).securityTest.required = false;
      window.dispatchEvent(new Event("focus"));
    });
    await $("#totp-password").waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => (await browser.getUrl()).endsWith("#/home"));
  });

  it("keeps new recovery codes visible through session refresh until acknowledged", async () => {
    await browser.execute(() => { (window as SecurityTestWindow).securityTest.required = true; });
    await signIn();
    await $("#totp-password").waitForDisplayed();
    await $("#totp-password").setValue("test-password");
    await $("button=Set up authenticator").click();
    await $("#totp-confirm-code").setValue("123456");
    await $("button=Confirm and enable").click();
    await expect($("pre")).toHaveText("TEST-RECOVERY-CODE");
    await browser.execute(() => window.dispatchEvent(new Event("focus")));
    await browser.waitUntil(async () => await browser.execute(() => (window as SecurityTestWindow).securityTest.profileRequests > 0));
    await expect($("pre")).toHaveText("TEST-RECOVERY-CODE");
    await $("button=I have saved these codes").click();
    await $("pre").waitForDisplayed({ reverse: true });
  });

  it("routes registration to enrollment without relying on health polling", async () => {
    await browser.execute(() => Object.assign((window as SecurityTestWindow).securityTest, { required: true, healthRequired: false }));
    await goTo("/register");
    await $("#register-username").setValue("security-test");
    await $("#register-email").setValue("security-test@example.test");
    await $("#register-password").setValue("test-password");
    await $("#register-confirmation").setValue("test-password");
    await $('form button[type="submit"]').click();
    await $("#totp-password").waitForDisplayed();
    expect(await browser.execute(() => (window as SecurityTestWindow).securityTest.profileRequests)).toBe(0);
  });

  it("stays signed in after setting a password", async () => {
    await browser.execute(() => { (window as SecurityTestWindow).securityTest.required = true; });
    await signIn();
    await $("summary=Set or change your account password").click();
    const fields = await $$("details input[type='password']");
    await fields[1].setValue("new-test-password");
    await fields[2].setValue("new-test-password");
    await $('details button[type="submit"]').click();
    await expect($("details [role='alert']")).toHaveText("Password changed");
    await expect($("#login-identifier")).not.toBeDisplayed();
    await expect($("#totp-password")).toBeDisplayed();
  });

  it("clears GUI authentication when the native session disappears", async () => {
    await signIn();
    await browser.waitUntil(async () => (await browser.getUrl()).endsWith("#/home"));
    await browser.execute(() => { (window as SecurityTestWindow).securityTest.signedIn = false; });
    await $("#login-identifier").waitForDisplayed();
  });
});

export {};
