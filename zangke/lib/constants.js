// 上上签 · 共享常量
export const APP = { name: '上上签', version: '0.15.5', versionName: '0.15', schema: 1 };

export const DEFAULT_GROUP_ID = 'default';
export const ALL_GROUPS = 'all';

export const STORAGE_KEYS = {
  settings: 'zk_settings_v1'
};

export const SESSION_KEY = 'zk_session_v1';

export const THUMB = {
  width: 400,
  height: 225,
  quality: 0.72
};

// 自定义标签缩略图：小尺寸 16:9 WebP，单张约 3–6KB，控制磁盘占用
export const TAG_THUMB = {
  width: 160,
  height: 90,
  quality: 0.72
};

export const AUTO_LOCK_DEFAULT_MINUTES = 5;
export const AUTO_LOCK_MIN_MINUTES = 1;
export const AUTO_LOCK_MAX_MINUTES = 60;

export const MAX_AUTO_TAGS = 3;
export const MAX_MANUAL_TAGS = 6;
export const MAX_TAG_LENGTH = 24;
export const MAX_TAG_CATEGORY_LENGTH = 16;

export const DEFAULT_SETTINGS = {
  viewMode: 'card', // card | list
  sideWidth: 146, // 抽屉左侧分组栏宽度（可拖拽）
  autoLockMinutes: AUTO_LOCK_DEFAULT_MINUTES,
  currentGroupId: ALL_GROUPS, // 抽屉内当前查看的分组
  collectGroupId: DEFAULT_GROUP_ID, // 收藏时默认写入的分组
  master: null, // { salt, iterations, verifier, createdAt, updatedAt }
  externalDir: {
    enabled: false,
    autoSync: false,
    name: ''
  },
  pendingSync: false,
  lastSyncAt: 0,
  rev: 0,
  createdAt: 0
};

export const KDF_DEFAULTS = {
  iterations: 600000,
  hash: 'SHA-256',
  saltBytes: 16,
  ivBytes: 12
};

export const MIN_PASSWORD_LENGTH = 8;
