import { hasE2eAuth } from "../support/environment.ts";

describe("authenticated workflow", () => {
  it("signs in and reaches home", async function () {
    if (!hasE2eAuth) this.skip();

    await browser.url("#/login");
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await $("#login-identifier").setValue(globalThis.process.env.KOMPRESS_E2E_USERNAME ?? "");
    await $("#login-password").setValue(globalThis.process.env.KOMPRESS_E2E_PASSWORD ?? "");
    await $("#login-form button[type='submit']").click();
    await browser.waitUntil(
      async () => (await browser.getUrl()).includes("#/home"),
      { timeout: 20000, timeoutMsg: "sign-in did not reach home" },
    );
  });
});
