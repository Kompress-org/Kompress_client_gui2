async function refreshAndSelectKey(id: string, fingerprint: string) {
  const refresh = $(`#${id}`).$("button=Refresh");
  await refresh.waitForEnabled({ timeout: 10000 });
  await refresh.click();
  const keys = $(`#${id}-key`);
  await keys.waitForEnabled({ timeout: 10000 });
  if (await keys.getAttribute("title") !== fingerprint) {
    await keys.click();
    await $(`[role="option"]*=${fingerprint}`).click();
  }
  await expect(keys).toHaveAttribute("title", fingerprint);
}

describe("SSH agent sign-in", () => {
  it("registers a test account and key, then signs in with the key", async () => {
    const { KOMPRESS_E2E_SSH_RUN, KOMPRESS_E2E_SSH_USERNAME, KOMPRESS_E2E_SSH_EMAIL,
      KOMPRESS_E2E_SSH_PASSWORD, KOMPRESS_E2E_SSH_FINGERPRINT } = globalThis.process.env;
    if (KOMPRESS_E2E_SSH_RUN !== "yes" || !KOMPRESS_E2E_SSH_USERNAME || !KOMPRESS_E2E_SSH_EMAIL
      || !KOMPRESS_E2E_SSH_PASSWORD || !KOMPRESS_E2E_SSH_FINGERPRINT) {
      throw new Error("Run e2e/run-ssh-auth.sh with the backend endpoint");
    }

    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await browser.url("#/register");
    await $("#register-username").waitForDisplayed({ timeout: 15000 });
    await $("#register-username").setValue(KOMPRESS_E2E_SSH_USERNAME);
    await $("#register-email").setValue(KOMPRESS_E2E_SSH_EMAIL);
    await $("#register-password").setValue(KOMPRESS_E2E_SSH_PASSWORD);
    await $("#register-confirmation").setValue(KOMPRESS_E2E_SSH_PASSWORD);
    await $("form button[type='submit']").click();
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/home"),
      { timeout: 20000, timeoutMsg: "account registration did not reach home" });

    await browser.url("#/settings?tab=security&section=ssh");
    await $("#ssh-current-password").waitForDisplayed({ timeout: 15000 });
    await $("#ssh-current-password").setValue(KOMPRESS_E2E_SSH_PASSWORD);
    await refreshAndSelectKey("ssh-register", KOMPRESS_E2E_SSH_FINGERPRINT);
    await $("#ssh-key-label").setValue("Disposable SSH test key");
    await $("button=Register key for my account").click();
    await browser.waitUntil(async () => (await $("body").getText()).includes("SSH key registered."),
      { timeout: 15000, timeoutMsg: "SSH key registration did not succeed" });

    await browser.url("#/settings?tab=account");
    await $("button=Sign out").click();
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await $("#login-identifier").setValue(KOMPRESS_E2E_SSH_USERNAME);
    await $('[role="tab"]=SSH key').click();
    await refreshAndSelectKey("ssh-login", KOMPRESS_E2E_SSH_FINGERPRINT);
    await $("button=Sign in with selected key").click();
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/home"),
      { timeout: 20000, timeoutMsg: "SSH sign-in did not reach home" });
  });
});
