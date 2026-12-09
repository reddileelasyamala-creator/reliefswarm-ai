import { createUserAccount, ROLES, signAuthToken } from '../../server/src/services/authService.js';

export async function createTestActors() {
  const suffix = Math.random().toString(36).slice(2, 7);

  const admin = await createUserAccount({
    email: `admin-${suffix}@test.local`,
    password: 'StrongPassword!123',
    displayName: 'Test Admin',
    role: ROLES.ADMIN,
    canApproveDispatches: true,
  });

  const operator = await createUserAccount({
    email: `operator-${suffix}@test.local`,
    password: 'StrongPassword!123',
    displayName: 'Test Operator',
    role: ROLES.OPERATOR,
    canApproveDispatches: false,
  });

  const approverOperator = await createUserAccount({
    email: `approver-${suffix}@test.local`,
    password: 'StrongPassword!123',
    displayName: 'Authorized Operator',
    role: ROLES.OPERATOR,
    canApproveDispatches: true,
  });

  const viewer = await createUserAccount({
    email: `viewer-${suffix}@test.local`,
    password: 'StrongPassword!123',
    displayName: 'Test Viewer',
    role: ROLES.VIEWER,
    canApproveDispatches: false,
  });

  return {
    admin,
    adminToken: signAuthToken({ ...admin, tokenType: 'user' }),
    operator,
    operatorToken: signAuthToken({ ...operator, tokenType: 'user' }),
    approverOperator,
    approverToken: signAuthToken({ ...approverOperator, tokenType: 'user' }),
    viewer,
    viewerToken: signAuthToken({ ...viewer, tokenType: 'user' }),
  };
}
