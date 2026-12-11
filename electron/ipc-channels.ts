/**
 * IPC 通道名唯一来源。
 * 命名规范：<域>:<动作>，域包括 app / fs / store。
 * 渲染进程与主进程必须同时引用本文件，禁止散落硬编码字符串。
 */

export const IPC = {
  app: {
    getInfo: 'app:getInfo',
    writeClipboard: 'app:writeClipboard',
    minimize: 'app:minimize',
    maximizeToggle: 'app:maximizeToggle',
    close: 'app:close',
  },
  fs: {
    listDrives: 'fs:listDrives',
    listKnownFolders: 'fs:listKnownFolders',
    readDir: 'fs:readDir',
    getPathInfo: 'fs:getPathInfo',
    openPath: 'fs:openPath',
    showInExplorer: 'fs:showInExplorer',
    createFolder: 'fs:createFolder',
    createFile: 'fs:createFile',
    rename: 'fs:rename',
    copy: 'fs:copy',
    move: 'fs:move',
    cancelTransfer: 'fs:cancelTransfer',
    transferProgress: 'fs:transferProgress',
    transferDone: 'fs:transferDone',
    trash: 'fs:trash',
    deletePermanently: 'fs:deletePermanently',
    cancelReadDir: 'fs:cancelReadDir',
    clearThumbnailQueue: 'fs:clearThumbnailQueue',
    saveImage: 'fs:saveImage',
    thumbUrl: 'fs:thumbUrl',
    iconUrl: 'fs:iconUrl',
    startDrag: 'fs:startDrag',
    openWith: 'fs:openWith',
    zip: 'fs:zip',
    unzip: 'fs:unzip',
    stat: 'fs:stat',
  },
  store: {
    read: 'store:read',
    write: 'store:write',
    getUserDataPath: 'store:getUserDataPath',
  },
  pinned: {
    list: 'pinned:list',
    add: 'pinned:add',
    update: 'pinned:update',
    remove: 'pinned:remove',
    reorder: 'pinned:reorder',
    validate: 'pinned:validate',
  },
  collage: {
    saveToDir: 'collage:saveToDir',
    saveAs: 'collage:saveAs',
    copyToClipboard: 'collage:copyToClipboard',
  },
  toolbox: {
    read: 'toolbox:read',
    setEnabled: 'toolbox:setEnabled',
    launchImageReplace: 'toolbox:launchImageReplace',
  },
  batchRename: {
    execute: 'batchRename:execute',
  },
} as const

/** store 允许的 key 白名单，防止路径穿越 */
export const STORE_ALLOWED_KEYS = ['tags', 'settings', 'toolbox'] as const
export type StoreKey = (typeof STORE_ALLOWED_KEYS)[number]
