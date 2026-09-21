describe("authentication shell", () => {
  it("renders the login form", async () => {
    await browser.waitUntil(async () => (await browser.getUrl()).includes("#/login"));
    await expect($("#login-identifier")).toBeDisplayed();
    await expect($("#login-password")).toBeDisplayed();
    await expect($("form button[type='submit']")).toBeDisplayed();
  });

  it("rejects an empty identifier without sending credentials", async () => {
    await $("form button[type='submit']").click();
    await expect($('[role="alert"]')).toBeDisplayed();
    expect(await browser.getUrl()).toContain("#/login");
  });
});
