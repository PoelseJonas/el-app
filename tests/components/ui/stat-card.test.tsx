import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatCard } from "@/components/ui/stat-card";

describe("StatCard", () => {
  it("shows the value under its label, with the note", () => {
    // Arrange
    const note = "3 timer mangler";

    // Act
    render(<StatCard label="I alt" value="73,2 kWh" note={note} />);

    // Assert
    expect(screen.getByRole("term")).toHaveTextContent("I alt");
    expect(screen.getByText("73,2 kWh")).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
  });
});
