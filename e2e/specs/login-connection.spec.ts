type Invoke = (command: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown>;
type ConnectionResult = "ready" | "offline" | "pending" | "session-error";
type LoginTestWindow = Window & {
  __TAURI_INTERNALS__: { invoke: Invoke };
  loginConnectionTest: {
    originalInvoke: Invoke;
    result: ConnectionResult;
    connectionCalls: number;
    loginCalls: number;
    release?: () => void;
  };
};

const refreshSelector = '#login-connection-form button[type="submit"]';
const signInSelector = '#login-form button[type="submit"]';

async function setConnectionResult(result: ConnectionResult) {
  await browser.execute((nextResult) => {
    const state = (window as LoginTestWindow).loginConnectionTest;
    state.result = nextResult;
    state.connectionCalls = 0;
    state.loginCalls = 0;
  }, result);
}

describe("login connection recovery", () => {
  before(async () => {
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await $(refreshSelector).waitForEnabled({ timeout: 15000 });
    await browser.execute(() => {
      const target = window as LoginTestWindow;
      const originalInvoke = target.__TAURI_INTERNALS__.invoke;
      const state: LoginTestWindow["loginConnectionTest"] = {
        originalInvoke, result: "ready", connectionCalls: 0, loginCalls: 0,
      };
      target.loginConnectionTest = state;
      target.__TAURI_INTERNALS__.invoke = async (command, args, options) => {
        if (command === "set_endpoint") return String(args?.endpoint ?? "");
        if (command === "test_connection") {
          state.connectionCalls++;
          if (state.result === "offline") throw "Test server unavailable";
          if (state.result === "pending") return new Promise((resolve) => { state.release = () => resolve("ready"); });
          return "ready";
        }
        if (command === "restore_session") {
          if (state.result === "session-error") throw "Saved session unavailable";
          return null;
        }
        if (command === "login") {
          state.loginCalls++;
          throw "Test sign-in rejected";
        }
        return originalInvoke(command, args, options);
      };
    });
  });

  beforeEach(async () => {
    await setConnectionResult("ready");
    await $(refreshSelector).waitForEnabled();
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Connected");
    await $(refreshSelector).waitForEnabled();
  });

  afterEach(async () => {
    await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.release?.());
    await $(refreshSelector).waitForEnabled();
  });

  after(async () => {
    await browser.execute(() => {
      const target = window as LoginTestWindow;
      if (target.loginConnectionTest) target.__TAURI_INTERNALS__.invoke = target.loginConnectionTest.originalInvoke;
    });
  });

  it("preserves credentials through failure and recovery", async () => {
    expect((await $$(refreshSelector)).length).toBe(1);
    await expect($("#login-endpoint")).toBeDisplayed();
    await $("#login-identifier").setValue("test-user");
    await $("#login-password").setValue("test-password");

    await setConnectionResult("offline");
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).not.toBeDisplayed();
    await expect($("#login-endpoint")).toBeDisplayed();
    await expect($("[aria-labelledby='login-connection-heading'] [role='alert']")).toHaveText("Test server unavailable");
    expect((await $$("[aria-labelledby='login-connection-heading'] [role='alert']")).length).toBe(1);
    await expect($(signInSelector)).toBeDisabled();

    await setConnectionResult("ready");
    await $(refreshSelector).waitForEnabled();
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Connected");
    await expect($(signInSelector)).toBeEnabled();
    await expect($("#login-identifier")).toHaveValue("test-user");
    await expect($("#login-password")).toHaveValue("test-password");
  });

  it("requires a refresh before signing in to a changed server address", async () => {
    await $("#login-identifier").setValue("keep-this-user");
    await $("#login-endpoint").setValue("http://different-server.test:50051");
    await expect($("#login-connection-status")).toHaveText("Check connection");
    await expect($(signInSelector)).toBeDisabled();
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Connected");
    await expect($(signInSelector)).toBeEnabled();
    await expect($("#login-identifier")).toHaveValue("keep-this-user");
    await expect($("#login-endpoint")).toHaveValue("http://different-server.test:50051");
  });

  it("keeps saved-session failures separate from connection failures", async () => {
    await setConnectionResult("session-error");
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Connected");
    await expect($("#login-form [role='alert']")).toHaveText(expect.stringContaining("saved session could not be restored"));
    await expect($(signInSelector)).toBeEnabled();
  });

  it("allows one connection request at a time, including repeated form submission", async () => {
    await setConnectionResult("pending");
    await $("#login-endpoint").click();
    await browser.keys("Enter");
    await expect($("#login-connection-status")).toHaveText("Connecting…");
    await expect($(refreshSelector)).toBeDisabled();
    await expect($(signInSelector)).toBeDisabled();
    await browser.execute(() => {
      const form = document.getElementById("login-connection-form") as HTMLFormElement;
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.connectionCalls)).toBe(1);
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.loginCalls)).toBe(0);
    await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.release?.());
    await expect($("#login-connection-status")).toHaveText("Connected");
  });

  it("focuses an empty server field without sending a connection request", async () => {
    await $("#login-endpoint").clearValue();
    await setConnectionResult("ready");
    await $(refreshSelector).click();
    await expect($("#login-endpoint-error")).toHaveText("Enter a server address.");
    await expect($("#login-endpoint")).toBeFocused();
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.connectionCalls)).toBe(0);
  });
});
