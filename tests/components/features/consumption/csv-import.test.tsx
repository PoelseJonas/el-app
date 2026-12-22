import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import {
  CsvImport,
  type CsvImportState,
} from "@/components/features/consumption/csv-import";

function renderImport({
  result = { status: "idle" },
  allowed = true,
}: {
  result?: CsvImportState;
  allowed?: boolean;
} = {}) {
  renderWithIntl(
    <CsvImport
      importAction={async () => result}
      removeAction={vi.fn()}
      maxBytes={10}
      allowed={allowed}
    />,
  );
}

describe("CsvImport", () => {
  it("says which line could not be read", async () => {
    // Arrange
    renderImport({ result: { status: "unreadableLine", line: 14 } });
    const form = screen.getByLabelText("CSV-fil").closest("form")!;

    // Act
    fireEvent.submit(form);

    // Assert
    expect(await screen.findByText(/Linje 14 i filen/)).toBeInTheDocument();
  });

  it("shows why instead of the form when import is turned off", () => {
    // Arrange
    const allowed = false;

    // Act
    renderImport({ allowed });

    // Assert
    expect(screen.getByText(/Import er slået fra/)).toBeInTheDocument();
    expect(screen.queryByLabelText("CSV-fil")).not.toBeInTheDocument();
  });
});
