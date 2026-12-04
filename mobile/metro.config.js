// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The 3D café loads its furniture and characters as binary glTF models.
config.resolver.assetExts.push("glb");

module.exports = config;
