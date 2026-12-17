/**
 * Configuration load/validation errors with optional file path context.
 */

export class ConfigError extends Error {
  readonly path: string | undefined;

  constructor(message: string, path?: string) {
    super(path === undefined ? message : `${message} (${path})`);
    this.name = "ConfigError";
    this.path = path;
  }
}
