export const e2eAuth = {
  endpoint: globalThis.process.env.KOMPRESS_E2E_GRPC_ENDPOINT,
  username: globalThis.process.env.KOMPRESS_E2E_USERNAME,
  password: globalThis.process.env.KOMPRESS_E2E_PASSWORD,
};

export const hasE2eAuth = Boolean(
  e2eAuth.endpoint && e2eAuth.username && e2eAuth.password !== undefined,
);
