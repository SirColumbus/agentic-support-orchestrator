export {};

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      readonly NEXT_PUBLIC_APP_ENV?: string;
      readonly NEXT_PUBLIC_SUPPORT_AGENT_MODE?: string;
      readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
      readonly NEXT_PUBLIC_SUPABASE_URL?: string;
    }
  }
}
