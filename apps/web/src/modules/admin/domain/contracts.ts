import { z } from 'zod';

export const inviteMemberSchema = z
  .object({
    customerReference: z.string().trim().max(40).default(''),
    displayName: z.string().trim().min(1).max(120),
    email: z.email().max(320),
    idempotencyKey: z.uuid(),
    role: z.enum(['customer', 'agent']),
    tenantSlug: z.string().trim().min(2).max(63),
  })
  .superRefine((value, context) => {
    if (value.role === 'customer' && value.customerReference.length < 3) {
      context.addIssue({
        code: 'custom',
        message: 'Customer reference is required.',
        path: ['customerReference'],
      });
    }
  });

export const disableMembershipSchema = z.object({
  idempotencyKey: z.uuid(),
  membershipId: z.uuid(),
});
