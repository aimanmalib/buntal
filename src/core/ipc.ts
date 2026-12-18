// IPC channel names shared by main and preload. The SDK uses its own private channel (bindSmartSpectraIpc).
export const IPC = {
  keyStatus: 'buntal:key:status',
  keyGet: 'buntal:key:get',
  keySet: 'buntal:key:set',
  keyClear: 'buntal:key:clear',
  sourceStart: 'buntal:source:start',
  sourceStop: 'buntal:source:stop',
  sourceEvent: 'buntal:source:event',
  readiness: 'buntal:readiness',
  logExport: 'buntal:log:export',
  cardSave: 'buntal:card:save',
  fileChoose: 'buntal:file:choose',
  recStart: 'buntal:rec:start',
  recChunk: 'buntal:rec:chunk',
  recTape: 'buntal:rec:tape',
  recStop: 'buntal:rec:stop',
} as const;

/** Where the active API key comes from. 'env' wins over 'stored' so development and CI never touch saved keys. */
export type KeySource = 'env' | 'stored' | 'none';
