import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('buntal', {
  versions: { electron: process.versions.electron, node: process.versions.node, chrome: process.versions.chrome },
  platform: process.platform,
});
