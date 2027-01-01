"use client";

import { useId, useState } from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  uploadPhoto,
} from "@/components/uangku/api";
import { Notice } from "@/components/uangku/controls";
import { PhotoButton } from "@/components/uangku/photo-button";
import { Sheet } from "@/components/uangku/sheet";
import type { UserSummary } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { UserAvatar } from "@/components/uangku/user-avatar";

/** Lembar ubah nama dan foto. Foto langsung berlaku, nama setelah Simpan. */
export function ProfileForm({
  onClose,
  user,
}: {
  onClose: () => void;
  user: UserSummary;
}) {
  const formId = useId();
  const { busy, error, run, setError } = useAction();
  const [name, setName] = useState(user.name);
  const [image, setImage] = useState(user.image);

  async function update(change: Partial<Pick<UserSummary, "image" | "name">>) {
    await apiFetch("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(change),
    });
    dispatchUangkuRefresh();
  }

  function changePhoto(file: File | null) {
    void run(async () => {
      const key = file ? await uploadPhoto(file, "avatar") : null;
      await update({ image: key });
      setImage(key);
    });
  }

  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Nama tidak boleh kosong.");
      return;
    }
    void run(async () => {
      if (trimmed !== user.name) {
        await update({ name: trimmed });
      }
      onClose();
    });
  }

  return (
    <Sheet
      footer={
        <button
          className="btn btn-primary w-full"
          data-testid="settings-save-btn"
          disabled={busy}
          form={formId}
          type="submit"
        >
          Simpan
        </button>
      }
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="profile-form"
      title="Ubah profil"
    >
      <form
        className="grid grid-cols-1 gap-5"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <UserAvatar image={image} name={name} size={72} />
          <PhotoButton
            disabled={busy}
            onPick={changePhoto}
            testId="settings-avatar-input"
          >
            {image ? "Ganti foto" : "Tambah foto"}
          </PhotoButton>
          {image ? (
            <button
              className="btn btn-danger"
              data-testid="settings-avatar-remove"
              disabled={busy}
              onClick={() => changePhoto(null)}
              type="button"
            >
              Hapus foto
            </button>
          ) : null}
        </div>
        <div>
          <label className="field-label" htmlFor={`${formId}-name`}>
            Nama
          </label>
          <input
            autoComplete="name"
            className="field"
            data-testid="settings-name-input"
            id={`${formId}-name`}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </div>
        {error ? <Notice testId="settings-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}
