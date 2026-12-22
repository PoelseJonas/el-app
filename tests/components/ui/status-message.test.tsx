import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusMessage } from "@/components/ui/status-message";

describe("StatusMessage", () => {
  it("announces an error to screen readers", () => {
    // Arrange
    const title = "Kunne ikke hentes";

    // Act
    render(<StatusMessage kind="error" title={title} />);

    // Assert
    expect(screen.getByRole("alert")).toHaveTextContent(title);
  });

  it("does not announce missing data as an error", () => {
    // Arrange
    const title = "Intet forbrug endnu";

    // Act
    render(
      <StatusMessage kind="empty" title={title}>
        Forbrug kommer forsinket.
      </StatusMessage>,
    );

    // Assert
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText("Forbrug kommer forsinket.")).toBeInTheDocument();
  });
});
