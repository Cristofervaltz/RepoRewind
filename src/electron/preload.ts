import { contextBridge, webUtils } from 'electron';

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  getDroppedPath: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
});
