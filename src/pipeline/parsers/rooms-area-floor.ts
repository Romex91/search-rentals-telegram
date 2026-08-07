import { z } from "zod";
import type { AIParser } from "../lib/llm/run-parser.js";
import { frame } from "./frame.js";

export const rafSchema = z.object({
  rooms: z.number().int().min(0).max(10).nullable(),
  is_studio: z.boolean(),
  area_m2: z.number().min(8).max(1000).nullable(),
  floor: z.number().int().min(-2).max(60).nullable(),
  floors_total: z.number().int().min(1).max(60).nullable(),
});
export type RafResult = z.infer<typeof rafSchema>;

export const rafParser: AIParser<RafResult> = {
  name: "rooms-area-floor",
  version: 1,
  schema: rafSchema,
  buildPrompt: (text) =>
    frame(
      `Задача: извлечь количество комнат, площадь и этаж.
Схема: {"rooms": целое|null, "is_studio": true|false, "area_m2": число|null, "floor": целое|null, "floors_total": целое|null}

Правила:
- "Сдается 2-комн. квартира" → rooms 2. "Количество комнат: 3" → rooms 3. "2ком" → rooms 2. "#двушка" → 2, "#трешка" → 3, "#4комн" → 4 (только если нет явного числа в тексте).
- Студия → rooms 0, is_studio true. Иначе is_studio false.
- "60 м²" → area_m2 60. "Общая площадь: 75 кв.м." → 75. "Общая площадь(квм):50кв" → 50. Диапазон площади → нижняя граница.
- "на 9/11 этаже" → floor 9, floors_total 11. "Этаж: 1/11" → floor 1, floors_total 11. "4 этаж" без общего → floor 4, floors_total null.
- Не путай площадь с номером дома или ценой.`,
      text,
    ),
};
