function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertPlainObject(options: unknown, ruleId: string): Record<string, unknown> {
  if (options === undefined || options === null) {
    return {};
  }
  if (!isPlainObject(options)) {
    throw new Error(`Rule "${ruleId}" options must be a mapping/object.`);
  }
  return options;
}

export function assertStringArray(
  value: unknown,
  ruleId: string,
  field: string,
): asserts value is string[] {
  if (!Array.isArray(value)) {
    throw new Error(`Rule "${ruleId}" options.${field} must be an array of strings.`);
  }
  for (let i = 0; i < value.length; i += 1) {
    if (typeof value[i] !== "string" || value[i]!.trim().length === 0) {
      throw new Error(`Rule "${ruleId}" options.${field}[${i}] must be a non-empty string.`);
    }
  }
}

export function assertBoolean(
  value: unknown,
  ruleId: string,
  field: string,
): asserts value is boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Rule "${ruleId}" options.${field} must be a boolean.`);
  }
}

export { isPlainObject };
