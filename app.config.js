module.exports = ({ config }) => {
  const policyOverride = process.env.EXPO_UPDATE_RUNTIME_POLICY?.trim();
  if (!policyOverride) {
    return config;
  }
  if (policyOverride === "fingerprint" || policyOverride === "sdkVersion") {
    return {
      ...config,
      runtimeVersion: {
        policy: policyOverride,
      },
    };
  }
  throw new Error(
    `Unsupported EXPO_UPDATE_RUNTIME_POLICY: ${policyOverride}. Expected "fingerprint" or "sdkVersion".`,
  );
};
