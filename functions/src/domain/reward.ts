export type Resources = { gold: number; iron: number; wheat: number };
export type Reward = Partial<Resources>;

export function applyVerifiedReward(current: Resources, reward: Reward): Resources {
  const result: Resources = { ...current };
  for (const key of ["gold", "iron", "wheat"] as const) {
    const amount = reward[key] ?? 0;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000) {
      throw new Error(`invalid-${key}-reward`);
    }
    const next = result[key] + amount;
    if (!Number.isSafeInteger(next) || next > 1_000_000_000) throw new Error(`${key}-limit-exceeded`);
    result[key] = next;
  }
  return result;
}

export function validServerOperation(value: unknown): value is { status: "verified"; reward: Reward; trust: "server_verified" } {
  if (!value || typeof value !== "object") return false;
  const operation = value as Record<string, unknown>;
  if (operation.status !== "verified" || operation.trust !== "server_verified" || !operation.reward || typeof operation.reward !== "object") return false;
  const reward = operation.reward as Record<string, unknown>;
  return Object.keys(reward).every((key) => ["gold", "iron", "wheat"].includes(key)) &&
    ["gold", "iron", "wheat"].every((key) => reward[key] === undefined || (Number.isSafeInteger(reward[key]) && (reward[key] as number) >= 0 && (reward[key] as number) <= 1_000_000_000));
}
