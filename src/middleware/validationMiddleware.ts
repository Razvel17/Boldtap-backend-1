import type { Request, Response, NextFunction } from "express";
import * as expressValidator from "express-validator";
const { body, param, query, validationResult } = expressValidator;

/**
 * Handles validation errors and returns 400 with errors
 */
export const handleValidationErrors = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      details: errors.array().map((err) => ({
        field: err.type === "field" ? (err as { path: string }).path : "unknown",
        message: (err as { msg: string }).msg,
      })),
    });
  }
  next();
};

/**
 * Sanitizes and validates email
 */
export const validateEmail = () =>
  body("email")
    .trim()
    .isEmail()
    .normalizeEmail()
    .withMessage("Invalid email address")
    .isLength({ max: 255 })
    .withMessage("Email must be less than 255 characters");

/**
 * Sanitizes and validates password
 */
export const validatePassword = () =>
  body("password")
    .isLength({ min: 8, max: 128 })
    .withMessage("Password must be 8-128 characters")
    .matches(/[A-Z]/)
    .withMessage("Password must contain uppercase letter")
    .matches(/[a-z]/)
    .withMessage("Password must contain lowercase letter")
    .matches(/\d/)
    .withMessage("Password must contain number")
    .matches(/[!@#$%^&*(),.?":{}|<>]/)
    .withMessage("Password must contain special character");

/**
 * Sanitizes and validates name
 */
export const validateName = (fieldName = "name") =>
  body(fieldName)
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage(`${fieldName} must be 1-255 characters`)
    .matches(/^[a-zA-Z\s'-]+$/)
    .withMessage(`${fieldName} can only contain letters, spaces, hyphens, and apostrophes`)
    .escape();

/**
 * Sanitizes and validates phone
 */
export const validatePhone = (fieldName = "phone", optional = false) => {
  let validator = body(fieldName)
    .trim()
    .isLength({ min: 7, max: 20 })
    .withMessage(`${fieldName} must be 7-20 characters`)
    .matches(/^[+]?[(]?[0-9]{3}[)]?[-\s.]?[0-9]{3}[-\s.]?[0-9]{4,6}$/)
    .withMessage(`${fieldName} is not a valid phone number`);

  if (optional) {
    validator = body(fieldName).optional().if(() => body(fieldName).notEmpty());
  }

  return validator;
};

/**
 * Validates JWT token format
 */
export const validateToken = () =>
  body("token")
    .trim()
    .matches(/^[\w-]*\.[\w-]*\.[\w-]*$/)
    .withMessage("Invalid token format");

/**
 * Sanitizes and validates URL
 */
export const validateUrl = (fieldName = "url") =>
  body(fieldName)
    .trim()
    .isURL({ require_protocol: true })
    .withMessage(`${fieldName} must be a valid URL`)
    .isLength({ max: 2048 })
    .withMessage(`${fieldName} must be less than 2048 characters`);

/**
 * Validates object ID (UUID or MongoDB ObjectId)
 */
export const validateObjectId = (fieldName = "id") =>
  param(fieldName)
    .matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^[0-9a-f]{24}$|^\d+$/)
    .withMessage("Invalid ID format");

/**
 * Validates pagination parameters
 */
export const validatePagination = () => [
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Page must be a positive integer")
    .toInt(),
  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("Limit must be between 1 and 100")
    .toInt(),
  query("skip")
    .optional()
    .isInt({ min: 0 })
    .withMessage("Skip must be a non-negative integer")
    .toInt(),
];

/**
 * Validates JSON request body structure
 */
export const validateJsonBody = (allowedFields: string[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).json({
        success: false,
        error: "Request body must be valid JSON",
      });
    }

    const bodyKeys = Object.keys(req.body);
    const unexpectedFields = bodyKeys.filter((key) => !allowedFields.includes(key));

    if (unexpectedFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: "Unexpected fields in request",
        unexpected: unexpectedFields,
      });
    }

    next();
  };

/**
 * Sanitizes string input
 */
export const sanitizeString = (input: string): string => {
  return input
    .trim()
    .replace(/[<>]/g, "") // Remove potential HTML tags
    .slice(0, 10000); // Max length for safety
};

/**
 * Sanitizes number input
 */
export const sanitizeNumber = (input: any): number | null => {
  const num = Number(input);
  return Number.isFinite(num) ? num : null;
};

/**
 * Sanitizes boolean input
 */
export const sanitizeBoolean = (input: any): boolean => {
  return input === true || input === "true" || input === 1 || input === "1";
};

/**
 * Validates and sanitizes service IDs
 */
export const validateServiceId = () =>
  body("serviceId")
    .trim()
    .isIn(["nfc", "loyalty", "einvite"])
    .withMessage("Invalid service ID");

/**
 * Validates array of services
 */
export const validateServices = () =>
  body("services")
    .isArray({ min: 0, max: 10 })
    .withMessage("Services must be an array with max 10 items")
    .custom((value: unknown) => {
      const validServices = ["nfc", "loyalty", "einvite"];
      return (value as string[]).every((service: string) => validServices.includes(service));
    })
    .withMessage("Services must contain only valid service IDs");

/**
 * Middleware to prevent NoSQL injection and dangerous patterns
 */
export const preventInjection = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const dangerousPatterns = /(\$|{|}|\[\]|!=|in\(|regex|where)/gi;

  const checkValue = (val: any): boolean => {
    if (typeof val === "string") {
      return dangerousPatterns.test(val);
    }
    if (typeof val === "object" && val !== null) {
      return Object.values(val).some((v) => checkValue(v));
    }
    return false;
  };

  if (checkValue(req.body) || checkValue(req.query) || checkValue(req.params)) {
    return res.status(400).json({
      success: false,
      error: "Invalid input detected. Dangerous patterns not allowed.",
    });
  }

  next();
};

/**
 * Combined validator for common scenarios
 */
export const validateAuthInput = () => [
  validateEmail(),
  validatePassword(),
  handleValidationErrors,
];

export const validateRegisterInput = () => [
  validateName("name"),
  validateEmail(),
  body("phone")
    .optional()
    .custom((value: unknown) => {
      if (value && !/^[+]?[(]?[0-9]{3}[)]?[-\s.]?[0-9]{3}[-\s.]?[0-9]{4,6}$/.test(value as string)) {
        throw new Error("Invalid phone number");
      }
      return true;
    }),
  validatePassword(),
  handleValidationErrors,
];

export const validateUpdateAccountInput = () => [
  body("email")
    .optional()
    .trim()
    .isEmail()
    .normalizeEmail(),
  body("currentPassword")
    .if(() => body("newPassword").notEmpty())
    .notEmpty()
    .withMessage("Current password is required when changing password"),
  body("newPassword")
    .optional()
    .isLength({ min: 8, max: 128 })
    .matches(/[A-Z]/)
    .matches(/[a-z]/)
    .matches(/\d/)
    .matches(/[!@#$%^&*(),.?":{}|<>]/),
  handleValidationErrors,
];
