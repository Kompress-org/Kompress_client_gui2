type Invoke = (command: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown>;
type ConnectionResult = "ready" | "offline" | "pending" | "session-error" | "identity-changed" | "identity-changed-again" | "settings-error";
type LoginTestWindow = Window & {
  __TAURI_INTERNALS__: { invoke: Invoke };
  loginConnectionTest: {
    originalInvoke: Invoke;
    result: ConnectionResult;
    connectionCalls: number;
    loginCalls: number;
    selectCalls: number;
    listCalls: number;
    repairCalls: number;
    savedConnections: Record<string, unknown>[];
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
    state.selectCalls = 0;
  }, result);
}

describe("login connection recovery", () => {
  before(async () => {
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await $(refreshSelector).waitForEnabled({ timeout: 45000 });
    await browser.execute(() => {
      const target = window as LoginTestWindow;
      const originalInvoke = target.__TAURI_INTERNALS__.invoke;
      const state: LoginTestWindow["loginConnectionTest"] = {
        originalInvoke, result: "ready", connectionCalls: 0, loginCalls: 0, selectCalls: 0, listCalls: 0, repairCalls: 0,
        savedConnections: [{ id: "test-server", name: "Test server", endpoint: "https://test-server.example:50051",
          server_id: null, last_connected_at: null, remembered_username: null, managed: false }],
      };
      target.loginConnectionTest = state;
      target.__TAURI_INTERNALS__.invoke = async (command, args, options) => {
        if (command === "connect_saved") {
          state.connectionCalls++;
          if (state.result === "settings-error") throw "Invalid connection settings";
          const connection = state.savedConnections[0];
          const ready = { state: "sign_in", connection, session_error: null };
          if (state.result === "identity-changed") return { state: "identity_changed", connection, expected: "old-server", actual: "new-server", endpoint: connection.endpoint };
          if (state.result === "identity-changed-again") return { state: "identity_changed", connection, expected: "old-server", actual: "newer-server", endpoint: connection.endpoint };
          if (state.result === "offline") return { state: "unavailable", connection, message: "Test server unavailable" };
          if (state.result === "pending") return new Promise((resolve) => { state.release = () => resolve(ready); });
          if (state.result === "session-error") return { ...ready, session_error: "Your saved session could not be restored. Sign in again." };
          return ready;
        }
        if (command === "connections") {
          state.listCalls++;
          if (state.result === "settings-error") throw "Invalid connection settings: invalid type: integer `1791407396`, expected a string";
          return { version: 1, connections: state.savedConnections, default_connection: null, startup: "default_connection" };
        }
        if (command === "repair_connection_history") {
          state.repairCalls++;
          state.result = "ready";
          return;
        }
        if (command === "active_connection") return state.savedConnections[0] ?? null;
        if (command === "detect_local_connection") {
          if (state.result === "settings-error") throw "Invalid connection settings";
          if (state.result === "offline") throw "No local server found";
          const saved = state.savedConnections.find(connection => connection.id === "detected-local");
          if (saved) return saved;
          const local = { id: "detected-local", name: "Local server", endpoint: "http://127.0.0.1:50051",
            server_id: "local-identity", last_connected_at: null, remembered_username: null, managed: false };
          state.savedConnections.push(local);
          return local;
        }
        if (command === "export_connections") return JSON.stringify({ connections: state.savedConnections });
        if (command === "import_connections") {
          const imported = JSON.parse(args?.document as string) as { connections: Record<string, unknown>[] };
          state.savedConnections.push(...imported.connections);
          return;
        }
        if (command === "save_connection") {
          const connection = args?.connection as Record<string, unknown>;
          state.savedConnections = [...state.savedConnections.filter(saved => saved.id !== connection.id), connection];
          return;
        }
        if (command === "get_current_import_progress") return null;
        if (command === "trust_server_identity") { state.result = "ready"; return; }
        if (command === "test_saved_connection") {
          if (state.result === "offline") throw "Test server unavailable";
          return;
        }
        if (command === "select_connection") { state.selectCalls++; throw "Switch rejected by test"; }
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
    await expect($("#login-connection-status")).toHaveText("Server ready");
    await $(refreshSelector).waitForEnabled();
  });

  afterEach(async () => {
    await browser.execute(() => {
      (window as LoginTestWindow).loginConnectionTest.release?.();
      window.location.hash = "#/login";
    });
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
    await expect($("#login-connection-status")).toHaveText("Server ready");
    await expect($(signInSelector)).toBeEnabled();
    await expect($("#login-identifier")).toHaveValue("test-user");
    await expect($("#login-password")).toHaveValue("test-password");
  });

  it("shows the selected server without a competing address editor", async () => {
    await expect($("#login-connection-heading")).toHaveText("Test server");
    await expect($("#login-endpoint")).toHaveText("https://test-server.example:50051");
    expect((await $$("input#login-endpoint")).length).toBe(0);
    await expect($("button=Change server")).toBeEnabled();
  });

  it("warns about a changed server identity on retry without leaving sign-in", async () => {
    await $("#login-identifier").setValue("test-user");
    await setConnectionResult("identity-changed");
    await $(refreshSelector).click();
    const dialog = $('[role="dialog"]');
    await expect(dialog).toBeDisplayed();
    await expect(dialog).toHaveText(expect.stringContaining("https://test-server.example:50051"));
    await expect($("button=Trust server and reconnect")).toBeDisplayed();
    expect(await browser.getUrl()).toContain("#/login");
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
    await dialog.$("button=Cancel").click();
    await expect($("#login-identifier")).toHaveValue("test-user");
    await expect($(refreshSelector)).toBeDisplayed();
    await setConnectionResult("identity-changed-again");
    await $(refreshSelector).waitForEnabled();
    await $(refreshSelector).click();
    await expect(dialog).toBeDisplayed();
    await dialog.$("summary").click();
    await expect(dialog).toHaveText(expect.stringContaining("Current server ID: newer-server"));
    await $("button=Trust server and reconnect").click();
    await expect(dialog).not.toBeDisplayed();
    await expect($("#login-connection-status")).toHaveText("Server ready");
    expect(await browser.getUrl()).toContain("#/login");
  });

  it("can retry from identity review when the original server returns", async () => {
    await setConnectionResult("identity-changed");
    await $(refreshSelector).click();
    const dialog = $('[role="dialog"]');
    await expect(dialog).toBeDisplayed();
    await dialog.$("button=Cancel").click();
    await setConnectionResult("ready");
    await $(refreshSelector).waitForEnabled();
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Server ready");
    await expect($("button=I reset or replaced this server")).not.toBeDisplayed();
    expect(await browser.getUrl()).toContain("#/login");
  });

  it("keeps saved-session failures separate from connection failures", async () => {
    await setConnectionResult("session-error");
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Server ready");
    await expect($("#login-form [role='alert']")).toHaveText(expect.stringContaining("saved session could not be restored"));
    await expect($(signInSelector)).toBeEnabled();
  });

  it("allows one connection request at a time, including repeated form submission", async () => {
    await setConnectionResult("pending");
    await $(refreshSelector).click();
    await expect($("#login-connection-status")).toHaveText("Checking server…");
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
    await expect($("#login-connection-status")).toHaveText("Server ready");
  });

  it("keeps the saved server selected when opening it fails", async () => {
    await $("button=Change server").click();
    await $("button=Open").waitForDisplayed();
    await expect($("span=Current")).toBeDisplayed();
    await setConnectionResult("offline");
    await $("button=Open").click();
    await expect($("[role='alert']")).toHaveText("Test server unavailable");
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
    expect(await browser.getUrl()).toContain("#/connections");
  });

  it("keeps the add-server draft until discarding is confirmed", async () => {
    await $("button=Change server").click();
    await $("button=Add server").click();
    await $("#connection-endpoint").setValue("https://draft.example:50051");
    await $('[role="dialog"]').$("button=Cancel").click();
    const confirmation = $('//div[@role="dialog"][.//button[normalize-space()="Discard"]]');
    await expect(confirmation).toBeDisplayed();
    await confirmation.$("button=Cancel").click();
    await expect($("#connection-endpoint")).toHaveValue("https://draft.example:50051");
    await browser.keys("Escape");
    await expect(confirmation).toBeDisplayed();
    await confirmation.$("button=Discard").click();
    await expect($("#connection-endpoint")).not.toBeDisplayed();
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.savedConnections.some(server => server.endpoint === "https://draft.example:50051"))).toBe(false);
  });

  it("saves an offline server without requiring a successful connection", async () => {
    await $("button=Change server").click();
    await $("button=Add server").click();
    await expect($('[role="dialog"]')).toBeDisplayed();
    await expect($("button=Save and open")).toBeDisabled();
    await $("#connection-endpoint").setValue("https://offline.example:50051");
    await $("#connection-name").setValue("Offline office");
    await setConnectionResult("offline");
    await $("button=Save for later").click();
    await expect($('[role="dialog"]')).not.toBeDisplayed();
    await expect($("[role='status']")).toHaveText("Server saved.");
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.savedConnections.some(server => server.name === "Offline office"))).toBe(true);
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
  });

  it("detects a local server alongside saved servers without switching or duplicating it", async () => {
    await $("button=Change server").click();
    await setConnectionResult("offline");
    await $("button=Detect local server").click();
    await expect($("[role='alert']")).toHaveText("No local server found");
    await setConnectionResult("ready");
    await $("button=Detect local server").click();
    await expect($("[role='status']")).toHaveText("Found Local server. Choose Open to connect.");
    await expect($('[aria-label="Saved servers"]')).toHaveText(expect.stringContaining("http://127.0.0.1:50051"));
    await $("button=Detect local server").click();
    await expect($("button=Detect local server")).toBeEnabled();
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.savedConnections.filter(server => server.id === "detected-local").length)).toBe(1);
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
    expect(await browser.getUrl()).toContain("#/connections");
  });

  it("opens import and export only from the page menu", async () => {
    await $("button=Change server").click();
    await expect($("#connection-settings-json")).not.toBeDisplayed();
    await $('[aria-label="Connection settings"]').click();
    await $('[role="menuitem"]=Export servers').click();
    await expect($('[role="dialog"]')).toBeDisplayed();
    await expect($("#connection-settings-json")).toHaveValue(expect.stringContaining("test-server"));
    await expect($("#connection-settings-json")).toHaveAttribute("readonly");
    await $('[role="dialog"]').$("button=Close").click();
    await $('[aria-label="Connection settings"]').click();
    await $('[role="menuitem"]=Import servers').click();
    await $("#connection-settings-json").setValue(JSON.stringify({ connections: [{ id: "imported", name: "Imported office", endpoint: "https://imported.example" }] }));
    await $('[role="dialog"]').$("button=Import").click();
    await expect($('[role="dialog"]')).not.toBeDisplayed();
    await expect($('[aria-label="Saved servers"]')).toHaveText(expect.stringContaining("Imported office"));
    expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
  });

  it("repairs invalid history without losing saved servers and keeps retry and detection available", async () => {
    const saved = await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.savedConnections);
    try {
      await setConnectionResult("settings-error");
      await $("button=Change server").click();
      await expect($("[role='alert']")).toHaveText(expect.stringContaining("Invalid connection settings"));
      await expect($("p=Loading saved servers…")).not.toBeDisplayed();
      await expect($("button=Detect local server")).toBeEnabled();
      const refresh = $("section").$("button=Refresh");
      await expect(refresh).toBeEnabled();
      const calls = await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.listCalls);
      await refresh.click();
      await browser.waitUntil(async () => (await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.listCalls)) > calls);
      await $("button=Repair connection history").click();
      const dialog = $('[role="dialog"]');
      await expect(dialog).toHaveText(expect.stringContaining("saved sign-ins will be kept"));
      await dialog.$("button=Cancel").click();
      expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.repairCalls)).toBe(0);
      await $("button=Repair connection history").click();
      await dialog.$("button=Repair connection history").click();
      await expect(dialog).not.toBeDisplayed();
      await expect($('[aria-label="Saved servers"]')).toHaveText(expect.stringContaining("https://test-server.example:50051"));
      expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.savedConnections)).toEqual(saved);
      expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.repairCalls)).toBe(1);
      await $("button=Detect local server").click();
      await expect($('[aria-label="Saved servers"]')).toHaveText(expect.stringContaining("http://127.0.0.1:50051"));
      await expect($("button=Open")).toBeEnabled();
      expect(await browser.execute(() => (window as LoginTestWindow).loginConnectionTest.selectCalls)).toBe(0);
    } finally {
      await browser.execute((connections) => {
        const state = (window as LoginTestWindow).loginConnectionTest;
        state.savedConnections = connections;
        state.result = "ready";
      }, saved);
    }
  });

});
