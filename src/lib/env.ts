// Server configuration. Hosting is not decided, so everything host-specific comes from
// environment variables (see .env.example). A local .env file is read if there is one.
try {
  process.loadEnvFile();
} catch {
  // No .env file: use the environment as it is.
}

function optional(name: string): string | undefined {
  return process.env[name] || undefined;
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
  /** S3-compatible file storage (Supabase Storage today; MinIO or AWS later). */
  get s3(): { endpoint: string; publicEndpoint: string; region: string; accessKeyId: string; secretAccessKey: string; bucket: string; forcePathStyle: boolean } {
    const endpoint = required('S3_ENDPOINT');
    return {
      endpoint,
      publicEndpoint: optional('S3_PUBLIC_ENDPOINT') ?? endpoint,
      region: required('S3_REGION'),
      accessKeyId: required('S3_ACCESS_KEY_ID'),
      secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
      bucket: optional('S3_BUCKET') ?? 'dashboard-files',
      forcePathStyle: optional('S3_FORCE_PATH_STYLE') !== 'false',
    };
  },
};
