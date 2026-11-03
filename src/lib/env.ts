// Server configuration. Hosting is not decided, so everything host-specific comes from
// environment variables (see .env.example). A local .env file is read if there is one.
try {
  process.loadEnvFile();
} catch {
  // No .env file: use the environment as it is.
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  get databaseUrl(): string {
    return required('DATABASE_URL');
  },
  get appBaseUrl(): string {
    return required('APP_BASE_URL').replace(/\/+$/, '');
  },
  get supabaseUrl(): string {
    return required('SUPABASE_URL');
  },
  get supabasePublishableKey(): string {
    return required('SUPABASE_PUBLISHABLE_KEY');
  },
};
