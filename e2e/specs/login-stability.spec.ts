type LoginInvoke = (command: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown>;
type LoginWindow = Window & {
  __TAURI_INTERNALS__: { invoke: LoginInvoke };
  loginStability: { original: LoginInvoke; release?: () => void; connection?: "offline" | "pending"; listError?: boolean };
};

const submit = '#login-form button[type="submit"]';

function loginGeometry() {
  return browser.execute((submit) => {
    return ["#login-server-name", "#login-connection-status", "#login-identifier", "#login-password", "#login-remember", submit]
      .map(selector => {
        const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect();
        return { selector, x, y, width, height };
      });
  }, submit);
}

describe("login layout", () => {
  before(async () => {
    await $(submit).waitForEnabled({ timeout: 15000 });
    await browser.execute(() => {
      const target = window as LoginWindow;
      const original = target.__TAURI_INTERNALS__.invoke;
      target.loginStability = { original };
      const connection = { id: "layout", name: "Layout test", endpoint: "https://layout.example",
        server_id: null, last_connected_at: null, remembered_username: null, managed: false };
      let keyList = 0;
      target.__TAURI_INTERNALS__.invoke = async (command, args, options) => {
        if (command === "connect_saved") {
          if (target.loginStability.connection === "offline") return { state: "unavailable", connection, message: "Connection refused" };
          if (args?.intent === "startup" || target.loginStability.connection === "pending") {
            await new Promise<void>(resolve => { target.loginStability.release = resolve; });
            delete target.loginStability.release;
            delete target.loginStability.connection;
          }
          return { state: "sign_in", connection, session_error: null };
        }
        if (command === "connections") {
          if (target.loginStability.listError) throw "Invalid connection settings";
          return { version: 1, connections: [connection], default_connection: null, startup: "ask" };
        }
        if (command === "active_connection") return connection;
        if (command === "test_saved_connection") return;
        if (command === "ssh_agent_keys") return { socket: "test", keys: [{ fingerprint: "key-" + ++keyList, public_key: "" }] };
        if (command === "security_settings") return { allow_persistent_sign_in: true };
        if (command === "login") throw "Test sign-in rejected";
        return original(command, args, options);
      };
      window.dispatchEvent(new Event("focus"));
    });
    await expect($("#login-server-name")).toHaveText("Layout test");
    await $("#login-identifier").setValue("layout-user");
    await $("#login-remember").waitForDisplayed();
    if (await $("#login-remember").getAttribute("aria-checked") !== "true") await $("#login-remember").click();
    await browser.execute(() => document.fonts.ready.then(() => true));
  });

  after(async () => {
    await browser.execute(() => {
      const target = window as LoginWindow;
      if (!target.loginStability) return;
      target.loginStability.release?.();
      target.__TAURI_INTERNALS__.invoke = target.loginStability.original;
      localStorage.removeItem("security:remember:https://layout.example:layout-user");
    });
  });

  it("keeps the login controls stationary through a delayed reconnect and a retry after rejection", async () => {
    for (const retry of [false, true]) {
      await $(submit).scrollIntoView({ block: "nearest" });
      const before = await loginGeometry();
      await $(submit).click();
      await browser.waitUntil(() => browser.execute(() => !!(window as LoginWindow).loginStability.release));
      await expect($(submit)).toBeDisabled();
      await expect($("#login-remember")).toBeDisplayed();
      expect(await loginGeometry()).toEqual(before);
      await browser.execute(() => (window as LoginWindow).loginStability.release!());
      await $(submit).waitForEnabled();
      await expect($('#login-form [role="alert"]')).toBeDisplayed();
      if (retry) expect(await loginGeometry()).toEqual(before);
    }
  });

  it("refreshes a failed connection in place without clearing credentials", async () => {
    await $("#login-password").setValue("layout-password");
    await browser.execute(() => {
      (window as LoginWindow).loginStability.connection = "offline";
      window.dispatchEvent(new Event("focus"));
    });
    const refresh = $('section[aria-labelledby="login-server-name"]').$("button=Refresh");
    await refresh.waitForEnabled();
    await expect(refresh.$("svg.refresh-icon-spin")).toExist();
    await expect($(submit)).toBeDisabled();
    await browser.execute(() => { (window as LoginWindow).loginStability.connection = "pending"; });
    await refresh.click();
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    await expect(refresh).toBeDisabled();
    await browser.execute(() => (window as LoginWindow).loginStability.release!());
    await $(submit).waitForEnabled();
    await expect(refresh).not.toBeDisplayed();
    await expect($("#login-identifier")).toHaveValue("layout-user");
    await expect($("#login-password")).toHaveValue("layout-password");
  });

  it("refreshes SSH keys without submitting the login form", async () => {
    await $('[role="tab"]=SSH key').click();
    await expect($("#ssh-login-key")).toHaveAttribute("title", "key-1");
    const refresh = $("#ssh-login").$("button=Refresh");
    await expect(refresh.$("svg.refresh-icon-spin")).toExist();
    await refresh.click();
    await expect($("#ssh-login-key")).toHaveAttribute("title", "key-2");
    await expect($(submit)).toBeEnabled();
    await $('[role="tab"]=Password').click();
  });

  it("refreshes the saved server list after a load error", async () => {
    await browser.execute(() => { (window as LoginWindow).loginStability.listError = true; });
    await $("button=Switch server").click();
    const refresh = $("section").$("button=Refresh");
    await expect(refresh.$("svg.refresh-icon-spin")).toExist();
    await expect(refresh).toHaveAttribute("aria-busy", "false");
    await browser.execute(() => { (window as LoginWindow).loginStability.listError = false; });
    await refresh.click();
    await expect($('[aria-label="Saved servers"]')).toHaveText(expect.stringContaining("Layout test"));
  });
});
