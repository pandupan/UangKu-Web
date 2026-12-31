import type { UpdateProfileInput } from "./api-types";
import type { Profile } from "./columns";
import { profileJson } from "./columns";
import { formatD1Timestamp, jsonQuery, query, updateRow, writeAll } from "./d1";
import { ensureFriendCode } from "./friends";
import { ApiError } from "./http";
import { isOwnedStorageKey } from "./storage-keys";

const FILE_URL_PREFIX = "/api/files/";

export interface ProfilePage {
  linkedProviders: string[];
  user: Profile;
}

async function readProfile(
  db: D1Database,
  userId: string,
  changes: D1PreparedStatement[] = []
): Promise<ProfilePage> {
  const user = jsonQuery<Profile>(
    db
      .prepare(
        `SELECT ${profileJson("u")} AS "json" FROM "user" u WHERE u."id" = ?`
      )
      .bind(userId)
  );
  const providers = query(
    db
      .prepare(`SELECT DISTINCT "providerId" FROM "account" WHERE "userId" = ?`)
      .bind(userId),
    (rows: { providerId: string }[]) => rows.map(({ providerId }) => providerId)
  );
  const results = await writeAll(db, [
    ...changes,
    user.statement,
    providers.statement,
  ]);
  const [userRows, providerRows] = results.slice(changes.length);
  const [profile] = user.read(userRows.results as never[]);
  if (!profile) {
    throw new ApiError(404, "Profil pengguna tidak ditemukan.");
  }
  return {
    user: {
      ...profile,
      friendCode: profile.friendCode ?? (await ensureFriendCode(db, userId)),
    },
    linkedProviders: providers.read(providerRows.results as never[]),
  };
}

export const getProfile = (db: D1Database, userId: string) =>
  readProfile(db, userId);

/** Foto dari akun Google, satu-satunya alamat luar yang diterima. */
export function isGooglePhoto(image: string): boolean {
  const url = URL.canParse(image) ? new URL(image) : null;
  return (
    url?.protocol === "https:" &&
    url.hostname.endsWith(".googleusercontent.com")
  );
}

/** Alamat luar lain ditolak karena bisa dipakai melacak siapa yang membuka daftar teman. */
function isAllowedImage(image: string, userId: string): boolean {
  const key = image.startsWith(FILE_URL_PREFIX)
    ? image.slice(FILE_URL_PREFIX.length)
    : image;
  return isOwnedStorageKey(key, "avatars", userId) || isGooglePhoto(image);
}

export async function updateProfile(
  db: D1Database,
  userId: string,
  changes: UpdateProfileInput
): Promise<ProfilePage> {
  const image = changes.image === "" ? null : changes.image;
  if (image && !isAllowedImage(image, userId)) {
    const { user } = await getProfile(db, userId);
    if (image !== user.image) {
      throw new ApiError(400, "Tautan foto profil tidak valid.");
    }
  }
  return readProfile(db, userId, [
    updateRow(
      db,
      "user",
      { id: userId },
      { ...changes, image, updatedAt: formatD1Timestamp() }
    ),
  ]);
}
