import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import type { ApiError, ErrorCode } from "@loc/shared";

/** Throw this from any route; the error middleware turns it into the shared error shape. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, "NOT_FOUND", `No route for ${req.method} ${req.path}`));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let body: ApiError;
  let status: number;

  if (err instanceof HttpError) {
    status = err.status;
    body = { error: { code: err.code, message: err.message, details: err.details } };
  } else if (err instanceof ZodError) {
    status = 400;
    body = { error: { code: "VALIDATION_FAILED", message: "Some fields are invalid", details: err.issues } };
  } else if (err?.type === "entity.parse.failed") {
    status = 400;
    body = { error: { code: "VALIDATION_FAILED", message: "Body is not valid JSON" } };
  } else {
    console.error(err);
    status = 500;
    body = { error: { code: "INTERNAL", message: "Something went wrong" } };
  }
  res.status(status).json(body);
};
