import { z } from "zod";
import type { AIParser } from "../lib/llm/run-parser.js";
import { frame } from "./frame.js";

const tri = z.boolean().nullable();

export const amenitiesSchema = z.object({
  dishwasher: tri,
  washing_machine: tri,
  air_conditioner: tri,
  elevator: tri,
  balcony: tri,
  parking: tri,
  furnished: tri,
  internet: tri,
  pets_allowed: tri,
  kids_allowed: tri,
  newbuild: tri,
});
export type AmenitiesResult = z.infer<typeof amenitiesSchema>;

export const amenitiesParser: AIParser<AmenitiesResult> = {
  name: "amenities",
  version: 1,
  schema: amenitiesSchema,
  buildPrompt: (text) =>
    frame(
      `Задача: определить удобства квартиры. Каждое поле: true | false | null.
Схема: {"dishwasher":…,"washing_machine":…,"air_conditioner":…,"elevator":…,"balcony":…,"parking":…,"furnished":…,"internet":…,"pets_allowed":…,"kids_allowed":…,"newbuild":…}

Соответствия:
- dishwasher — "Посудомоечная машина", "посудомойка"
- washing_machine — "Стиральная машина"
- air_conditioner — "Кондиционер"
- elevator — "Лифт", "Есть лифт", хэштег #лифт
- balcony — "Балкон" (любой: открытый/закрытый/лоджия)
- parking — "Парковка", "Парковочное место", "Гараж"
- furnished — "Мебель", "меблированная", "с мебелью"
- internet — "Интернет", "Wi-Fi"
- pets_allowed — "Можно с питомцами/животными" → true; "Животные: НЕТ", "без животных" → false
- kids_allowed — "Можно с детьми" → true; "без детей" → false
- newbuild — "Новостройка" → true; "Новостройка: Нет" → false; хэштег #новостройка → true

Правила:
- Упомянуто с "✅", "☑️", "Есть", "Да" или просто в списке удобств → true.
- Упомянуто с "❌", "Нет", "нельзя" → false.
- "По договоренности" → null.
- Вообще не упомянуто в тексте → null. Никогда не выдумывай.`,
      text,
    ),
};
