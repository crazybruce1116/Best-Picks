// 上上签 · IndexedDB（扩展 origin，跨网站共享；本地始终保留一份）
const DB_NAME = 'zangke';
// v2：新增自定义标签体系（tags / tagCategories）。旧库升级时只增量建 store，不动既有数据。
const DB_VERSION = 2;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) {
        const store = db.createObjectStore('items', { keyPath: 'id' });
        store.createIndex('groupId', 'groupId', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('secret', 'secret', { unique: false });
      }
      if (!db.objectStoreNames.contains('groups')) {
        db.createObjectStore('groups', { keyPath: 'id' });
      }
      // 自定义标签：{ id, name, categoryId, thumb, createdAt, updatedAt }
      if (!db.objectStoreNames.contains('tags')) {
        db.createObjectStore('tags', { keyPath: 'id' });
      }
      // 标签分类：{ id, name, createdAt, updatedAt }
      if (!db.objectStoreNames.contains('tagCategories')) {
        db.createObjectStore('tagCategories', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
    req.onblocked = () => reject(new Error('IndexedDB 被其他页面占用'));
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'));
  });
}

function reqResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllItems() {
  const db = await openDB();
  const tx = db.transaction('items', 'readonly');
  return reqResult(tx.objectStore('items').getAll());
}

export async function getItem(id) {
  const db = await openDB();
  const tx = db.transaction('items', 'readonly');
  return reqResult(tx.objectStore('items').get(id));
}

export async function putItem(item) {
  const db = await openDB();
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').put(item);
  await txDone(tx);
  return item;
}

export async function putItems(items) {
  if (!items || !items.length) return;
  const db = await openDB();
  const tx = db.transaction('items', 'readwrite');
  const store = tx.objectStore('items');
  for (const item of items) store.put(item);
  await txDone(tx);
}

export async function deleteItem(id) {
  const db = await openDB();
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').delete(id);
  await txDone(tx);
}

export async function getAllGroups() {
  const db = await openDB();
  const tx = db.transaction('groups', 'readonly');
  return reqResult(tx.objectStore('groups').getAll());
}

export async function putGroup(group) {
  const db = await openDB();
  const tx = db.transaction('groups', 'readwrite');
  tx.objectStore('groups').put(group);
  await txDone(tx);
  return group;
}

export async function putGroups(groups) {
  if (!groups || !groups.length) return;
  const db = await openDB();
  const tx = db.transaction('groups', 'readwrite');
  const store = tx.objectStore('groups');
  for (const g of groups) store.put(g);
  await txDone(tx);
}

export async function deleteGroups(ids) {
  if (!ids || !ids.length) return;
  const db = await openDB();
  const tx = db.transaction('groups', 'readwrite');
  const store = tx.objectStore('groups');
  for (const id of ids) store.delete(id);
  await txDone(tx);
}

export async function deleteGroup(id) {
  const db = await openDB();
  const tx = db.transaction('groups', 'readwrite');
  tx.objectStore('groups').delete(id);
  await txDone(tx);
}

/** 分组删除 + 条目迁移到备用分组（同一事务） */
export async function deleteGroupAndMoveItems(groupId, targetGroupId) {
  const db = await openDB();
  const tx = db.transaction(['items', 'groups'], 'readwrite');
  const itemsStore = tx.objectStore('items');
  const groupsStore = tx.objectStore('groups');
  groupsStore.delete(groupId);
  // 0.14.1 修复：不要用 index 游标 update()+continue()（修改索引键后游标会提前结束，
  // 导致组内只迁移了部分条目、其余条目变成孤儿）。改为一次性取出组内全部条目再逐条写回。
  const req = itemsStore.index('groupId').getAll(IDBKeyRange.only(groupId));
  req.onsuccess = () => {
    for (const it of req.result || []) {
      itemsStore.put({ ...it, groupId: targetGroupId });
    }
  };
  await txDone(tx);
}

// ---------------------------------------------------------------------------
// 自定义标签（0.12.0）：tags / tagCategories
// 条目（items）仍按标签名字符串引用标签，这里只存标签实体与分类。
// ---------------------------------------------------------------------------

export async function getAllTags() {
  const db = await openDB();
  const tx = db.transaction('tags', 'readonly');
  return reqResult(tx.objectStore('tags').getAll());
}

export async function getTag(id) {
  const db = await openDB();
  const tx = db.transaction('tags', 'readonly');
  return reqResult(tx.objectStore('tags').get(id));
}

export async function putTag(tag) {
  const db = await openDB();
  const tx = db.transaction('tags', 'readwrite');
  tx.objectStore('tags').put(tag);
  await txDone(tx);
  return tag;
}

export async function putTags(tags) {
  if (!tags || !tags.length) return;
  const db = await openDB();
  const tx = db.transaction('tags', 'readwrite');
  const store = tx.objectStore('tags');
  for (const t of tags) store.put(t);
  await txDone(tx);
}

export async function deleteTag(id) {
  const db = await openDB();
  const tx = db.transaction('tags', 'readwrite');
  tx.objectStore('tags').delete(id);
  await txDone(tx);
}

export async function getAllTagCategories() {
  const db = await openDB();
  const tx = db.transaction('tagCategories', 'readonly');
  return reqResult(tx.objectStore('tagCategories').getAll());
}

export async function putTagCategory(category) {
  const db = await openDB();
  const tx = db.transaction('tagCategories', 'readwrite');
  tx.objectStore('tagCategories').put(category);
  await txDone(tx);
  return category;
}

export async function putTagCategories(categories) {
  if (!categories || !categories.length) return;
  const db = await openDB();
  const tx = db.transaction('tagCategories', 'readwrite');
  const store = tx.objectStore('tagCategories');
  for (const c of categories) store.put(c);
  await txDone(tx);
}

export async function deleteTagCategory(id) {
  const db = await openDB();
  const tx = db.transaction('tagCategories', 'readwrite');
  tx.objectStore('tagCategories').delete(id);
  await txDone(tx);
}
