import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { createServerSupabaseClient } from '../../../../lib/supabase/server';
import { handleWrite } from '../../../../modules/shared/write-route';

const inputSchema = z.object({ idempotencyKey: z.uuid() });

export const POST = (request: NextRequest): Promise<Response> =>
  handleWrite(request, async (unsafeInput) => {
    const input = inputSchema.parse(unsafeInput);
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc('app_activate_own_invited_memberships', {
      p_idempotency_key: input.idempotencyKey,
    });
    if (error !== null) throw error;
    return data;
  });
