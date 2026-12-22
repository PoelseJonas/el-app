import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import UsageError from "@/app/usage/error";

describe("UsageError", () => {
  it("explains that the usage could not be loaded", () => {
    // Arrange
    const error = new Error("secret technical detail");

    // Act
    renderWithIntl(<UsageError error={error} retry={vi.fn()} />);

    // Assert
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Dit forbrug kunne ikke hentes");
    expect(alert).not.toHaveTextContent("secret technical detail");
  });

  it("tries again when the button is pressed", () => {
    // Arrange
    const retry = vi.fn();
    renderWithIntl(<UsageError error={undefined} retry={retry} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Prøv igen" }));

    // Assert
    expect(retry).toHaveBeenCalledOnce();
  });
});
