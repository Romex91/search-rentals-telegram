import { z } from "zod";
import type { AIParser } from "../lib/llm/run-parser.js";
import { frame } from "./frame.js";

export const dealTypeSchema = z.object({
  deal: z.enum(["rent_monthly", "rent_daily", "sale"]).nullable(),
});
export type DealTypeResult = z.infer<typeof dealTypeSchema>;

export const dealTypeParser: AIParser<DealTypeResult> = {
  name: "deal-type",
  version: 1,
  schema: dealTypeSchema,
  buildPrompt: (text) =>
    frame(
      `Задача: определить тип сделки.
Схема: {"deal": "rent_monthly"|"rent_daily"|"sale"|null}

Правила:
- "Сдается", "аренда", цена "в месяц" → "rent_monthly".
- "посуточно", цена "в сутки"/"за сутки" → "rent_daily".
- "Продается", "продажа", "#продажа", цена без периода в десятках миллионов драм или сотнях тысяч долларов → "sale".
- Если по тексту невозможно определить — null. Никогда не угадывай.`,
      text,
    ),
};
