type LoginInvoke = (command: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown>;
type LoginWindow = Window & {
  __TAURI_INTERNALS__: { invoke: LoginInvoke };
  loginStability: { original: LoginInvoke; release?: () => void };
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
      target.__TAURI_INTERNALS__.invoke = async (command, args, options) => {
        if (command === "connect_saved") {
          if (args?.intent === "startup") {
            await new Promise<void>(resolve => { target.loginStability.release = resolve; });
            delete target.loginStability.release;
          }
          return { state: "sign_in", connection, session_error: null };
        }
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
});
