export class HubError extends Error {
  code: number;
  data?: unknown;
  constructor(message: string, code = -32602, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
  }
}
