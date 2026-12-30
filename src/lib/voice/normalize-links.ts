import type { TransactionTypeValue } from "../accounting";
import { parseNonNegativeBalance } from "./amounts";
import { VALID_CATEGORY_KINDS } from "./constants";
import {
  compactKey,
  findExistingCategoryByKindAndName,
  findExistingWalletByName,
  matchWalletByIdOrName,
  normalizeKey,
} from "./matching";
import type {
  RawVoiceCategoryDraft,
  RawVoiceWalletDraft,
  VoiceCategoryContext,
  VoiceCategoryDraft,
  VoiceWalletContext,
  VoiceWalletDraft,
} from "./types";
import {
  canonicalizeWalletBrandName,
  inferCategoryDraftVisuals,
  inferWalletDraftVisuals,
} from "./visuals";

const EM_DASH_REGEX = /\s*[—–]\s*/gu;

export function sanitizeFriendlyCopy(text: string): string {
  return text.replace(EM_DASH_REGEX, ", ").trim();
}

export interface ResolvedSetupLinks {
  existingCategoryByKey: Map<string, VoiceCategoryContext>;
  existingCategoryByTempId: Map<string, VoiceCategoryContext>;
  existingWalletByCompact: Map<string, VoiceWalletContext>;
  existingWalletByKey: Map<string, VoiceWalletContext>;
  existingWalletByTempId: Map<string, VoiceWalletContext>;
  newCategoryByKey: Map<string, VoiceCategoryDraft>;
  newCategoryByTempId: Map<string, VoiceCategoryDraft>;
  newWalletByCompact: Map<string, VoiceWalletDraft>;
  newWalletByKey: Map<string, VoiceWalletDraft>;
  newWalletByTempId: Map<string, VoiceWalletDraft>;
}

export function createEmptySetupLinks(): ResolvedSetupLinks {
  return {
    existingWalletByTempId: new Map(),
    existingWalletByKey: new Map(),
    existingWalletByCompact: new Map(),
    newWalletByTempId: new Map(),
    newWalletByKey: new Map(),
    newWalletByCompact: new Map(),
    existingCategoryByTempId: new Map(),
    existingCategoryByKey: new Map(),
    newCategoryByTempId: new Map(),
    newCategoryByKey: new Map(),
  };
}

