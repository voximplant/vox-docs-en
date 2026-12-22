const GUIDE_LINKS = new Map([
  ['/docs/gettingstarted/billing', '/platform/voxengine/how-billing-works'],
  ['/docs/guides/ai/avatar', '/capabilities/features#voice-ai-orchestration'],
  ['/docs/guides/calls/record', '/feature-guides/features/call-recording'],
  ['/docs/guides/calls/stream', '/capabilities/features#realtime-media-streaming'],
  ['/docs/guides/conferences', '/api-reference/voxengine/conference'],
  ['/docs/guides/conferences/record', '/api-reference/voxengine/conference-recorder'],
  ['/docs/guides/contact-center/reporting', '/api-reference/management-api/reference/smartqueue'],
  ['/docs/guides/integrations/whatsapp-calls', '/getting-started/network-options/whatsapp'],
  ['/docs/guides/managementapi/authorization', '/api-reference/management-api/authorization'],
  ['/docs/guides/managementapi/callbacks', '/platform/management-api/callbacks'],
  ['/docs/guides/managementapi/secureobjects', '/platform/management-api/secure-objects'],
  ['/docs/guides/sdk/androidpush', '/platform/sdks/push-notifications/push-notifications-android'],
  ['/docs/guides/sdk/iospush', '/platform/sdks/push-notifications/push-notifications-ios'],
  ['/docs/guides/smartqueue', '/api-reference/voxengine/smart-queue-task'],
  ['/docs/guides/smartqueue/acdv1', '/api-reference/voxengine/acd-request'],
  ['/docs/guides/solutions/editable-call-lists', '/feature-guides/features/call-lists/editable-dial-lists'],
  ['/docs/guides/solutions/call-lists', '/feature-guides/features/call-lists/automated-dial-lists'],
  [
    '/docs/guides/solutions/call-lists#csv-table-setup',
    '/feature-guides/features/call-lists/automated-dial-lists#csv-table-setup',
  ],
  ['/docs/guides/speech/asr', '/api-reference/voxengine/asr'],
  ['/docs/guides/speech/ivr', '/platform/speech-processing/building-an-ivr'],
  ['/docs/guides/speech/realtime-tts#voxtts', '/api-reference/voxengine/vox-tts'],
  ['/docs/guides/speech/stt', '/api-reference/voxengine/asr'],
  ['/docs/guides/speech/stt#passing-parameters-directly-to-the-provider', '/api-reference/voxengine/asr'],
  ['/docs/guides/speech/tts#passing-parameters-directly-to-the-provider', '/feature-guides/speech/openai-tts'],
  ['/docs/guides/voice/agent', 'https://docs.x.ai/docs/guides/voice/agent'],
  ['/docs/guides/voice/agent#grok-voice-agent-api', 'https://docs.x.ai/docs/guides/voice/agent#grok-voice-agent-api'],
  ['/docs/guides/voxengine/kvs', '/platform/application-storage/key-value-storage'],
  ['/docs/guides/voxengine/limits', '/platform/voxengine/limits'],
  ['/docs/guides/voxengine/management-api', '/platform/voxengine/management-api-usage'],
  ['/docs/guides/voxengine/remote-sessions', '/platform/voxengine/remote-sessions'],
  ['/docs/references/httpapi', '/api-reference/management-api'],
  ['/docs/references/voxengine/', '/platform/voxengine/limits'],
]);

