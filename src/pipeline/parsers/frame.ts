/** Shared prompt frame for all extraction parsers (input is Russian text). */
export function frame(taskBlock: string, listingText: string): string {
  return `Ты — JSON API для извлечения данных из объявления об аренде квартиры в Ереване.
Верни ТОЛЬКО один JSON-объект. Без markdown, без \`\`\`-ограждений, без пояснений, без текста до или после.
Если поле не указано в тексте объявления — верни null для этого поля. Никогда не угадывай.

${taskBlock}

Текст объявления:
<<<
${listingText}
>>>`;
}
