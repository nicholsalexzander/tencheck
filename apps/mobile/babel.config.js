module.exports = function (api) {
  api.cache(true);
  // Require from this file so Metro/Babel can resolve the preset under pnpm
  // (string presets are resolved from expo-router/entry.js and fail).
  return { presets: [require("babel-preset-expo")] };
};
