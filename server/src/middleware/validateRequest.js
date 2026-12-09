import { AppError } from './errorHandler.js';

/**
 * Validates request body/query/params against a lightweight declarative schema.
 *
 * Schema example:
 * {
 *   body: {
 *     title: { required: true, type: 'string', minLength: 2, maxLength: 120 },
 *     priority: { required: false, type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
 *     quantity: { required: true, type: 'number', min: 1 }
 *   }
 * }
 */
export function validateRequest(schema = {}) {
  return (req, _res, next) => {
    const errors = [];

    for (const section of ['params', 'query', 'body']) {
      const rules = schema[section];
      if (!rules) continue;

      const data = req[section] || {};

      for (const [field, rule] of Object.entries(rules)) {
        const value = data[field];
        const isMissing = value === undefined || value === null || value === '';

        if (rule.required && isMissing) {
          errors.push({ field: `${section}.${field}`, message: `${field} is required.` });
          continue;
        }

        if (isMissing) continue;

        if (rule.type === 'array') {
          if (!Array.isArray(value)) {
            errors.push({ field: `${section}.${field}`, message: `${field} must be an array.` });
            continue;
          }
        } else if (rule.type && typeof value !== rule.type) {
          errors.push({
            field: `${section}.${field}`,
            message: `${field} must be of type ${rule.type}.`,
          });
          continue;
        }

        if (rule.type === 'string') {
          const trimmed = value.trim();
          if (rule.minLength !== undefined && trimmed.length < rule.minLength) {
            errors.push({
              field: `${section}.${field}`,
              message: `${field} must be at least ${rule.minLength} characters.`,
            });
          }
          if (rule.maxLength !== undefined && trimmed.length > rule.maxLength) {
            errors.push({
              field: `${section}.${field}`,
              message: `${field} must be at most ${rule.maxLength} characters.`,
            });
          }
        }

        if (rule.type === 'number') {
          if (Number.isNaN(value)) {
            errors.push({ field: `${section}.${field}`, message: `${field} must be a valid number.` });
          } else {
            if (rule.min !== undefined && value < rule.min) {
              errors.push({ field: `${section}.${field}`, message: `${field} must be >= ${rule.min}.` });
            }
            if (rule.max !== undefined && value > rule.max) {
              errors.push({ field: `${section}.${field}`, message: `${field} must be <= ${rule.max}.` });
            }
          }
        }

        if (rule.enum && !rule.enum.includes(value)) {
          errors.push({
            field: `${section}.${field}`,
            message: `${field} must be one of: ${rule.enum.join(', ')}.`,
          });
        }
      }
    }

    if (errors.length > 0) {
      return next(new AppError('Request validation failed.', 400, 'VALIDATION_ERROR', errors));
    }

    return next();
  };
}
