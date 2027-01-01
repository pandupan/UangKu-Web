export interface AuthProblem {
  /** Kolom yang perlu diperbaiki. Kosong bila bukan salah satu kolom. */
  field?: string;
  message: string;
}

const PROBLEMS: Record<string, AuthProblem> = {
  INVALID_EMAIL: {
    field: "email",
    message: "Alamat emailnya belum benar. Cek lagi ya.",
  },
  INVALID_EMAIL_OR_PASSWORD: {
    message:
      "Email atau kata sandinya salah. Kalau dulu daftar lewat Google, pakai tombol Google di atas.",
  },
  INVALID_TOKEN: {
    message: "Tautan ini sudah tidak berlaku. Minta tautan baru ya.",
  },
  PASSWORD_TOO_LONG: {
    field: "password",
    message: "Kata sandinya terlalu panjang. Paling banyak 128 karakter.",
  },
  PASSWORD_TOO_SHORT: {
    field: "password",
    message: "Kata sandinya minimal 8 karakter.",
  },
  PROVIDER_NOT_FOUND: {
    message: "Masuk dengan Google sedang tidak tersedia. Pakai email dulu ya.",
  },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: {
    field: "email",
    message: "Email ini sudah terdaftar. Masuk saja, atau pakai email lain.",
  },
};

/** Memanggil layanan akun. Pesan aslinya berbahasa Inggris, jadi diterjemahkan lewat kodenya. */
export async function postAuth(
  path: string,
  body: Record<string, string>
): Promise<{ problem?: AuthProblem; url?: string }> {
  try {
    const response = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as {
      code?: string;
      url?: string;
    } | null;
    if (response.ok) {
      return { url: data?.url };
    }
    if (response.status === 429) {
      return {
        problem: {
          message:
            "Terlalu banyak percobaan. Tunggu satu menit, lalu coba lagi.",
        },
      };
    }
    return {
      problem: PROBLEMS[data?.code ?? ""] ?? {
        message: "Belum berhasil. Coba lagi sebentar lagi ya.",
      },
    };
  } catch {
    return {
      problem: { message: "Tidak ada koneksi internet. Cek lalu coba lagi." },
    };
  }
}

/**
 * Pindah dengan memuat halaman penuh, supaya data akun sebelumnya di memori ikut hilang.
 * Janjinya tidak pernah selesai: tombol tetap nonaktif sampai halaman berganti.
 */
export function leaveTo(path: string): Promise<never> {
  window.location.replace(path);
  return new Promise(() => undefined);
}
