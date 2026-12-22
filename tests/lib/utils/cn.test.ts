import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils/cn";

// The names come from theme.css itself, so a new text style is tested without being added here.
const theme = readFileSync("src/app/theme.css", "utf8");
const textStyles = [...theme.matchAll(/^\s*--(text-[a-z0-9-]+?):/gm)]
  .map((match) => match[1])
  .filter((name) => !name.includes("--"));

describe("cn", () => {
  it.each(textStyles)("keeps %s next to a text colour", (textStyle) => {
    // Arrange
    const colour = "text-primary";

    // Act
    const classes = cn(textStyle, colour);

    // Assert
    expect(classes).toBe(`${textStyle} ${colour}`);
  });

  it("lets the last text style win", () => {
    // Arrange
    const base = "text-body";
    const override = "text-caption";

    // Act
    const classes = cn(base, override);

    // Assert
    expect(classes).toBe("text-caption");
  });
});
