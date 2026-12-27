import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { act, render } from "../../test/render";
import { CustomSnoozeDialogHost, requestCustomSnooze } from "./CustomSnoozeDialog";

it("focuses the snooze calendar on first open and accepts a keyboard selection", async () => {
  await using _screen = await render(<CustomSnoozeDialogHost />);
  const { choice } = await act(() => ({ choice: requestCustomSnooze() }));

  const date = page.getByRole("button", { name: "Date", exact: true });
  const initial = date.element().textContent;
  await userEvent.click(date);
  const grid = page.getByRole("grid");
  await expect.element(grid).toBeVisible();
  await vi.waitFor(() => expect(grid.element().contains(document.activeElement)).toBe(true));

  await userEvent.keyboard("{ArrowRight}{Enter}");
  await expect.element(grid).not.toBeInTheDocument();
  expect(date.element().textContent).not.toBe(initial);
  await userEvent.keyboard("{Escape}");
  await expect(choice).resolves.toBeNull();
});