function resolveWalletLinkById(params: {
  excludeNewWalletTempId?: string | null;
  excludeWalletId?: string | null;
  links: ResolvedSetupLinks;
  rawId?: string | null;
  rawNewTempId?: string | null;
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const {
    excludeNewWalletTempId,
    excludeWalletId,
    links,
    rawId,
    rawNewTempId,
  } = params;
  const candidateIds = [rawNewTempId?.trim(), rawId?.trim()].filter(
    (id): id is string => Boolean(id)
  );
  for (const candId of candidateIds) {
    const remappedExisting = links.existingWalletByTempId.get(candId);
    if (remappedExisting && remappedExisting.id !== excludeWalletId) {
      return {
        wallet: remappedExisting,
        walletName: remappedExisting.name,
        newWalletTempId: null,
      };
    }
    const matchedNew = links.newWalletByTempId.get(candId);
    if (matchedNew && matchedNew.tempId !== excludeNewWalletTempId) {
      return {
        wallet: null,
        walletName: matchedNew.name,
        newWalletTempId: matchedNew.tempId,
      };
    }
  }
  return null;
}

function resolveWalletLinkByName(params: {
  excludeNewWalletTempId?: string | null;
  excludeWalletId?: string | null;
  links: ResolvedSetupLinks;
  rawName: string;
  wallets: readonly VoiceWalletContext[];
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const { excludeNewWalletTempId, excludeWalletId, links, rawName, wallets } =
    params;
  const nameKey = normalizeKey(rawName);
  const compact = compactKey(rawName);
  const existingByName =
    links.existingWalletByKey.get(nameKey) ??
    (compact.length >= 3
      ? links.existingWalletByCompact.get(compact)
      : undefined);
  if (existingByName && existingByName.id !== excludeWalletId) {
    return {
      wallet: existingByName,
      walletName: existingByName.name,
      newWalletTempId: null,
    };
  }

  const existingReal = matchWalletByIdOrName(
    wallets,
    null,
    rawName,
    excludeWalletId
  );
  if (existingReal) {
    return {
      wallet: existingReal,
      walletName: existingReal.name,
      newWalletTempId: null,
    };
  }

  const newByName =
    links.newWalletByKey.get(nameKey) ??
    (compact.length >= 3 ? links.newWalletByCompact.get(compact) : undefined);
  if (newByName && newByName.tempId !== excludeNewWalletTempId) {
    return {
      wallet: null,
      walletName: newByName.name,
      newWalletTempId: newByName.tempId,
    };
  }

  return null;
}

export function resolveWalletLink(params: {
  excludeNewWalletTempId?: string | null;
  excludeWalletId?: string | null;
  links?: ResolvedSetupLinks;
  rawId?: string | null;
  rawName?: string | null;
  rawNewTempId?: string | null;
  wallets: readonly VoiceWalletContext[];
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const {
    excludeNewWalletTempId,
    excludeWalletId,
    links,
    rawId,
    rawName,
    rawNewTempId,
    wallets,
  } = params;
  if (!links) {
    return null;
  }

  const byId = resolveWalletLinkById({
    links,
    rawId,
    rawNewTempId,
    excludeWalletId,
    excludeNewWalletTempId,
  });
  if (byId) {
    return byId;
  }

  if (!rawName) {
    return null;
  }

  return resolveWalletLinkByName({
    links,
    rawName,
    wallets,
    excludeWalletId,
    excludeNewWalletTempId,
  });
}

export function resolveCategoryLink(params: {
  categories: readonly VoiceCategoryContext[];
  links?: ResolvedSetupLinks;
  rawId?: string | null;
  rawName?: string | null;
  rawNewTempId?: string | null;
  type: TransactionTypeValue;
}): {
  category: VoiceCategoryContext | null;
  categoryName: string | null;
  newCategoryTempId: string | null;
} | null {
  const { categories, links, rawId, rawName, rawNewTempId, type } = params;
  if (!links || (type !== "EXPENSE" && type !== "INCOME")) {
    return null;
  }
  const kind = type === "INCOME" ? "INCOME" : "EXPENSE";

  const candidateIds = [rawNewTempId?.trim(), rawId?.trim()].filter(
    (id): id is string => Boolean(id)
  );
  for (const candId of candidateIds) {
    const remappedExisting = links.existingCategoryByTempId.get(candId);
    if (remappedExisting && remappedExisting.kind === kind) {
      return {
        category: remappedExisting,
        categoryName: remappedExisting.name,
        newCategoryTempId: null,
      };
    }
    const matchedNew = links.newCategoryByTempId.get(candId);
    if (matchedNew && matchedNew.kind === kind) {
      return {
        category: null,
        categoryName: matchedNew.name,
        newCategoryTempId: matchedNew.tempId,
      };
    }
  }

  if (rawName) {
    const key = `${kind}:${normalizeKey(rawName)}`;
    const existingByKey = links.existingCategoryByKey.get(key);
    if (existingByKey) {
      return {
        category: existingByKey,
        categoryName: existingByKey.name,
        newCategoryTempId: null,
      };
    }
    const exactExisting = findExistingCategoryByKindAndName(
      categories,
      kind,
      rawName
    );
    if (exactExisting) {
      return {
        category: exactExisting,
        categoryName: exactExisting.name,
        newCategoryTempId: null,
      };
    }
    const newByKey = links.newCategoryByKey.get(key);
    if (newByKey) {
      return {
        category: null,
        categoryName: newByKey.name,
        newCategoryTempId: newByKey.tempId,
      };
    }
  }

  return null;
}

function recordWalletMapEntry<T>(params: {
  byCompact: Map<string, T>;
  byKey: Map<string, T>;
  byTempId: Map<string, T>;
  compact: string;
  nameKey: string;
  tempId?: string;
  value: T;
}): void {
  const { byCompact, byKey, byTempId, compact, nameKey, tempId, value } =
    params;
  if (tempId) {
    byTempId.set(tempId, value);
  }
  if (nameKey) {
    byKey.set(nameKey, value);
  }
  if (compact.length >= 3) {
    byCompact.set(compact, value);
  }
}

export function registerWalletDraft(params: {
  contextWallets: readonly VoiceWalletContext[];
  links: ResolvedSetupLinks;
  raw: RawVoiceWalletDraft;
  walletDrafts: VoiceWalletDraft[];
}): void {
  const { contextWallets, links, raw, walletDrafts } = params;
  const rawName = raw.name?.trim().slice(0, 60) ?? "";
  const name = canonicalizeWalletBrandName(rawName).slice(0, 60);
  if (!name) {
    return;
  }
  const rawTempId = raw.tempId?.trim() || "";
  const nameKey = normalizeKey(name);
  const compact = compactKey(name);

  const existing = findExistingWalletByName(contextWallets, name);
  if (existing) {
    recordWalletMapEntry({
      byTempId: links.existingWalletByTempId,
      byKey: links.existingWalletByKey,
      byCompact: links.existingWalletByCompact,
      tempId: rawTempId,
      nameKey,
      compact,
      value: existing,
    });
    if (rawName && rawName !== name) {
      recordWalletMapEntry({
        byTempId: links.existingWalletByTempId,
        byKey: links.existingWalletByKey,
        byCompact: links.existingWalletByCompact,
        nameKey: normalizeKey(rawName),
        compact: compactKey(rawName),
        value: existing,
      });
    }
    return;
  }

  const dupNew =
    links.newWalletByKey.get(nameKey) ??
    (compact.length >= 3 ? links.newWalletByCompact.get(compact) : undefined);
  if (dupNew) {
    if (rawTempId) {
      links.newWalletByTempId.set(rawTempId, dupNew);
    }
    return;
  }

  const visuals = inferWalletDraftVisuals({
    name,
    type: raw.type,
    icon: raw.icon,
    color: raw.color,
    reasoning: raw.reasoning,
  });
  const balance = parseNonNegativeBalance(raw.balance);
  const tempId =
    rawTempId && !links.newWalletByTempId.has(rawTempId)
      ? rawTempId
      : `wallet-new-${walletDrafts.length + 1}-${crypto.randomUUID().slice(0, 8)}`;
  const reasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      `Dompet ${name} baru disiapkan dengan saldo awal Rp ${balance.toLocaleString("id-ID")}.`
  );

  const draft: VoiceWalletDraft = {
    tempId,
    name,
    type: visuals.type,
    balance,
    icon: visuals.icon,
    color: visuals.color,
    reasoning,
  };
  walletDrafts.push(draft);
  links.newWalletByTempId.set(tempId, draft);
  recordWalletMapEntry({
    byTempId: links.newWalletByTempId,
    byKey: links.newWalletByKey,
    byCompact: links.newWalletByCompact,
    tempId: rawTempId,
    nameKey,
    compact,
    value: draft,
  });
  if (rawName && rawName !== name) {
    recordWalletMapEntry({
      byTempId: links.newWalletByTempId,
      byKey: links.newWalletByKey,
      byCompact: links.newWalletByCompact,
      nameKey: normalizeKey(rawName),
      compact: compactKey(rawName),
      value: draft,
    });
  }
}

export function registerCategoryDraft(params: {
  categoryDrafts: VoiceCategoryDraft[];
  contextCategories: readonly VoiceCategoryContext[];
  links: ResolvedSetupLinks;
  raw: RawVoiceCategoryDraft;
}): void {
  const { categoryDrafts, contextCategories, links, raw } = params;
  const name = raw.name?.trim().slice(0, 50) ?? "";
  if (!name) {
    return;
  }
  const rawTempId = raw.tempId?.trim() || "";
  const upperKind = raw.kind?.trim().toUpperCase() as
    | "EXPENSE"
    | "INCOME"
    | undefined;
  const kind: "EXPENSE" | "INCOME" =
    upperKind && VALID_CATEGORY_KINDS.has(upperKind) ? upperKind : "EXPENSE";
  const nameKey = normalizeKey(name);
  const compositeKey = `${kind}:${nameKey}`;

  const existing = findExistingCategoryByKindAndName(
    contextCategories,
    kind,
    name
  );
  if (existing) {
    if (rawTempId) {
      links.existingCategoryByTempId.set(rawTempId, existing);
    }
    if (nameKey) {
      links.existingCategoryByKey.set(compositeKey, existing);
    }
    return;
  }

  const dupNew = links.newCategoryByKey.get(compositeKey);
  if (dupNew) {
    if (rawTempId) {
      links.newCategoryByTempId.set(rawTempId, dupNew);
    }
    return;
  }

  const visuals = inferCategoryDraftVisuals({
    name,
    kind,
    icon: raw.icon,
    color: raw.color,
    reasoning: raw.reasoning,
  });
  const tempId =
    rawTempId && !links.newCategoryByTempId.has(rawTempId)
      ? rawTempId
      : `category-new-${categoryDrafts.length + 1}-${crypto.randomUUID().slice(0, 8)}`;
  const kindLabel = kind === "INCOME" ? "pemasukan" : "pengeluaran";
  const reasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      `Kategori ${kindLabel} ${name} baru siap ditambahkan.`
  );

  const draft: VoiceCategoryDraft = {
    tempId,
    name,
    kind,
    icon: visuals.icon,
    color: visuals.color,
    reasoning,
  };
  categoryDrafts.push(draft);
  links.newCategoryByTempId.set(tempId, draft);
  if (rawTempId) {
    links.newCategoryByTempId.set(rawTempId, draft);
  }
  if (nameKey) {
    links.newCategoryByKey.set(compositeKey, draft);
  }
}
