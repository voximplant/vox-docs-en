import { platform as androidSdk } from './androidsdk/platform.mjs';
import { platform as flutter } from './flutter/platform.mjs';
import { platform as iosSdk2 } from './iossdk2/platform.mjs';
import { platform as reactNative } from './reactnative/platform.mjs';
import { platform as reactNativeV2 } from './reactnative-v2/platform.mjs';
import { platform as web4 } from './web4/platform.mjs';

/**
 * Completed SDK modules. The integration pass appends one import per
 * finished sibling branch. Do not register Android v3, Web v5, or iOS v3.
 * Registration order follows the platform directory names. Navigation order
 * is the placement in docs.yml: current SDKs, including Flutter 3.17.0,
 * then Web v4, Android v2, iOS v2, then React Native v1.
 */
export const registeredPlatforms = [androidSdk, flutter, iosSdk2, reactNative, reactNativeV2, web4];

export const extraReportPaths = registeredPlatforms.map(platform => platform.report);
