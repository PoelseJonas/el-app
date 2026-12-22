import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Banner } from "@/components/ui/banner";

describe("Banner", () => {
  it("shows the title, text and action it is given", () => {
    // Arrange
    const action = <button>Forny</button>;

    // Act
    render(
      <Banner title="Tokenet er udløbet" action={action}>
        Du ser eksempeldata imens.
      </Banner>,
    );

    // Assert
    const banner = screen.getByRole("note");
    expect(banner).toHaveTextContent("Tokenet er udløbet");
    expect(banner).toHaveTextContent("Du ser eksempeldata imens.");
    expect(screen.getByRole("button", { name: "Forny" })).toBeInTheDocument();
  });
});
