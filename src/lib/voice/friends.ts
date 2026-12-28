import type { VoiceFriendContext } from "./types";

const WHITESPACE_SPLIT_REGEX = /\s+/u;
const HONORIFIC_PREFIX_REGEX =
  /^(?:mas|mbak|mba|bang|kak|pak|bapak|bu|ibu|om|tante|dik|dek|bro|sis|si)\s+/iu;
const NON_LETTER_DIGIT_REGEX = /[^a-z0-9\s]+/gu;

export interface VoiceFriendMatchResult {
  counterpartyFriendCode: string | null;
  counterpartyFriendName: string | null;
  counterpartyUserId: string | null;
  friendCandidates: VoiceFriendContext[];
}

const EMPTY_MATCH: VoiceFriendMatchResult = {
  counterpartyUserId: null,
  counterpartyFriendCode: null,
  counterpartyFriendName: null,
  friendCandidates: [],
};

interface NormalizedFriendEntry {
  friend: VoiceFriendContext;
  full: string;
  words: string[];
}

function normalizePersonName(value: string): string {
  return value
    .toLowerCase()
    .replace(NON_LETTER_DIGIT_REGEX, " ")
    .trim()
    .replace(WHITESPACE_SPLIT_REGEX, " ");
}

function stripHonorifics(value: string): string {
  let cleaned = normalizePersonName(value);
  let previous = "";
  while (cleaned !== previous) {
    previous = cleaned;
    cleaned = cleaned.replace(HONORIFIC_PREFIX_REGEX, "").trim();
  }
  return cleaned;
}

function settleMatchBucket(
  matches: readonly NormalizedFriendEntry[]
): VoiceFriendMatchResult | null {
  if (matches.length === 0) {
    return null;
  }
  if (matches.length === 1 && matches[0]) {
    const { friend } = matches[0];
    return {
      counterpartyUserId: friend.id,
      counterpartyFriendCode: friend.friendCode ?? null,
      counterpartyFriendName: friend.name,
      friendCandidates: [],
    };
  }
  return {
    ...EMPTY_MATCH,
    friendCandidates: matches.map((entry) => entry.friend),
  };
}

function findBestFriendBucket(
  query: string,
  entries: readonly NormalizedFriendEntry[]
): VoiceFriendMatchResult | null {
  const exactFull = settleMatchBucket(
    entries.filter((entry) => entry.full === query)
  );
  if (exactFull) {
    return exactFull;
  }

  if (!query.includes(" ")) {
    const firstWord = settleMatchBucket(
      entries.filter((entry) => entry.words[0] === query)
    );
    if (firstWord) {
      return firstWord;
    }

    const anyWord = settleMatchBucket(
      entries.filter((entry) => entry.words.includes(query))
    );
    if (anyWord) {
      return anyWord;
    }
  }

  return settleMatchBucket(
    entries.filter((entry) => entry.full.startsWith(query))
  );
}

/**
 * Deterministically resolves a spoken counterparty name against the user's
 * ACCEPTED friends list. Never guesses when multiple friends share the same
 * first name or prefix; returns candidates for explicit user confirmation.
 */
export function resolveFriendMatch(
  counterpartyName: string | null | undefined,
  friends: readonly VoiceFriendContext[] | undefined,
  partnerName?: string | null
): VoiceFriendMatchResult {
  if (!(counterpartyName && friends) || friends.length === 0) {
    return EMPTY_MATCH;
  }

  const query = stripHonorifics(counterpartyName);
  if (query.length < 2) {
    return EMPTY_MATCH;
  }

  // Avoid turning active partner references into friend mirrors.
  if (partnerName && query === stripHonorifics(partnerName)) {
    return EMPTY_MATCH;
  }

  const entries: NormalizedFriendEntry[] = friends.map((friend) => {
    const full = stripHonorifics(friend.name);
    return {
      friend,
      full,
      words: full ? full.split(WHITESPACE_SPLIT_REGEX) : [],
    };
  });

  return findBestFriendBucket(query, entries) ?? EMPTY_MATCH;
}