const VOXENGINE_ROUTES = new Map([
  ['acd/acdrequest', '/api-reference/voxengine/acd-request'],
  ['ai/events', '/api-reference/voxengine/ai/events'],
  ['appevents', '/api-reference/voxengine/app-events'],
  ['applicationstorage', '/api-reference/voxengine/application-storage'],
  ['asr', '/api-reference/voxengine/asr'],
  ['asrevents', '/api-reference/voxengine/asr-events'],
  ['call', '/api-reference/voxengine/call'],
  ['callevents', '/api-reference/voxengine/call'],
  ['calllist', '/api-reference/voxengine/call-list'],
  ['callsayparameters', '/api-reference/voxengine/call#callsayparameters'],
  ['modules', '/api-reference/voxengine/modules'],
  ['net', '/api-reference/voxengine/net'],
  ['player', '/api-reference/voxengine/player'],
  ['recordexpiretime', '/api-reference/voxengine/record-expire-time'],
  ['str2bytes', '/api-reference/voxengine/net'],
  ['ttsoptions', '/api-reference/voxengine/call#callsayparameters'],
  ['ttsplayerparameters', '/api-reference/voxengine/voxengine#createttsplayer'],
  ['urlplayerparameters', '/api-reference/voxengine/voxengine#createurlplayer'],
  ['urlplayersegment', '/api-reference/voxengine/voxengine#createurlplayer'],
  ['voicelist/elevenlabs', '/api-reference/voxengine/voice-list/elevenlabs'],
  ['voicelist/yandex/neural', '/api-reference/voxengine/voice-list'],
  ['voxengine', '/api-reference/voxengine/voxengine'],
  ['voximplantapi', '/api-reference/voxengine/voximplant-api'],
  ['voximplantavatar/avatar', '/capabilities/features#voice-ai-orchestration'],
  ['voximplantavatar/events', '/capabilities/features#voice-ai-orchestration'],
  ['voximplantavatar/voiceavatar', '/capabilities/features#voice-ai-orchestration'],
  ['voximplantavatar/voiceavatarconfig', '/capabilities/features#voice-ai-orchestration'],
]);

const SDK_REFERENCE_ROUTES = new Map([
  ['androidsdk', '/api-reference/androidsdk/overview'],
  ['androidsdk3', '/api-reference/androidsdk3/overview'],
  ['iossdk', '/api-reference/iossdk/overview'],
  ['websdk', '/api-reference/websdk/overview'],
  // Published references.websdk 4.15.0-3039 pages. These version-specific
  // sources belong to Web v4. The bare `websdk` key above stays the generic
  // fallback to the Web v5 overview. Fragments are appended only for the v4
  // destinations below; every other SDK match stays page-level.
  ['websdk/enums/callevents.html', '/api-reference/websdk4/voximplant/callevents'],
  ['websdk/voximplant/call', '/api-reference/websdk4/voximplant/call'],
  ['websdk/voximplant/callevents', '/api-reference/websdk4/voximplant/callevents'],
  ['websdk/voximplant/client', '/api-reference/websdk4/voximplant/client'],
  ['websdk/voximplant/events', '/api-reference/websdk4/voximplant/events'],
  ['websdk/voximplant/operatoracdstatuses', '/api-reference/websdk4/voximplant/operatoracdstatuses'],
]);

