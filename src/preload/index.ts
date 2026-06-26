import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('vouch', {
  // filled in Phase 1
})
