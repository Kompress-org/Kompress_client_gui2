export async function clickButtonWithText(label: string) {
  await browser.execute((expected) => {
    const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button"))
      .find((candidate) => candidate.textContent?.trim() === expected);
    button?.click();
  }, label);
}
