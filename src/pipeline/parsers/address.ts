import { z } from "zod";
import { DISTRICTS } from "../../shared/types.js";
import type { AIParser } from "../lib/llm/run-parser.js";
import { frame } from "./frame.js";

export const addressSchema = z.object({
  raw_address: z.string().min(1).nullable(),
  normalized_address: z.string().min(1).nullable(),
  district: z.enum([...DISTRICTS, "other"]).nullable(),
});
export type AddressResult = z.infer<typeof addressSchema>;

export const addressParser: AIParser<AddressResult> = {
  name: "address",
  version: 1,
  schema: addressSchema,
  buildPrompt: (text) =>
    frame(
      `Задача: извлечь адрес и район Еревана.
Схема: {"raw_address": строка|null, "normalized_address": строка|null, "district": строка|null}

Правила:
- "raw_address" — адрес дословно как в тексте (обычно после "Посмотреть на карте" или "Адрес:"), без эмодзи 📍.
- "normalized_address" — адрес, пригодный для геокодера: улица + номер дома + ", Ереван, Армения". Пример: "улица Амиряна 4/2, Ереван, Армения". Если номера дома нет — просто улица + ", Ереван, Армения".
- "district" — строго одно из: ${DISTRICTS.join(", ")}, или "other" если район назван, но не из списка, или null если район не указан.
- Приводи грязные варианты к каноническим: "центр"/"ЦЕНТР"/"Kentron" → "Кентрон"; "Зейтун", "Канакер", "Канакер-Зейтун" → "Зейтун Канакер"; "Ачапняк85" → "Ачапняк"; "Малатия", "Себастия" → "Малатия Себастия"; "Нор-Норк", "Норк" (массив) → "Нор Норк".
- Поле "Район:" приоритетнее догадок по адресу или хэштегам.
- Если в тексте только район без улицы — raw_address null, normalized_address null, district заполнен.`,
      text,
    ),
};
