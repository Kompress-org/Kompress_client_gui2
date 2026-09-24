describe("SSH agent sign-in", () => {
  it("registers a test account and key, then signs in with the key", async () => {
    const { KOMP_E2E_SSH_RUN, KOMP_E2E_SSH_USERNAME, KOMP_E2E_SSH_EMAIL,
      KOMP_E2E_SSH_PASSWORD, KOMP_E2E_SSH_FINGERPRINT } = globalThis.process.env;
    if (KOMP_E2E_SSH_RUN !== "yes" || !KOMP_E2E_SSH_USERNAME || !KOMP_E2E_SSH_EMAIL
      || !KOMP_E2E_SSH_PASSWORD || !KOMP_E2E_SSH_FINGERPRINT) {
      throw new Error("Run e2e/run-ssh-auth.sh with the backend endpoint");
    }

    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await browser.url("#/register");
    await $("#register-username").waitForDisplayed({ timeout: 15000 });
    await $("#register-username").setValue(KOMP_E2E_SSH_USERNAME);
    await $("#register-email").setValue(KOMP_E2E_SSH_EMAIL);
    await $("#register-password").setValue(KOMP_E2E_SSH_PASSWORD);
    await $("#register-confirmation").setValue(KOMP_E2E_SSH_PASSWORD);
    await $("form button[type='submit']").click();
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/home"),
      { timeout: 20000, timeoutMsg: "account registration did not reach home" });

    await browser.url("#/settings?tab=security&section=ssh");
    await $("#ssh-current-password").waitForDisplayed({ timeout: 15000 });
    await $("#ssh-current-password").setValue(KOMP_E2E_SSH_PASSWORD);
    await $("button=Load agent keys").click();
    await $(`#ssh-register-key option[value="${KOMP_E2E_SSH_FINGERPRINT}"]`).waitForExist({ timeout: 10000 });
    await $("#ssh-register-key").selectByAttribute("value", KOMP_E2E_SSH_FINGERPRINT);
    await $("#ssh-key-label").setValue("Disposable SSH test key");
    await $("button=Register key for my account").click();
    await browser.waitUntil(async () => (await $("body").getText()).includes("SSH key registered."),
      { timeout: 15000, timeoutMsg: "SSH key registration did not succeed" });

    await browser.url("#/settings?tab=account");
    await $("button=Sign out").click();
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await $("#login-identifier").setValue(KOMP_E2E_SSH_USERNAME);
    await $("summary=Sign in with an SSH agent").click();
    await $("button=Load agent keys").click();
    await $(`#ssh-login-key option[value="${KOMP_E2E_SSH_FINGERPRINT}"]`).waitForExist({ timeout: 10000 });
    await $("#ssh-login-key").selectByAttribute("value", KOMP_E2E_SSH_FINGERPRINT);
    await $("button=Sign in with selected key").click();
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/home"),
      { timeout: 20000, timeoutMsg: "SSH sign-in did not reach home" });
  });
});
