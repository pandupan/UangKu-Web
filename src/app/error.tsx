"use client";

import { MessagePage } from "./_depan/message-page";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <MessagePage
      text="Catatanmu yang sudah tersimpan tetap aman. Coba muat lagi halaman ini."
      title="Ada yang tidak beres"
    >
      <button
        className="btn btn-primary"
        data-testid="error-retry"
        onClick={reset}
        type="button"
      >
        Coba lagi
      </button>
      <a className="btn" data-testid="error-home" href="/dashboard">
        Ke Beranda
      </a>
    </MessagePage>
  );
}
