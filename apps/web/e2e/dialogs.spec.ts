import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './helpers';

// Dialogs work from the keyboard: focus moves in when they open, Tab stays inside,
// Escape closes them and focus goes back to the button that opened them (useDialog).
// Real key presses throughout, since :focus-visible follows the input modality.

async function openWithKeyboard(trigger: Locator) {
  await trigger.focus();
  await trigger.press('Enter');
}

async function expectTabStaysInside(page: Page, dialog: Locator, presses = 12) {
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < presses; i++) {
      await page.keyboard.press(key);
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `${key} #${i + 1} left the dialog`).toBe(true);
    }
  }
}

test.describe('dialogs', () => {
  test('the search palette takes focus and Escape gives it back', async ({ page }) => {
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Search anything' });
    await openWithKeyboard(trigger);

    const palette = page.getByRole('dialog', { name: 'Search' });
    await expect(palette).toBeVisible();
    await expect(palette).toHaveAttribute('aria-modal', 'true');
    await expect(page.getByRole('textbox', { name: 'Search query' })).toBeFocused();

    // Tab in the query box cycles the scope; from a scope button it stays in the palette.
    await page.getByRole('button', { name: 'All', exact: true }).focus();
    await expectTabStaysInside(page, palette);

    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('the profile editor traps Tab, closes on Escape and returns focus', async ({ page }) => {
    await signIn(page, 'e2e.student', '/u/e2e.student');
    const trigger = page.getByRole('button', { name: 'Edit profile' });
    await openWithKeyboard(trigger);

    const dialog = page.getByRole('dialog', { name: 'Edit profile' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(page.getByRole('textbox', { name: 'Handle' })).toBeFocused();
    await expectTabStaysInside(page, dialog);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('Settings moves focus into the delete confirmation and Escape returns to Settings', async ({ page }) => {
    await signIn(page, 'e2e.student', '/u/e2e.student');
    const trigger = page.getByRole('button', { name: 'Settings', exact: true });
    await openWithKeyboard(trigger);

    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download my data' })).toBeFocused();

    // The pressed button disappears with the view, so focus moves to the safe choice.
    await page.getByRole('button', { name: 'Delete account', exact: true }).focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog', { name: 'Delete your account?' });
    await expect(confirm).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep my account' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('Escape closes the Lounge drawer and focus goes back to its button', async ({ page }) => {
    await page.goto('/');
    const fab = page.locator('.lounge-fab');
    await openWithKeyboard(fab);

    const drawer = page.getByRole('dialog', { name: 'Lounge' });
    await expect(drawer).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close Lounge' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(fab).toBeFocused();
  });
});
