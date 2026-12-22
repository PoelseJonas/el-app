import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import { DemoBanner } from "@/components/features/consumption/demo-banner";

describe("DemoBanner", () => {
  it("says that the numbers are sample data when demo is the source", () => {
    // Arrange
    const reason = "demoSource";

    // Act
    renderWithIntl(<DemoBanner reason={reason} />);

    // Assert
    const banner = screen.getByRole("note");
    expect(banner).toHaveTextContent("Du ser eksempeldata");
    expect(banner).not.toHaveTextContent("token");
  });

  it("says both that the token has expired and that the numbers are sample data", () => {
    // Arrange
    const reason = "tokenExpired";

    // Act
    renderWithIntl(<DemoBanner reason={reason} />);

    // Assert: getByRole also fails if there is more than one banner.
    const banner = screen.getByRole("note");
    expect(banner).toHaveTextContent("token er udløbet eller ugyldigt");
    expect(banner).toHaveTextContent("eksempeldata");
  });
});