const AVATAR_REFERENCE_ROUTES = new Map([
  ['avatarengine/avatarentities', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/avatarformstate', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/avatarresponseparameters', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/avatarstate', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/avatarutteranceintent', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/channelparameters', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/getcustomdata', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/ttsplaybackparameters', '/capabilities/features#voice-ai-orchestration'],
  ['avatarengine/urlplaybackparameters', '/capabilities/features#voice-ai-orchestration'],
]);

const HTTP_API_GROUP_ALIASES = new Map([
  ['accounts', 'accounts'],
  ['admin-roles', 'admin-roles'],
  ['admin-users', 'admin-users'],
  ['adminroles', 'admin-roles'],
  ['applications', 'applications'],
  ['auth_parameters', 'authorization'],
  ['authorized-ips', 'authorized-ips'],
  ['call-lists', 'call-lists'],
  ['calllists', 'call-lists'],
  ['callerids', 'callerids'],
  ['dialogflow-credentials', 'dialogflow-credentials'],
  ['dialogflowcredentials', 'dialogflow-credentials'],
  ['history', 'history'],
  ['invoices', 'invoices'],
  ['key-value-storage', 'key-value-storage'],
  ['keyvaluestorage', 'key-value-storage'],
  ['managing_accounts', 'accounts'],
  ['managing_admin_roles', 'admin-roles'],
  ['managing_admin_users', 'admin-users'],
  ['managing_applications', 'applications'],
  ['managing_authorized_ips', 'authorized-ips'],
  ['managing_call_lists', 'call-lists'],
  ['managing_callerids', 'callerids'],
  ['managing_dialogflow_credentials', 'dialogflow-credentials'],
  ['managing_history', 'history'],
  ['managing_outboundtestnumbers', 'outboundtestnumbers'],
  ['managing_phone_numbers', 'phone-numbers'],
  ['managing_push_credentials', 'push-credentials'],
  ['managing_record_storages', 'record-storages'],
  ['managing_regulation_address', 'regulation-address'],
  ['managing_role_system', 'role-system'],
  ['managing_rules', 'rules'],
  ['managing_sip_registration', 'sip-registration'],
  ['managing_sip_white_list', 'sip-white-list'],
  ['managing_sms', 'sms'],
  ['managing_scenarios', 'scenarios'],
  ['managing_secrets', 'secrets'],
  ['managing_skills', 'skills'],
  ['managing_smartqueue', 'smartqueue'],
  ['managing_users', 'users'],
  ['managing_wab_phone_numbers', 'wab-phone-numbers'],
  ['outboundtestnumbers', 'outboundtestnumbers'],
  ['phone-numbers', 'phone-numbers'],
  ['phonenumbers', 'phone-numbers'],
  ['pstn-blacklist', 'pstn-blacklist'],
  ['push-credentials', 'push-credentials'],
  ['queues', 'queues'],
  ['record-storages', 'record-storages'],
  ['recordstorages', 'record-storages'],
  ['regulation-address', 'regulation-address'],
  ['role-system', 'role-system'],
  ['rolesystem', 'role-system'],
  ['rules', 'rules'],
  ['scenarios', 'scenarios'],
  ['secrets', 'secrets'],
  ['sip-registration', 'sip-registration'],
  ['sipregistration', 'sip-registration'],
  ['sip-white-list', 'sip-white-list'],
  ['skills', 'skills'],
  ['smartqueue', 'smartqueue'],
  ['sms', 'sms'],
  ['users', 'users'],
  ['wab-phone-numbers', 'wab-phone-numbers'],
]);

const MANAGEMENT_METHOD_SLUG_ALIASES = new Map([
  ['a2pgetsmshistory', 'a2p-get-sms-history'],
  ['a2psendsms', 'a2p-send-sms'],
  ['addaccount', 'add-account'],
  ['addapplication', 'add-application'],
  ['addsecret', 'add-secret'],
  ['adduser', 'add-user'],
  ['changeaccountplan', 'change-account-plan'],
  ['controlsms', 'control-sms'],
  ['createcalllist', 'create-call-list'],
  ['createkey', 'create-key'],
  ['createsipregistration', 'create-sip-registration'],
  ['delkeyvalueitem', 'del-key-value-item'],
  ['delsecret', 'del-secret'],
  ['deluser', 'del-user'],
  ['deletekey', 'delete-key'],
  ['downloadhistoryreport', 'download-history-report'],
  ['downloadinvoice', 'download-invoice'],
  ['editcalllisttask', 'edit-call-list-task'],
  ['getacdhistory', 'get-acd-history'],
  ['getaccountinfo', 'get-account-info'],
  ['getaccountinvoices', 'get-account-invoices'],
  ['getaccountverifications', 'get-account-verifications'],
  ['getactualphonenumberregion', 'get-actual-phone-number-region'],
  ['getcallhistory', 'get-call-history'],
  ['getcalllistdetails', 'get-call-list-details'],
  ['getkeyroles', 'get-key-roles'],
  ['getkeys', 'get-keys'],
  ['getkeyvalueitems', 'get-key-value-items'],
  ['getkeyvaluekeys', 'get-key-value-keys'],
  ['getphonenumbercategories', 'get-phone-number-categories'],
  ['getphonenumberregions', 'get-phone-number-regions'],
  ['getphonenumbers', 'get-phone-numbers'],
  ['getrecordstorages', 'get-record-storages'],
  ['getresourceprice', 'get-resource-price'],
  ['getroles', 'get-roles'],
  ['getsecretvalue', 'get-secret-value'],
  ['getsecrets', 'get-secrets'],
  ['getsipregistrations', 'get-sip-registrations'],
  ['getsubscriptionprice', 'get-subscription-price'],
  ['getusers', 'get-users'],
  ['removekeyroles', 'remove-key-roles'],
  ['reorderscenarios', 'reorder-scenarios'],
  ['sendsmsmessage', 'send-sms-message'],
  ['setapplicationinfo', 'set-application-info'],
  ['setkeyroles', 'set-key-roles'],
  ['setkeyvalueitem', 'set-key-value-item'],
  ['setruleinfo', 'set-rule-info'],
  ['setsecretinfo', 'set-secret-info'],
  ['setsubuserinfo', 'set-sub-user-info'],
  ['setuserinfo', 'set-user-info'],
  ['startconference', 'start-conference'],
  ['startscenarios', 'start-scenarios'],
  ['transfermoneytouser', 'transfer-money-to-user'],
  ['updatekey', 'update-key'],
]);

const MANAGEMENT_METHOD_ROUTE_ALIASES = new Map([
  ['accounts/addaccount', '/api-reference/management-api/reference/accounts'],
  ['accounts/add-account', '/api-reference/management-api/reference/accounts'],
  ['users/transfermoneytouser', '/api-reference/management-api/reference/users'],
  ['users/transfer-money-to-user', '/api-reference/management-api/reference/users'],
]);

export function rewriteLegacyVoximplantDocLinks(raw) {
  return rewriteKnownFernRouteDrift(raw)
    .replace(/\/docs\/gettingstarted\/basicconcepts\/scenarios#shared-scenarios\b/gi, '/platform/voxengine/scenarios#shared-scenarios')
    .replace(/\/docs\/references\/httpapi\/structure\/callsessioninfotype#records\b/gi, '/api-reference/management-api/reference/history/get-call-history#response')
    .replace(/\/docs\/references\/httpapi\/scenarios#reorderscenarios(?=['"]>StartScenarios<)/gi, '/api-reference/management-api/reference/scenarios/start-scenarios')
    .replace(/\bVoxengine\b/g, 'VoxEngine')
    .replace(
      /For SmartQueue\/ACDv2, use \[this reference\]\(#how-auth-works\)/g,
      'For SmartQueue/ACDv2, use [the SmartQueue Management API reference](/api-reference/management-api/reference/smartqueue)',
    )
    .replace(
      /\[StartScenarios\]\(\/docs\/references\/httpapi\/scenarios#reorderscenarios\)/g,
      '[StartScenarios](/api-reference/management-api/reference/scenarios/start-scenarios)',
    )
    .replace(/\[([^\]]+)\]\(\/docs\/guides\/calls\/voicemail-detection\)/g, '$1')
    .replace(/\[([Vv]oicemail detection)\]\(\/api-reference\/voxengine\/amd\)/g, '$1')
    .replace(/\bavailabl\b/g, 'available')
    .replace(
      /(?<![A-Za-z0-9.:/])\/docs\/(?:guides|references|gettingstarted)\/[^\s)"'<\]]+/g,
      (url) => mapLegacyVoximplantDocUrl(url) || url,
    );
}

function rewriteKnownFernRouteDrift(raw) {
  return String(raw || '')
    .replace(
      /https:\/\/platform\.openai\.com\/docs\/api-reference\/realtim_server_events\b/g,
      'https://platform.openai.com/docs/api-reference/realtime_server_events',
    )
    .replace(/https:\/\/docs\.ultravox\.ai\/introduction\b/g, 'https://docs.ultravox.ai/overview')
    .replace(/https:\/\/docs\.ultravox\.ai\/datamessages#setoutputmedium\b/g, 'https://docs.ultravox.ai/apps/datamessages#setoutputmedium')
    .replace(/https:\/\/docs\.cartesia\.ai\/line-agents\/overview\b/g, 'https://docs.cartesia.ai/line/introduction')
    .replace(/https:\/\/docs\.cartesia\.ai\/line\/integrations\/web-calls\b/g, 'https://docs.cartesia.ai/line/integrations/websocket-api')
    .replace(/https:\/\/voximplant\.com\/products\/inworld-realtime-client\b/g, 'https://voximplant.com/products/inworld-client')
    .replace(/https:\/\/webrtc\.org\/license\/ilbc-freeware\/?/g, 'https://webrtc.github.io/webrtc-org/license/ilbc-freeware/')
    .replace(/(?<!:)\/\/manage\.voximplant\.com\//g, 'https://manage.voximplant.com/')
    .replace(/(?<!:)\/\/voximplant\.com\//g, 'https://voximplant.com/')
    .replace(
      /https?:\/\/(?:www\.)?voximplant\.com\/docs(?=\/|[\s)"'<\]}]|$)/gi,
      '/docs',
    )
    .replace(/\/api-reference\/voxengine\/vox-engine\b/g, '/api-reference/voxengine/voxengine')
    .replace(/\/api-reference\/voxengine\/open-ai\b/g, '/api-reference/voxengine/openai')
    .replace(/\/api-reference\/voxengine\/eleven-labs\b/g, '/api-reference/voxengine/elevenlabs')
    .replace(/\/api-reference\/voxengine\/voice-list\/eleven-labs\b/g, '/api-reference/voxengine/voice-list/elevenlabs')
    .replace(/\/guides\/speech-guides\/openai-tts\b/g, '/feature-guides/speech/openai-tts')
    .replace(
      /\/guides\/telephony\/automated-dial-lists\b/g,
      '/feature-guides/features/call-lists/automated-dial-lists',
    )
    .replace(/\/guides\/telephony\/call-recording\b/g, '/feature-guides/features/call-recording')
    .replace(/\/guides\/telephony\/call-transfers\b/g, '/feature-guides/features/call-transfers')
    .replace(/\/guides\/features\/automated-dial-lists\b/g, '/feature-guides/features/call-lists/automated-dial-lists')
    .replace(/\/guides\/features\/sms\/phone-numbers\b/g, '/feature-guides/sms/phone-numbers')
    .replace(/\/guides\/features\/sms\/sending\b/g, '/feature-guides/sms/sending')
    .replace(/\/guides\/features\/sms\/receiving\b/g, '/feature-guides/sms/receiving')
    .replace(/\/voice-ai-connectors\//g, '/voice-ai-orchestration/')
    .replace(
      /\/capabilities\/speech-flow-control\/(turn-detection|voice-activity-detection|turn-taking-helper-library)\b/g,
      '/voice-ai-orchestration/speech-flow-control/$1',
    )
    .replace(/\/capabilities\/speech-flow-control(?=[\s)"'<\]}]|$)/g, '/voice-ai-orchestration/speech-flow-control/turn-detection')
    .replace(/\/voice-ai-orchestration\/speech-flow-control\/(?=[\s)"'<\]}]|$)/g, '/voice-ai-orchestration/speech-flow-control/turn-detection')
    .replace(
      /\/api-reference\/management-api\/(?!authorization\b|errors\b|overview\b|reference\b)([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)/g,
      (_match, group, method) => managementMethodRoute(group, method),
    )
    .replace(
      /\/api-reference\/management-api\/(?!authorization\b|errors\b|overview\b|reference\b)([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/g,
      (_match, group, method) => managementMethodRoute(group, method),
    )
    .replace(
      /\/api-reference\/management-api\/reference\/([A-Za-z0-9_-]+)\/([a-z0-9_]+)/g,
      (_match, group, method) => managementMethodRoute(group, method),
    )
    .replace(
      /\/api-reference\/management-api\/(?!authorization\b|errors\b|overview\b|reference\b)([A-Za-z0-9_-]+)(?=[\s)"'<>\]}]|$)/g,
      (match, group) => {
        const normalized = normaliseHttpApiGroup(group);
        return normalized === group && !HTTP_API_GROUP_ALIASES.has(String(group || '').toLowerCase())
          ? match
          : `/api-reference/management-api/reference/${normalized}`;
      },
    );
}

export function mapLegacyVoximplantDocUrl(rawUrl) {
  const url = String(rawUrl || '').replace(/\\+$/, '');
  if (!url.startsWith('/docs/')) return null;

  const guideHit = GUIDE_LINKS.get(url);
  if (guideHit) return guideHit;

  if (url.startsWith('/docs/references/httpapi/')) return mapHttpApiUrl(url);
  if (url.startsWith('/docs/references/voxengine/')) return mapVoxEngineUrl(url);

  const referencePath = url.replace(/^\/docs\/references\//, '');
  const [referenceBase] = referencePath.split('#');
  const sdkBase = longestRouteMatch(referenceBase, SDK_REFERENCE_ROUTES);
  if (sdkBase) {
    // Keep a fragment only on a version-specific Web v4 page. The generic
    // websdk fallback still returns the Web v5 overview with no hash.
    const hash = url.split('#')[1];
    if (hash && sdkBase.startsWith('/api-reference/websdk4/') && !sdkBase.includes('#')) return `${sdkBase}#${slug(hash)}`;
    return sdkBase;
  }
  const avatarBase = longestRouteMatch(referenceBase, AVATAR_REFERENCE_ROUTES);
  if (avatarBase) return avatarBase;

  return null;
}

function mapHttpApiUrl(url) {
  const rest = url.replace('/docs/references/httpapi/', '');
  const [pathPart, hash] = rest.split('#');
  const [rawGroup] = pathPart.split('/');
  const group = normaliseHttpApiGroup(rawGroup);
  if (!group) return null;
  if (!hash) return `/api-reference/management-api/reference/${group}`;
  return managementMethodRoute(group, hash);
}

function normaliseHttpApiGroup(group) {
  const clean = String(group || '').replace(/^managing[_-]?/i, 'managing_').toLowerCase();
  if (HTTP_API_GROUP_ALIASES.has(clean)) return HTTP_API_GROUP_ALIASES.get(clean);
  return clean.replace(/^managing[_-]?/i, '').replace(/_/g, '-');
}

function managementMethodRoute(group, method) {
  const normalizedGroup = normaliseHttpApiGroup(group);
  const rawMethod = String(method || '').toLowerCase();
  const routeAlias = MANAGEMENT_METHOD_ROUTE_ALIASES.get(`${normalizedGroup}/${rawMethod}`);
  if (routeAlias) return routeAlias;
  return `/api-reference/management-api/reference/${normalizedGroup}/${methodSlug(method)}`;
}

function mapVoxEngineUrl(url) {
  const rest = url.replace('/docs/references/voxengine/', '');
  const [pathPart, hash] = rest.split('#');
  const segments = pathPart.split('/').filter(Boolean);
  if (!segments.length) return '/api-reference/voxengine/overview';

  const key = longestRouteKey(segments, VOXENGINE_ROUTES);
  if (!key) return null;

  const route = VOXENGINE_ROUTES.get(key);
  if (route.includes('#')) return route;

  const extra = segments.slice(key.split('/').length).filter(Boolean);
  if (extra.length) return `${route}#${slug(extra.at(-1))}`;

  if (key === 'callevents' && hash) return `/api-reference/voxengine/call#${slug(hash)}`;
  if (hash && key !== 'modules' && key !== 'asrevents' && key !== 'recordexpiretime') {
    return `${route}#${slug(hash)}`;
  }
  return route;
}

function longestRouteMatch(pathPart, routes) {
  const key = longestRouteKey(pathPart.split('/').filter(Boolean), routes);
  return key ? routes.get(key) : null;
}

function longestRouteKey(segments, routes) {
  for (let length = segments.length; length > 0; length--) {
    const key = segments.slice(0, length).join('/').toLowerCase();
    if (routes.has(key)) return key;
  }
  return null;
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function methodSlug(value) {
  const raw = String(value || '').trim();
  const alias = MANAGEMENT_METHOD_SLUG_ALIASES.get(raw.toLowerCase());
  if (alias) return alias;
  const withNormalizedAcronyms = raw
    .replace(/A2P/g, 'A2p')
    .replace(/ACD/g, 'Acd')
    .replace(/API/g, 'Api')
    .replace(/IDs\b/g, 'Ids')
    .replace(/IPs\b/g, 'Ips')
    .replace(/PSTN/g, 'Pstn')
    .replace(/SIP/g, 'Sip')
    .replace(/SMS/g, 'Sms')
    .replace(/SQ_/g, 'Sq_')
    .replace(/WAB/g, 'Wab');
  const withCaseBreaks = withNormalizedAcronyms
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2');
  return withCaseBreaks
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}
