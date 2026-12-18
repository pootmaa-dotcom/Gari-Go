// The one thing that changes per deployment is the API address. Keep the static
// settings in app.json and let GARI_API_URL override just that value, so
// pointing a build at a new server is a one-line edit in eas.json (or an env
// var on the build machine) rather than a code change.
const base = require("./app.json");

const apiUrl = process.env.GARI_API_URL || base.expo.extra?.apiUrl;

if (!apiUrl || !/^https?:\/\//.test(apiUrl)) {
  throw new Error(`GARI_API_URL must be an absolute URL, got: ${apiUrl}`);
}

if (!process.env.GARI_API_URL && /example/.test(apiUrl)) {
  // Loud on purpose: a build with the placeholder installs fine and then cannot
  // reach anything, which looks like a broken app rather than a missing setting.
  console.warn("[gari-go] GARI_API_URL is not set and extra.apiUrl is still the placeholder. This build will not connect.");
}

module.exports = {
  ...base.expo,
  extra: {
    ...base.expo.extra,
    apiUrl,
  },
};
