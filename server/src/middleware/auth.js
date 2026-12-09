import { AppError } from './errorHandler.js';
import { authenticateBearerToken, ROLES } from '../services/authService.js';

/**
 * Authenticates incoming API requests using a verified Bearer token.
 * Never trusts role headers or role fields supplied by the client.
 */
export async function authenticateRequest(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(
        new AppError('Authentication required. Provide a Bearer token.', 401, 'UNAUTHORIZED')
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError('Authentication token is missing.', 401, 'UNAUTHORIZED'));
    }

    req.user = await authenticateBearerToken(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Enforces role-based access control on authenticated users.
 */
export function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map((r) => String(r).toUpperCase());

  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }

    if (!normalizedAllowed.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied for role ${req.user.role}. Required: ${normalizedAllowed.join(' or ')}.`,
          403,
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}

/**
 * Enforces dispatch approval authority:
 * Allowed for ADMIN, or OPERATOR only if explicitly authorized (`canApproveDispatches === true`).
 */
export function requireDispatchApprovalAuthority(req, _res, next) {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
  }

  const isAdmin = req.user.role === ROLES.ADMIN;
  const isAuthorizedOperator =
    req.user.role === ROLES.OPERATOR && req.user.canApproveDispatches === true;

  if (!isAdmin && !isAuthorizedOperator) {
    return next(
      new AppError(
        'Dispatch approval requires ADMIN role or an explicitly authorized OPERATOR.',
        403,
        'APPROVAL_AUTHORITY_REQUIRED'
      )
    );
  }

  return next();
}
