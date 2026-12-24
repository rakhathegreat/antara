import { expect, test } from "playwright/test";
import type { Page } from "playwright/test";

const ACCOUNTS_KEY = "antara.accounts";
const SETTINGS_KEY = "antara.settings";

async function seedStorage(
  page: Page,
  accounts: unknown[],
  settings: Record<string, unknown> = {},
) {
  await page.addInitScript(
    ({ accountsKey, settingsKey, accountsValue, settingsValue }) => {
      localStorage.setItem(accountsKey, accountsValue);
      localStorage.setItem(settingsKey, settingsValue);
    },
    {
      accountsKey: ACCOUNTS_KEY,
      settingsKey: SETTINGS_KEY,
      accountsValue: JSON.stringify(accounts),
      settingsValue: JSON.stringify(settings),
    },
  );
}

test("onboarding validates and creates the first account", async ({ page }) => {
  await seedStorage(page, []);
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Your messages, calm at home." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Set up your first account" }).click();
  await expect(
    page.getByRole("heading", { name: "Start with one account." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toContainText("Account name can't be empty.");

  await page.getByLabel("Account name").fill("Personal QA");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("status")).toContainText("Account added");
  await expect(
    page.getByRole("region", { name: "WhatsApp Web — Personal QA" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Personal QA · Active/ }),
  ).toBeVisible();

  const stored = await page.evaluate((key) => localStorage.getItem(key), ACCOUNTS_KEY);
  expect(JSON.parse(stored ?? "[]")).toMatchObject([{ name: "Personal QA" }]);
});

test("overview, settings, and keyboard shortcuts work in the shell", async ({
  page,
}) => {
  await seedStorage(page, []);
  await page.goto("/");
  await page.getByRole("button", { name: "Just look around" }).click();

  await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "No accounts yet" })).toBeVisible();

  await page.getByRole("button", { name: "Add account" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add account" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Account name").fill("Work QA");
  await dialog.getByRole("button", { name: "Create account" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { name: "Work QA" })).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();

  await page.getByRole("radio", { name: "Dark" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Privacy & network" }).click();
  await expect(page.getByRole("heading", { name: "Privacy & network" })).toBeVisible();
  await page.getByRole("switch", { name: "Use global proxy" }).click();
  await expect(page.getByRole("switch", { name: "Use global proxy" })).toBeChecked();

  // Ctrl+B only hides the rail in the workspace view.
  await page.getByRole("button", { name: /Work QA · Active/ }).click();
  await page.keyboard.press("Control+b");
  await expect(
    page.getByRole("button", { name: "Show sidebar rail (Ctrl+B)" }),
  ).toBeVisible();
  await page.keyboard.press("Control+b");
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();

  await page.keyboard.press("Control+,");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();

  const settings = await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY);
  expect(JSON.parse(settings ?? "{}")).toMatchObject({
    "appearance.theme": "dark",
    "privacy.proxyEnabled": true,
  });
});

test("browser preview seeds demo accounts and enforces account delete confirmation", async ({
  page,
}) => {
  await page.addInitScript(
    ({ accountsKey, settingsKey }) => {
      localStorage.removeItem(accountsKey);
      localStorage.removeItem(settingsKey);
    },
    { accountsKey: ACCOUNTS_KEY, settingsKey: SETTINGS_KEY },
  );
  await page.goto("/");

  await expect(page.getByRole("button", { name: /Personal · Active · 3 unread/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Work · Active · 1 unread/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Garden Club · Do Not Disturb/ })).toBeVisible();

  await page.getByRole("button", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { name: "Personal", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Work", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Delete Personal" }).click();
  const deleteDialog = page.getByRole("dialog", { name: "Delete Personal account?" });
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(deleteDialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Personal", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Reset local data for Personal" }).click();
  const resetDialog = page.getByRole("dialog", { name: "Reset Personal local data?" });
  await expect(resetDialog).toBeVisible();
  await resetDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(resetDialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Personal", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Open Personal" }).click();
  await expect(
    page.getByRole("region", { name: "WhatsApp Web — Personal" }),
  ).toBeVisible();

  await page.keyboard.press("Control+Alt+l");
  await expect(
    page.getByRole("region", { name: "Locked WhatsApp Web session" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Unlock workspace" }).click();
  await expect(
    page.getByRole("region", { name: "WhatsApp Web — Personal" }),
  ).toBeVisible();
});
