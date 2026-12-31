"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import { AmountField, Notice } from "@/components/uangku/controls";
import type { WalletItem } from "@/components/uangku/types";
import { safeNextPath } from "@/lib/site";
import { leaveTo } from "../auth-api";
import { readUrlParam, useUrlParam } from "../use-url-param";

export function CashForm() {
  const next = useUrlParam("next");
  const [amount, setAmount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (amount > 0) {
        await setCashBalance(amount);
      }
      await leaveTo(safeNextPath(readUrlParam("next")));
    } catch {
      setError("Belum tersimpan. Coba lagi, atau lewati dulu.");
      setSaving(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={save}>
      <AmountField
        label="Uang tunai"
        onChange={setAmount}
        testId="start-cash"
        value={amount}
      />
      {error ? <Notice testId="start-error">{error}</Notice> : null}
      <button
        className="btn btn-primary w-full"
        data-testid="start-submit"
        disabled={saving}
        type="submit"
      >
        {saving ? "Sebentar…" : "Selesai"}
      </button>
      <a
        className="text-link text-cream w-full justify-center"
        data-testid="start-skip"
        href={safeNextPath(next)}
      >
        Lewati dulu
      </a>
    </form>
  );
}

/** Akun baru selalu punya satu dompet Tunai bersaldo nol. Saldonya diisi langsung, bukan sebagai pemasukan. */
async function setCashBalance(balance: number) {
  const { wallets } = await apiFetch<{ wallets: WalletItem[] }>("/api/wallets");
  const cash = wallets.find((wallet) => wallet.type === "CASH");
  if (cash) {
    await apiFetch(`/api/wallets/${cash.id}`, {
      method: "PATCH",
      body: JSON.stringify({ balance }),
    });
  }
}
