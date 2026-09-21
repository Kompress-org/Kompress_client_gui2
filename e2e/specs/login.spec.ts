import { clickButtonWithText } from "../support/buttons.ts";

describe("authentication shell", () => {
  it("renders the login form", async () => {
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
    await expect($("#login-password")).toBeDisplayed();
    await expect($("form button[type='submit']")).toBeDisplayed();
  });

  it("rejects an empty identifier without sending credentials", async () => {
    await $("form button[type='submit']").click();
    await expect($('[role="alert"]')).toBeDisplayed();
    expect(await browser.getUrl()).toContain("#/login");
  });

  it("opens registration and validates its required fields", async () => {
    await clickButtonWithText("Create account");
    await $("#register-username").waitForDisplayed({ timeout: 15000 });
    await $("form button[type='submit']").click();
    await expect($('[role="alert"]')).toBeDisplayed();
    await clickButtonWithText("Back to sign in");
    await $("#login-identifier").waitForDisplayed({ timeout: 15000 });
  });
});
