'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld(
  'blackoutDesktop',
  Object.freeze({
    getNetworkStatus: () => ipcRenderer.invoke('desktop:get-network-status'),
    setLanMode: (enabled) => ipcRenderer.invoke('desktop:set-lan-mode', enabled),
    restartApp: () => ipcRenderer.invoke('desktop:restart-app'),
    getSavedExercises: () => ipcRenderer.sendSync('desktop:get-saved-exercises'),
    setSavedExercises: (exercises) => ipcRenderer.sendSync('desktop:set-saved-exercises', exercises),
  }),
);
