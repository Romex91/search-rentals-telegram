import { z } from "zod";
import type { AIParser } from "../lib/llm/run-parser.js";
import { frame } from "./frame.js";

export const priceSchema = z.object({
  amount: z.number().positive().nullable(),
  currency: z.enum(["AMD", "USD"]).nullable(),
  period: z.enum(["month", "day"]).nullable(),
  negotiable: z.boolean(),
  utilities_included: z.boolean().nullable(),
});
export type PriceResult = z.infer<typeof priceSchema>;

export const priceParser: AIParser<PriceResult> = {
  name: "price",
  version: 1,
  schema: priceSchema,
  buildPrompt: (text) =>
    frame(
      `Задача: извлечь цену аренды.
Схема: {"amount": число|null, "currency": "AMD"|"USD"|null, "period": "month"|"day"|null, "negotiable": true|false, "utilities_included": true|false|null}

Правила:
- "amount" — число без разделителей: "620000 AMD в месяц" → amount 620000, currency "AMD", period "month".
- Точки/запятые в числе — разделители тысяч: "400.000" → 400000; "❤️520.000❤️" → 520000.
- "550$" или "550 USD" → amount 550, currency "USD".
- Если валюта не указана: число ≥ 50000 → "AMD"; число ≤ 5000 → "USD".
- Если период не указан, но это месячная аренда по смыслу → "month".
- "negotiable" = true только при явном "Возможен торг", "торг уместен" и т.п.
- "utilities_included": true при "коммунальные включены", "все включено"; false при "+ коммунальные" (оплачиваются отдельно); иначе null.
- Игнорируй суффикс "// $$" и эмодзи вокруг цены.
- Если цены в тексте нет — все поля null, negotiable false.`,
      text,
    ),
};
