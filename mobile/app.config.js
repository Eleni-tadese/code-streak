// Adds the parts of the app settings that must not be in the public repo.
// Everything else is in app.json.
const { existsSync } = require('fs');

module.exports = ({ config }) => {
  // Firebase settings for Android push. On EAS Build they come from a secret file
  // (eas env:create --name GOOGLE_SERVICES_JSON --type file ...); locally from the
  // git-ignored mobile/google-services.json.
  const googleServices =
    process.env.GOOGLE_SERVICES_JSON || (existsSync('./google-services.json') ? './google-services.json' : undefined);

  return {
    ...config,
    android: { ...config.android, ...(googleServices ? { googleServicesFile: googleServices } : {}) },
    extra: {
      ...config.extra,
      // The server built into the app. Empty: the sign-in screen asks for it.
      serverUrl: process.env.CODE_STREAK_SERVER || config.extra?.serverUrl || '',
    },
  };
};
