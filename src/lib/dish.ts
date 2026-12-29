/** `dish` is null when recorded without dish recognition, "unknown" when no camera could tell. */
export interface DishInfo { dish?: string | null; dish_name?: string | null }

/** Menu name to show next to a plate; empty when there is nothing to say. */
export function dishLabel(item: DishInfo): string {
  if (!item.dish) return "";
  return item.dish === "unknown" ? "未辨識" : item.dish_name || item.dish;
}
