// Formatting for prices, CO2 and hours in the user's language and in Danish time
// (the time zone is set in src/i18n/request.ts). Server only: uses next-intl/server.

import { getFormatter, getTranslations } from "next-intl/server";
import { createHourFormat } from "@/i18n/hour-format";

/** Kept apart where the number is shown larger than its unit. */
export interface NumberWithUnit {
  number: string;
  unit: string;
}

/** The formatters returned by getEnergyFormat(), for helpers that receive them as an argument. */
export type EnergyFormat = Awaited<ReturnType<typeof getEnergyFormat>>;

export async function getEnergyFormat() {
  const format = await getFormatter();
  const tUnits = await getTranslations("units");
  const tToday = await getTranslations("today");

  /** Prices with 2 decimals (docs/design.md, "Ærlighed om tal"). */
  const priceParts = (priceDkkPerKwh: number): NumberWithUnit => ({
    number: format.number(priceDkkPerKwh, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
    unit: tUnits("dkkPerKwh"),
  });
  /** CO2 in whole grams. */
  const co2Parts = (co2GramPerKwh: number): NumberWithUnit => ({
    number: format.number(co2GramPerKwh, { maximumFractionDigits: 0 }),
    unit: tUnits("gramCo2PerKwh"),
  });

  return {
    ...createHourFormat(format, tToday),
    priceParts,
    co2Parts,
    /** "1,16 kr./kWh" */
    price: (priceDkkPerKwh: number) => joinParts(priceParts(priceDkkPerKwh)),
    /** "81 g CO2/kWh" */
    co2: (co2GramPerKwh: number) => joinParts(co2Parts(co2GramPerKwh)),
  };
}

function joinParts({ number, unit }: NumberWithUnit) {
  return `${number} ${unit}`;
}
